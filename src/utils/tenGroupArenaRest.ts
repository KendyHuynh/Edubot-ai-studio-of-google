import { AnswerSubmission, Lesson } from '../shared/types';
import {
  decodeTenGroupArenaFromPublicDoc,
  getTenGroupArenaDocId,
  mergeTenGroupArenaSubmissions,
  parseTenGroupSubmissionMetaFromId,
  TenGroupArenaRoundSubmission,
  TenGroupArenaState,
} from '../shared/tenGroupArena';
import {
  buildPublicSubmissionRestFields,
  FirestoreRestValue,
  fromFirestoreRestValue,
  toFirestoreDocId,
} from './firestoreHelpers';
import type { PublicFirestoreConfig } from './publicFirestoreRest';
import { isFirestoreQuotaCooldownActive, markFirestoreQuotaExceeded } from './firestoreQuotaGuard';

function isValidConfig(cfg: PublicFirestoreConfig): cfg is Required<PublicFirestoreConfig> {
  return Boolean(cfg.projectId && cfg.firestoreDatabaseId && cfg.apiKey);
}

function extractEmbeddedLesson(decoded: Record<string, unknown>): Lesson | null {
  const arr = Array.isArray(decoded.lessons) ? decoded.lessons : [];
  const raw = arr[0] as Lesson | undefined;
  if (!raw || !raw.id || !raw.title || !Array.isArray(raw.questions) || raw.questions.length === 0) {
    return null;
  }
  return raw;
}

/**
 * Fetches both the isolated Ten-Group Arena state AND any teacher-embedded active lesson
 * from `publicWorkspaces/ARENA10-{CLASS}` via zero-login Firestore REST GET.
 */
export async function fetchTenGroupArenaWithLessonViaRest(
  cfg: PublicFirestoreConfig,
  classId: string,
): Promise<{ arena: TenGroupArenaState | null; embeddedLesson: Lesson | null }> {
  if (!isValidConfig(cfg) || !classId?.trim() || isFirestoreQuotaCooldownActive()) {
    return { arena: null, embeddedLesson: null };
  }
  const docId = getTenGroupArenaDocId(classId);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId,
    )}/databases/${encodeURIComponent(
      cfg.firestoreDatabaseId,
    )}/documents/publicWorkspaces/${encodeURIComponent(
      docId,
    )}?key=${encodeURIComponent(cfg.apiKey)}`;

    const res = await fetch(url);
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return { arena: null, embeddedLesson: null };
    }
    if (!res.ok) return { arena: null, embeddedLesson: null };
    const raw = (await res.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    if (!raw.fields) return { arena: null, embeddedLesson: null };
    const decoded = fromFirestoreRestValue({
      mapValue: { fields: raw.fields },
    }) as Record<string, unknown>;
    return {
      arena: decodeTenGroupArenaFromPublicDoc(decoded),
      embeddedLesson: extractEmbeddedLesson(decoded),
    };
  } catch {
    return { arena: null, embeddedLesson: null };
  }
}

/**
 * Fetches the isolated Ten-Group Arena state for `classId`
 * from `publicWorkspaces/ARENA10-{CLASS}` via zero-login Firestore REST GET.
 */
export async function fetchTenGroupArenaViaRest(
  cfg: PublicFirestoreConfig,
  classId: string,
): Promise<TenGroupArenaState | null> {
  const { arena } = await fetchTenGroupArenaWithLessonViaRest(cfg, classId);
  return arena;
}

/**
 * Queries zero-login student submissions strictly isolated under
 * `publicWorkspaces/ARENA10-{CLASS}/submissions` via Firestore REST `:runQuery`.
 */
export async function fetchTenGroupArenaSubmissionsViaRest(
  cfg: PublicFirestoreConfig,
  classId: string,
): Promise<{ ok: boolean; submissions: TenGroupArenaRoundSubmission[] }> {
  if (!isValidConfig(cfg) || !classId?.trim() || isFirestoreQuotaCooldownActive()) {
    return { ok: false, submissions: [] };
  }
  const docId = toFirestoreDocId(getTenGroupArenaDocId(classId), 64);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId,
    )}/databases/${encodeURIComponent(
      cfg.firestoreDatabaseId,
    )}/documents/publicWorkspaces/${encodeURIComponent(
      docId,
    )}:runQuery?key=${encodeURIComponent(cfg.apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'submissions' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'workspaceId' },
              op: 'EQUAL',
              value: { stringValue: docId },
            },
          },
          limit: 300,
        },
      }),
    });

    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return { ok: false, submissions: [] };
    }
    if (!res.ok) return { ok: false, submissions: [] };
    const rows = (await res.json()) as Array<{
      document?: { fields?: Record<string, FirestoreRestValue> };
    }>;
    if (!Array.isArray(rows)) return { ok: false, submissions: [] };

    const parsed: TenGroupArenaRoundSubmission[] = [];
    for (const row of rows) {
      if (!row?.document?.fields) continue;
      const d = fromFirestoreRestValue({
        mapValue: { fields: row.document.fields },
      }) as Record<string, unknown>;
      if (!d?.id || !d?.classId || !d?.lessonId || !d?.questionId) continue;
      const id = String(d.id);
      const meta = parseTenGroupSubmissionMetaFromId(id);
      if (!meta) continue; // Ignore anything not matching a10-{arena}-t{01..10}-v{n}-{qId}
      parsed.push({
        id,
        arenaId: meta.arenaPrefix,
        classId: String(d.classId),
        tabletNumber: meta.tabletNumber || Number(d.tabletNumber ?? 1),
        tabletResetVersion: meta.tabletResetVersion,
        groupId: String(d.groupId ?? ''),
        groupName: String(d.groupName ?? ''),
        lessonId: String(d.lessonId),
        lessonTitle: String(d.lessonTitle ?? ''),
        questionId: String(d.questionId),
        competencyId: String(d.competencyId ?? '1.1'),
        competencyIds: Array.isArray(d.competencyIds)
          ? d.competencyIds.map((c) => String(c))
          : undefined,
        userAnswer: String(d.userAnswer ?? ''),
        isCorrect: Boolean(d.isCorrect),
        basePoints: Number(d.basePoints ?? 0),
        speedBonus: Number(d.speedBonus ?? 0),
        totalPoints: Number(d.totalPoints ?? 0),
        elapsedMs: Number(d.elapsedMs ?? 0),
        submittedAt: String(d.submittedAt ?? new Date().toISOString()),
        feedbackText: String(d.feedbackText ?? ''),
        explanation: String(d.explanation ?? ''),
        syncedFromOffline: Boolean(d.syncedFromOffline),
      });
    }

    return { ok: true, submissions: mergeTenGroupArenaSubmissions([], parsed) };
  } catch {
    return { ok: false, submissions: [] };
  }
}

/**
 * Persists a single graded Ten-Group Arena round submission strictly under
 * `publicWorkspaces/ARENA10-{CLASS}/submissions/{subId}` via Firestore REST `:commit`
 * — zero student login required and completely isolated from regular classroom submissions!
 */
export async function writeTenGroupArenaSubmissionViaRest(
  cfg: PublicFirestoreConfig,
  classId: string,
  sub: TenGroupArenaRoundSubmission,
): Promise<boolean> {
  if (!isValidConfig(cfg) || !classId?.trim() || isFirestoreQuotaCooldownActive()) return false;
  const docIdWs = toFirestoreDocId(getTenGroupArenaDocId(classId), 64);

  const asPublicSub: AnswerSubmission = {
    id: sub.id,
    classId: sub.classId,
    groupId: sub.groupId,
    tabletNumber: sub.tabletNumber,
    groupName: sub.groupName,
    lessonId: sub.lessonId,
    lessonTitle: sub.lessonTitle,
    questionId: sub.questionId,
    competencyId: sub.competencyId,
    competencyIds: sub.competencyIds,
    userAnswer: sub.userAnswer,
    isCorrect: sub.isCorrect,
    basePoints: sub.basePoints,
    speedBonus: sub.speedBonus,
    totalPoints: sub.totalPoints,
    elapsedMs: sub.elapsedMs,
    submittedAt: sub.submittedAt,
    feedbackText: sub.feedbackText,
    explanation: sub.explanation,
    syncedFromOffline: sub.syncedFromOffline,
  };

  const { docId, fields } = buildPublicSubmissionRestFields(docIdWs, asPublicSub);
  const docName = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents/publicWorkspaces/${docIdWs}/submissions/${docId}`;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId,
    )}/databases/${encodeURIComponent(
      cfg.firestoreDatabaseId,
    )}/documents:commit?key=${encodeURIComponent(cfg.apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields,
            },
            currentDocument: { exists: false },
            updateTransforms: [
              {
                fieldPath: 'createdAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return false;
    }
    return res.ok;
  } catch {
    return false;
  }
}
