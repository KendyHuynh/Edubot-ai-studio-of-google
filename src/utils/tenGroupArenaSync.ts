import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Language, Lesson } from '../shared/types';
import {
  decodeTenGroupArenaFromPublicDoc,
  encodeTenGroupArenaForPublicDoc,
  getTenGroupArenaDocId,
  mergeTenGroupArenaSubmissions,
  parseTenGroupSubmissionMetaFromId,
  TenGroupArenaOfflineItem,
  TenGroupArenaRoundSubmission,
  TenGroupArenaState,
} from '../shared/tenGroupArena';
import {
  sanitizeLessonFieldsForFirestore,
  toFirestoreDocId,
} from './firestoreHelpers';
import { db } from './firestoreSync';
import { auth } from './googleDrive';
import { apiRequestJson } from './apiClient';

export const TEN_GROUP_ARENA_OFFLINE_QUEUE_KEY = 'edubot_ten_group_arena_offline_queue_v1';
export const TEN_GROUP_ARENA_CACHE_KEY = 'edubot_ten_group_arena_state_v1';

function isActiveOwner(ownerUid: string): boolean {
  const current = auth.currentUser;
  return Boolean(current && current.uid === ownerUid && current.emailVerified);
}

function normalizeTimestampToIso(val: unknown): string {
  if (typeof val === 'string') return val;
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

// ---------- Isolated Local Offline Queue (never touches regular edubot_offline_queue_v1) ----------

export function loadArenaOfflineQueue(): TenGroupArenaOfflineItem[] {
  try {
    const raw = localStorage.getItem(TEN_GROUP_ARENA_OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveArenaOfflineQueue(items: TenGroupArenaOfflineItem[]): void {
  try {
    localStorage.setItem(TEN_GROUP_ARENA_OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueArenaOfflineAnswer(
  item: TenGroupArenaOfflineItem,
): TenGroupArenaOfflineItem[] {
  const current = loadArenaOfflineQueue();
  const deduped = current.filter(
    (x) =>
      !(
        x.arenaId === item.arenaId &&
        x.tabletNumber === item.tabletNumber &&
        x.tabletResetVersion === item.tabletResetVersion &&
        x.questionId === item.questionId
      ),
  );
  deduped.push(item);
  saveArenaOfflineQueue(deduped);
  return deduped;
}

export function clearSyncedArenaOfflineItems(localIds: string[]): TenGroupArenaOfflineItem[] {
  const syncedSet = new Set(localIds);
  const remaining = loadArenaOfflineQueue().filter((x) => !syncedSet.has(x.localId));
  saveArenaOfflineQueue(remaining);
  return remaining;
}

export async function syncArenaOfflineQueueToServer(lang: Language): Promise<{
  syncedCount: number;
  remainingCount: number;
  submissions: TenGroupArenaRoundSubmission[];
}> {
  const queue = loadArenaOfflineQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0, submissions: [] };
  }
  try {
    const res = await apiRequestJson<{
      syncedLocalIds?: string[];
      submissions?: TenGroupArenaRoundSubmission[];
    }>(
      '/api/ten-group-arena/sync-offline',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: queue, lang }),
      },
      lang,
    );
    if (!res.ok) {
      return { syncedCount: 0, remainingCount: queue.length, submissions: [] };
    }
    const data = res.data ?? {};
    const syncedIds = Array.isArray(data.syncedLocalIds)
      ? data.syncedLocalIds
      : queue.map((q) => q.localId);
    const remaining = clearSyncedArenaOfflineItems(syncedIds);
    return {
      syncedCount: syncedIds.length,
      remainingCount: remaining.length,
      submissions: Array.isArray(data.submissions) ? data.submissions : [],
    };
  } catch {
    return { syncedCount: 0, remainingCount: queue.length, submissions: [] };
  }
}

// ---------- Isolated Local State Cache (resilient against flaky school Wi-Fi) ----------

export interface CachedTenGroupArenaBundle {
  classId: string;
  arena: TenGroupArenaState | null;
  submissions: TenGroupArenaRoundSubmission[];
  savedAt: string;
}

export function saveCachedTenGroupArena(
  classId: string,
  arena: TenGroupArenaState | null,
  submissions: TenGroupArenaRoundSubmission[],
): void {
  if (!classId?.trim()) return;
  try {
    const raw = localStorage.getItem(TEN_GROUP_ARENA_CACHE_KEY);
    const all: Record<string, CachedTenGroupArenaBundle> = raw ? JSON.parse(raw) : {};
    all[classId.trim().toUpperCase()] = {
      classId: classId.trim().toUpperCase(),
      arena,
      submissions: submissions.slice(-300),
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(TEN_GROUP_ARENA_CACHE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
}

export function loadCachedTenGroupArena(classId: string): CachedTenGroupArenaBundle | null {
  if (!classId?.trim()) return null;
  try {
    const raw = localStorage.getItem(TEN_GROUP_ARENA_CACHE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, CachedTenGroupArenaBundle>;
    return all[classId.trim().toUpperCase()] ?? null;
  } catch {
    return null;
  }
}

// ---------- Isolated Firestore Real-Time Sync (`publicWorkspaces/ARENA10-{CLASS}`) ----------

/**
 * Publishes the teacher's Ten-Group Arena state to `publicWorkspaces/ARENA10-{CLASS}`
 * using the exact deployed Firestore security rules contract (zero rules changes needed,
 * zero overlap with `default`, `WS-*`, or `LIVE-{CLASS}`).
 */
export async function publishTenGroupArenaToCloud(
  arena: TenGroupArenaState,
  ownerUid: string,
  lesson?: Lesson | null,
): Promise<{ ok: boolean; docId: string; error?: string }> {
  const docId = getTenGroupArenaDocId(arena.classId);
  if (!isActiveOwner(ownerUid)) {
    return { ok: false, docId, error: 'Chưa đăng nhập tài khoản Google Giáo viên.' };
  }
  const encoded = encodeTenGroupArenaForPublicDoc({
    ...arena,
    updatedAt: arena.updatedAt || new Date().toISOString(),
  });
  const embeddedLessons =
    arena.active && lesson
      ? [
          (() => {
            const lessonDocId = toFirestoreDocId(lesson.id, 80);
            return {
              id: lessonDocId,
              ...sanitizeLessonFieldsForFirestore(lesson, lessonDocId),
            };
          })(),
        ]
      : [];
  const writeWithLessons = async (lessonsPayload: Array<Record<string, unknown>>) => {
    const ref = doc(db, 'publicWorkspaces', docId);
    const snap = await getDoc(ref);
    if (!isActiveOwner(ownerUid)) {
      throw new Error('Phiên đăng nhập Giáo viên đã thay đổi.');
    }
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        classes: [encoded],
        lessons: lessonsPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        classes: [encoded],
        lessons: lessonsPayload,
        updatedAt: serverTimestamp(),
      });
    }
  };
  try {
    try {
      await writeWithLessons(embeddedLessons);
    } catch (firstErr) {
      if (embeddedLessons.length > 0) {
        await writeWithLessons([]);
      } else {
        throw firstErr;
      }
    }
    return { ok: true, docId };
  } catch (err) {
    return {
      ok: false,
      docId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Cleanly marks `publicWorkspaces/ARENA10-{classId}` inactive when switching modes (e.g. entering Live Quiz)
 * so student tablets are never stuck between conflicting modes.
 */
export async function closeTenGroupArenaOnCloud(
  classId: string,
  ownerUid: string,
): Promise<void> {
  if (!classId?.trim() || !isActiveOwner(ownerUid)) return;
  const docId = toFirestoreDocId(getTenGroupArenaDocId(classId), 64);
  try {
    const ref = doc(db, 'publicWorkspaces', docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = decodeTenGroupArenaFromPublicDoc(snap.data() as Record<string, unknown>);
    if (!existing || !existing.active) return;
    const closed = encodeTenGroupArenaForPublicDoc({
      ...existing,
      phase: 'podium',
      active: false,
      updatedAt: new Date().toISOString(),
    });
    await updateDoc(ref, {
      classes: [closed],
      lessons: [],
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Zero-login real-time subscription to `publicWorkspaces/ARENA10-{CLASS}`
 * including any embedded active lesson.
 */
export function subscribeTenGroupArena(
  classId: string,
  onChange: (arena: TenGroupArenaState | null, embeddedLesson?: Lesson | null) => void,
): () => void {
  if (!classId?.trim()) {
    onChange(null, null);
    return () => undefined;
  }
  const docId = getTenGroupArenaDocId(classId);
  try {
    const ref = doc(db, 'publicWorkspaces', docId);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onChange(null, null);
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        const parsed = decodeTenGroupArenaFromPublicDoc(raw);
        const lessonsArr = Array.isArray(raw.lessons) ? (raw.lessons as Lesson[]) : [];
        const embeddedLesson =
          lessonsArr[0] &&
          lessonsArr[0].id &&
          Array.isArray(lessonsArr[0].questions) &&
          lessonsArr[0].questions.length > 0
            ? lessonsArr[0]
            : null;
        onChange(parsed, embeddedLesson);
      },
      () => {
        // Non-fatal: REST polling fallback remains active
      },
    );
  } catch {
    return () => undefined;
  }
}

/**
 * Zero-login real-time subscription to isolated arena round submissions
 * stored under `publicWorkspaces/ARENA10-{CLASS}/submissions`.
 */
export function subscribeTenGroupArenaSubmissions(
  classId: string,
  onSubmissions: (subs: TenGroupArenaRoundSubmission[]) => void,
): () => void {
  if (!classId?.trim()) return () => undefined;
  const docId = toFirestoreDocId(getTenGroupArenaDocId(classId), 64);
  try {
    const q = query(
      collection(db, 'publicWorkspaces', docId, 'submissions'),
      where('workspaceId', '==', docId),
      limit(300),
    );
    return onSnapshot(
      q,
      (snap) => {
        const rows: TenGroupArenaRoundSubmission[] = [];
        for (const d of snap.docs) {
          const data = d.data();
          if (!data?.id || !data?.classId || !data?.lessonId || !data?.questionId) continue;
          const id = String(data.id);
          const meta = parseTenGroupSubmissionMetaFromId(id);
          if (!meta) continue;
          rows.push({
            id,
            arenaId: meta.arenaPrefix,
            classId: String(data.classId),
            tabletNumber: meta.tabletNumber || Number(data.tabletNumber ?? 1),
            tabletResetVersion: meta.tabletResetVersion,
            groupId: String(data.groupId ?? ''),
            groupName: String(data.groupName ?? ''),
            lessonId: String(data.lessonId),
            lessonTitle: String(data.lessonTitle ?? ''),
            questionId: String(data.questionId),
            competencyId: String(data.competencyId ?? '1.1'),
            competencyIds: Array.isArray(data.competencyIds)
              ? data.competencyIds.map((c) => String(c))
              : undefined,
            userAnswer: String(data.userAnswer ?? ''),
            isCorrect: Boolean(data.isCorrect),
            basePoints: Number(data.basePoints ?? 0),
            speedBonus: Number(data.speedBonus ?? 0),
            totalPoints: Number(data.totalPoints ?? 0),
            elapsedMs: Number(data.elapsedMs ?? 0),
            submittedAt: String(
              data.submittedAt ?? normalizeTimestampToIso(data.createdAt),
            ),
            feedbackText: String(data.feedbackText ?? ''),
            explanation: String(data.explanation ?? ''),
            syncedFromOffline: Boolean(data.syncedFromOffline),
          });
        }
        onSubmissions(mergeTenGroupArenaSubmissions([], rows));
      },
      () => {
        // Non-fatal: REST polling fallback remains active
      },
    );
  } catch {
    return () => undefined;
  }
}

/**
 * Zero-login Firebase Web SDK writer for isolated Ten-Group Arena round submissions
 * under `/publicWorkspaces/ARENA10-{CLASS}/submissions/{docId}` (fallback when REST fails).
 */
export async function writeTenGroupArenaSubmissionViaSdk(
  classId: string,
  submission: TenGroupArenaRoundSubmission,
): Promise<boolean> {
  if (!classId?.trim()) return false;
  const wsDocId = toFirestoreDocId(getTenGroupArenaDocId(classId), 64);
  const subDocId = toFirestoreDocId(submission.id, 128);
  const compId = String(submission.competencyId || '1.1').slice(0, 16);
  const compIds = (
    Array.isArray(submission.competencyIds) && submission.competencyIds.length > 0
      ? submission.competencyIds
      : [compId]
  )
    .slice(0, 10)
    .map((c) => String(c).slice(0, 16));

  try {
    await setDoc(doc(db, 'publicWorkspaces', wsDocId, 'submissions', subDocId), {
      id: subDocId,
      workspaceId: wsDocId,
      classId: String(submission.classId || classId).slice(0, 64),
      groupId: String(submission.groupId || 'Máy-01 · Nhóm 1').slice(0, 120),
      tabletNumber: Math.max(1, Math.min(10, Math.round(Number(submission.tabletNumber) || 1))),
      groupName: String(submission.groupName || 'Nhóm 1').slice(0, 80),
      lessonId: String(submission.lessonId || 'lesson').slice(0, 80),
      lessonTitle: String(submission.lessonTitle || '').slice(0, 240),
      questionId: String(submission.questionId || 'q').slice(0, 80),
      competencyId: compId,
      competencyIds: compIds,
      userAnswer: String(submission.userAnswer ?? '').slice(0, 1000),
      isCorrect: Boolean(submission.isCorrect),
      basePoints: Math.max(0, Math.min(1000, Math.round(Number(submission.basePoints) || 0))),
      speedBonus: Math.max(0, Math.min(1000, Math.round(Number(submission.speedBonus) || 0))),
      totalPoints: Math.max(0, Math.min(2000, Math.round(Number(submission.totalPoints) || 0))),
      elapsedMs: Math.max(0, Math.min(3_600_000, Math.round(Number(submission.elapsedMs) || 0))),
      submittedAt: String(submission.submittedAt || new Date().toISOString()).slice(0, 64),
      feedbackText: String(submission.feedbackText ?? '').slice(0, 500),
      explanation: String(submission.explanation ?? '').slice(0, 1200),
      syncedFromOffline: Boolean(submission.syncedFromOffline),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

