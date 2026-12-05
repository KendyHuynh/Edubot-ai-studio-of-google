import {
  ActivityLog,
  AnswerSubmission,
  ClassRoom,
  Lesson,
  PushNotification,
  Question,
} from '../shared/types';
import type { StoreData, SyncLedgerMeta } from '../shared/seedData';
import { getCompetencyById } from '../shared/competencies';
import { mergeLessonsPreservingCustom } from './aiLessonVault';

/**
 * Default school-wide public workspace ID published by the primary Teacher/Admin
 * so students opening the root URL (without ?ws=...) always receive real synced data.
 */
export const DEFAULT_PUBLIC_WORKSPACE_ID = 'default';

/**
 * Fallback live teacher workspace ID used only if `publicWorkspaces/default`
 * has not been published yet (ensures instant zero-login sync for existing deployments).
 */
export const LEGACY_FALLBACK_WORKSPACE_ID = 'WS-LHH4MPLJSIV8';

const WORKSPACE_ID_RE = /^[A-Za-z0-9_-]{2,64}$/;

/**
 * Resolves ordered candidate public workspace IDs to try when hydrating student/tablet data.
 */
export function resolveCandidateWorkspaceIds(requestedWs?: string | null): string[] {
  const candidates: string[] = [];
  const clean = (requestedWs ?? '').trim();
  if (clean && WORKSPACE_ID_RE.test(clean)) {
    candidates.push(clean);
  }
  if (!candidates.includes(DEFAULT_PUBLIC_WORKSPACE_ID)) {
    candidates.push(DEFAULT_PUBLIC_WORKSPACE_ID);
  }
  if (!candidates.includes(LEGACY_FALLBACK_WORKSPACE_ID)) {
    candidates.push(LEGACY_FALLBACK_WORKSPACE_ID);
  }
  return candidates;
}

/**
 * Converts arbitrary IDs (including legacy Vietnamese class codes like "LỚP-8A")
 * into safe Firestore document IDs matching ^[A-Za-z0-9_\-]+$.
 */
export function toFirestoreDocId(raw: string, maxLen = 80): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (cleaned || 'doc').slice(0, maxLen);
}

/**
 * Normalizes a teacher-entered class code into uppercase ASCII e.g. "Lớp 6B" -> "LOP-6B".
 */
export function normalizeClassCode(raw: string): string {
  return toFirestoreDocId(raw, 64).toUpperCase();
}

/**
 * Matches a lesson's assignedClassIds against a class code using normalized uppercase ASCII comparison
 * so minor spacing, case, or Vietnamese accent differences never hide a lesson from students.
 */
export function isLessonAssignedToClass(
  lesson: Pick<Lesson, 'assignedClassIds'> | null | undefined,
  classId: string | null | undefined,
): boolean {
  if (!lesson || !Array.isArray(lesson.assignedClassIds) || !classId?.trim()) {
    return false;
  }
  const target = normalizeClassCode(classId);
  if (!target) return false;
  const targetLoose = target.replace(/[-_\s]+/g, '-');
  return lesson.assignedClassIds.some((cid) => {
    const raw = String(cid ?? '').trim();
    if (!raw) return false;
    const norm = normalizeClassCode(raw);
    return (
      raw === classId.trim() ||
      norm === target ||
      norm.replace(/[-_\s]+/g, '-') === targetLoose
    );
  });
}

const DEMO_SEED_CLASS_SIGNATURES = new Map<string, string>([
  ['LOP-5A', 'Cô Minh Anh'],
  ['LOP-5B', 'Thầy Quốc Bảo'],
  ['LOP-6A', 'Cô Thu Hà'],
]);

/**
 * Returns true if a single class matches one of the legacy starter demo placeholders
 * (LOP-5A/Cô Minh Anh, LOP-5B/Thầy Quốc Bảo, LOP-6A/Cô Thu Hà).
 * A real teacher creating their own LOP-5A with their own name returns false.
 */
export function isDemoSeedClass(cls: ClassRoom | null | undefined): boolean {
  if (!cls?.id) return false;
  const demoTeacher = DEMO_SEED_CLASS_SIGNATURES.get(cls.id);
  return Boolean(demoTeacher && cls.teacherName === demoTeacher);
}

/**
 * Returns true if an ID belongs to a legacy fake seed submission, notification, or log.
 */
export function isDemoSeedArtifactId(id: string | null | undefined): boolean {
  if (!id) return false;
  return (
    id.startsWith('sub-seed-') ||
    id.startsWith('notif-seed-') ||
    id.startsWith('log-seed-')
  );
}

/**
 * Returns true when `classes` is empty or contains ONLY the built-in starter demo classes
 * (LOP-5A, LOP-5B, LOP-6A). Used to guarantee real teacher classes from Firestore always
 * replace starter demo placeholders—and demo classes are never accidentally pushed to cloud.
 */
export function isDefaultSeedClassesOnly(classes: ClassRoom[]): boolean {
  if (!Array.isArray(classes) || classes.length === 0) return true;
  return classes.every((c) => isDemoSeedClass(c));
}

/**
 * Deduplicates an array of objects by normalized `id`, keeping the latest entry per ID
 * while preserving deterministic ordering.
 */
export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    if (!item?.id) continue;
    const key = String(item.id).trim();
    if (!key) continue;
    map.set(key, item);
  }
  return Array.from(map.values());
}

/**
 * Removes any legacy virtual demo classes (LOP-5A/5B/6A by demo teachers) and fake
 * `*-seed-*` records from a store and deduplicates all collections by ID.
 */
export function sanitizeStoreRemoveDemoArtifacts(store: StoreData): {
  store: StoreData;
  changed: boolean;
} {
  const origClasses = Array.isArray(store.classes) ? store.classes : [];
  const origLessons = Array.isArray(store.lessons) ? store.lessons : [];
  const origSubs = Array.isArray(store.submissions) ? store.submissions : [];
  const origNotifs = Array.isArray(store.notifications) ? store.notifications : [];
  const origLogs = Array.isArray(store.activityLogs) ? store.activityLogs : [];

  const cleanClasses = dedupeById(
    origClasses.filter((c) => Boolean(c?.id && c?.name) && !isDemoSeedClass(c)),
  );
  const cleanLessons = dedupeById(
    origLessons.filter((l) => Boolean(l?.id && l?.title && Array.isArray(l.questions))),
  );
  const cleanSubs = mergeLatestSubmissions(
    [],
    origSubs.filter((s) => Boolean(s?.id) && !isDemoSeedArtifactId(s.id)),
  );
  const cleanNotifs = dedupeById(
    origNotifs.filter((n) => Boolean(n?.id) && !isDemoSeedArtifactId(n.id)),
  );
  const cleanLogs = dedupeById(
    origLogs.filter((l) => Boolean(l?.id) && !isDemoSeedArtifactId(l.id)),
  );

  const changed =
    cleanClasses.length !== origClasses.length ||
    cleanLessons.length !== origLessons.length ||
    cleanSubs.length !== origSubs.length ||
    cleanNotifs.length !== origNotifs.length ||
    cleanLogs.length !== origLogs.length;

  store.classes = cleanClasses;
  store.lessons = cleanLessons;
  store.submissions = cleanSubs;
  store.notifications = cleanNotifs;
  store.activityLogs = cleanLogs;

  return { store, changed };
}

export interface CloudHydratePayload {
  classes?: ClassRoom[];
  lessons?: Lesson[];
  submissions?: AnswerSubmission[];
  notifications?: PushNotification[];
  activityLogs?: ActivityLog[];
  authoritativeCloud?: boolean;
  workspaceId?: string;
  ownerUid?: string;
  ownerEmail?: string;
  source?: SyncLedgerMeta['source'];
}

/**
 * Authoritatively reconciles local store with Firebase cloud records:
 * - Overwrites `classes` directly from Firebase (even when empty if `authoritativeCloud: true`),
 *   stripping any demo virtual classes and deduplicating by ID so classes never duplicate or resurrect.
 * - Reconciles lessons cleanly without creating duplicates.
 * - Deduplicates submissions, notifications, and activity logs while purging all fake `*-seed-*` ghosts.
 * - Updates `store.syncMeta` (sync ledger record) so synced state is tracked and preserved.
 */
export function applyAuthoritativeCloudHydrate(
  store: StoreData,
  payload: CloudHydratePayload,
): SyncLedgerMeta {
  sanitizeStoreRemoveDemoArtifacts(store);

  const isAuthoritative = Boolean(payload.authoritativeCloud);

  if (Array.isArray(payload.classes)) {
    const validClasses = dedupeById(
      payload.classes.filter((c) => Boolean(c?.id && c?.name) && !isDemoSeedClass(c)),
    );
    if (isAuthoritative || validClasses.length > 0) {
      store.classes = validClasses;
    }
  }

  if (Array.isArray(payload.lessons)) {
    const validLessons = dedupeById(
      payload.lessons.filter(
        (l) => Boolean(l?.id && l?.title && Array.isArray(l.questions) && l.questions.length > 0),
      ),
    );
    if (validLessons.length > 0) {
      store.lessons = dedupeById(mergeLessonsPreservingCustom(store.lessons, validLessons));
    } else if (isAuthoritative && store.lessons.length === 0) {
      store.lessons = [];
    }
  }

  if (Array.isArray(payload.submissions)) {
    const validSubs = payload.submissions.filter(
      (s) => Boolean(s?.id) && !isDemoSeedArtifactId(s.id),
    );
    if (isAuthoritative) {
      store.submissions = mergeLatestSubmissions([], validSubs);
    } else if (validSubs.length > 0) {
      store.submissions = mergeLatestSubmissions(store.submissions, validSubs);
    }
  }

  const activeClassIds = new Set(store.classes.map((c) => c.id));

  if (Array.isArray(payload.notifications)) {
    const existingReadMap = new Map(
      store.notifications.map((n) => [n.id, new Set(n.readByGroupIds ?? [])]),
    );
    const validNotifs = payload.notifications.filter(
      (n) =>
        Boolean(n?.id) &&
        !isDemoSeedArtifactId(n.id) &&
        (!n.classId || activeClassIds.size === 0 || activeClassIds.has(n.classId)),
    );
    if (isAuthoritative || validNotifs.length > 0) {
      const merged = validNotifs.map((n) => {
        const prevRead = existingReadMap.get(n.id);
        return {
          ...n,
          readByGroupIds: Array.from(
            new Set([
              ...(n.readByGroupIds ?? []),
              ...(prevRead ? Array.from(prevRead) : []),
            ]),
          ),
        };
      });
      store.notifications = dedupeById(merged);
    }
  }

  if (Array.isArray(payload.activityLogs) && payload.activityLogs.length > 0) {
    const validLogs = payload.activityLogs.filter(
      (l) => Boolean(l?.id) && !isDemoSeedArtifactId(l.id),
    );
    const baseLogs = isAuthoritative
      ? validLogs
      : dedupeById([...store.activityLogs, ...validLogs]);
    store.activityLogs = mergeSubmissionActivityLogs(baseLogs, store.submissions);
  } else if (store.submissions.length > 0) {
    store.activityLogs = mergeSubmissionActivityLogs(store.activityLogs, store.submissions);
  }

  const prevRev = store.syncMeta?.syncRevision ?? 0;
  const nextMeta: SyncLedgerMeta = {
    lastSyncedAt: new Date().toISOString(),
    source: payload.source ?? 'firestore_teacher',
    workspaceId: payload.workspaceId || store.syncMeta?.workspaceId || DEFAULT_PUBLIC_WORKSPACE_ID,
    ownerUid: payload.ownerUid ?? store.syncMeta?.ownerUid,
    ownerEmail: payload.ownerEmail ?? store.syncMeta?.ownerEmail,
    classesCount: store.classes.length,
    lessonsCount: store.lessons.length,
    submissionsCount: store.submissions.length,
    notificationsCount: store.notifications.length,
    learnersCount: Array.isArray(store.learnerProfiles) ? store.learnerProfiles.length : 0,
    syncRevision: prevRev + 1,
  };
  store.syncMeta = nextMeta;
  return nextMeta;
}

/**
 * Sanitizes a Question for Firestore storage (removes undefined fields, ensures competencies).
 */
export function sanitizeQuestionForFirestore(q: Question, idx: number, lessonId: string): Question {
  const compIds =
    Array.isArray(q.competencyIds) && q.competencyIds.length > 0
      ? q.competencyIds
      : [q.competencyId || '1.1'];
  const safeType: Question['type'] =
    q.type === 'fill_blank' ||
    q.type === 'short_answer' ||
    q.type === 'true_false' ||
    q.type === 'true_false_multi'
      ? q.type
      : 'multiple_choice';
  const base: Question = {
    id: toFirestoreDocId(q.id || `${lessonId}-q${idx + 1}`, 80),
    type: safeType,
    questionText: (q.questionText ?? '').slice(0, 1000),
    aiSearchKeywordHint: (q.aiSearchKeywordHint ?? '').slice(0, 300),
    correctAnswer: (q.correctAnswer ?? '').slice(0, 600),
    competencyId: compIds[0].slice(0, 16),
    competencyIds: compIds.slice(0, 10),
    explanation: (q.explanation ?? '').slice(0, 1000),
  };
  if (
    (base.type === 'multiple_choice' ||
      base.type === 'true_false' ||
      base.type === 'true_false_multi') &&
    Array.isArray(q.options) &&
    q.options.length > 0
  ) {
    base.options = q.options.map((opt) => String(opt).slice(0, 300));
  }
  return base;
}

/**
 * Prepares Lesson mutable payload matching firestore.rules isValidLesson bounds.
 */
export function sanitizeLessonFieldsForFirestore(lesson: Lesson, docId: string) {
  const cleanAssigned = Array.from(
    new Set(
      (lesson.assignedClassIds ?? [])
        .map((c) => String(c ?? '').trim())
        .filter(Boolean)
        .map((c) => normalizeClassCode(c))
        .filter(Boolean),
    ),
  ).slice(0, 50);
  return {
    title: (lesson.title || 'Bài học Công dân số').slice(0, 240),
    topic: (lesson.topic || lesson.title || 'Công dân số').slice(0, 240),
    sourceFileName: (lesson.sourceFileName || 'BaiHoc_CongDanSo.txt').slice(0, 200),
    summary: (lesson.summary || '').slice(0, 2000),
    assignedClassIds: cleanAssigned,
    questions: (lesson.questions ?? [])
      .slice(0, 30)
      .map((q, idx) => sanitizeQuestionForFirestore(q, idx, docId)),
  };
}

export interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

export function fromFirestoreRestValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue ?? '';
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values ?? []).map((item) => fromFirestoreRestValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreRestValue(v);
    }
    return out;
  }
  return null;
}

/**
 * Encodes plain JS values into Firestore REST API v1 typed value objects.
 */
export function toFirestoreRestValue(value: unknown): FirestoreRestValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { integerValue: '0' };
    if (Number.isInteger(value)) return { integerValue: String(value) };
    return { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return {
      arrayValue: {
        values: value.map((item) => toFirestoreRestValue(item)),
      },
    };
  }
  if (typeof value === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreRestValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

/**
 * Builds sanitized Firestore REST fields matching `isValidPublicSubmission` in firestore.rules
 * (excluding `createdAt`, which is injected server-side via `REQUEST_TIME` updateTransform).
 */
export function buildPublicSubmissionRestFields(
  workspaceId: string,
  sub: AnswerSubmission,
): { docId: string; fields: Record<string, FirestoreRestValue> } {
  const cleanWs = toFirestoreDocId(workspaceId || DEFAULT_PUBLIC_WORKSPACE_ID, 64);
  const docId = toFirestoreDocId(
    sub.id || `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    128,
  );
  const compId = (sub.competencyId || '1.1').slice(0, 16);
  const compIds = (
    Array.isArray(sub.competencyIds) && sub.competencyIds.length > 0
      ? sub.competencyIds
      : [compId]
  )
    .slice(0, 10)
    .map((c) => String(c).slice(0, 16));

  const plain: Record<string, unknown> = {
    id: docId,
    workspaceId: cleanWs,
    classId: (sub.classId || 'LOP-8A').slice(0, 64),
    groupId: (sub.groupId || 'Máy-01 · Nhóm 1').slice(0, 120),
    tabletNumber: Math.max(1, Math.min(10, Math.round(Number(sub.tabletNumber) || 1))),
    groupName: (sub.groupName || 'Nhóm 1').slice(0, 80),
    lessonId: toFirestoreDocId(sub.lessonId || 'lesson', 80),
    lessonTitle: (sub.lessonTitle || 'Bài học').slice(0, 240),
    questionId: toFirestoreDocId(sub.questionId || 'q1', 80),
    competencyId: compId,
    competencyIds: compIds,
    userAnswer: (sub.userAnswer ?? '').slice(0, 1000),
    isCorrect: Boolean(sub.isCorrect),
    basePoints: Math.max(0, Math.min(1000, Math.round(Number(sub.basePoints) || 0))),
    speedBonus: Math.max(0, Math.min(1000, Math.round(Number(sub.speedBonus) || 0))),
    totalPoints: Math.max(0, Math.min(2000, Math.round(Number(sub.totalPoints) || 0))),
    elapsedMs: Math.max(0, Math.min(3600000, Math.round(Number(sub.elapsedMs) || 0))),
    submittedAt: (sub.submittedAt || new Date().toISOString()).slice(0, 64),
    feedbackText: (sub.feedbackText ?? '').slice(0, 500),
    explanation: (sub.explanation ?? '').slice(0, 1200),
    syncedFromOffline: Boolean(sub.syncedFromOffline),
  };

  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(plain)) {
    fields[k] = toFirestoreRestValue(v);
  }
  return { docId, fields };
}

/**
 * Deduplicates submissions by canonical (normalized classId, tabletNumber, lessonId, questionId)
 * so renaming a team on the same tablet can never duplicate or overwrite the official 1st attempt.
 * When the same submission ID is updated (e.g. teacher manual grade override), keeps the newer update.
 */
export function mergeLatestSubmissions(
  existing: AnswerSubmission[],
  incoming: AnswerSubmission[],
): AnswerSubmission[] {
  const map = new Map<string, AnswerSubmission>();
  const tabletSlotOf = (s: AnswerSubmission) => {
    const n = Number(s.tabletNumber);
    if (Number.isFinite(n) && n >= 1 && n <= 10) return `T${String(Math.round(n)).padStart(2, '0')}`;
    const m = String(s.groupId ?? '').match(/(?:M[aá]y|Tablet)[-\s#]*0?(\d{1,2})/i);
    if (m) return `T${String(Number(m[1])).padStart(2, '0')}`;
    return String(s.groupId ?? 'T00');
  };
  const keyOf = (s: AnswerSubmission) =>
    `${normalizeClassCode(s.classId).replace(/[-_\s]+/g, '-')}::${tabletSlotOf(s)}::${s.lessonId}::${s.questionId}`;

  const insert = (s: AnswerSubmission) => {
    if (!s || !s.classId || !s.lessonId || !s.questionId) return;
    const key = keyOf(s);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, s);
      return;
    }
    const prevTime = new Date(prev.submittedAt || 0).getTime();
    const nextTime = new Date(s.submittedAt || 0).getTime();
    if (nextTime >= prevTime) {
      map.set(key, s);
    }
  };

  for (const s of existing) insert(s);
  for (const s of incoming) insert(s);

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime(),
  );
}

/**
 * Synthesizes activity log entries for cloud-synced student submissions that don't yet have a log row.
 */
export function mergeSubmissionActivityLogs(
  existingLogs: ActivityLog[],
  submissions: AnswerSubmission[],
): ActivityLog[] {
  const byId = new Map<string, ActivityLog>();
  for (const log of existingLogs) {
    if (log?.id) byId.set(log.id, log);
  }

  for (const sub of submissions) {
    const syntheticId = `log-sub-${toFirestoreDocId(sub.id, 64)}`;
    const alreadyLogged =
      byId.has(syntheticId) ||
      existingLogs.some(
        (l) =>
          l.classId === sub.classId &&
          l.groupId === sub.groupId &&
          l.timestamp === sub.submittedAt &&
          l.competencyId === sub.competencyId,
      );
    if (!alreadyLogged) {
      const comp = getCompetencyById(sub.competencyId);
      byId.set(syntheticId, {
        id: syntheticId,
        classId: sub.classId,
        groupId: sub.groupId,
        action: sub.syncedFromOffline
          ? sub.isCorrect
            ? 'Đồng bộ ngoại tuyến · Đúng'
            : 'Đồng bộ ngoại tuyến · Chưa đúng'
          : sub.isCorrect
            ? 'Trả lời đúng'
            : 'Trả lời chưa đúng',
        detail: `Năng lực ${comp.id} (${comp.nameVi}) · ${(sub.elapsedMs / 1000).toFixed(1)}s`,
        competencyId: sub.competencyId,
        pointsDelta: sub.totalPoints,
        timestamp: sub.submittedAt,
      });
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
    .slice(0, 200);
}
