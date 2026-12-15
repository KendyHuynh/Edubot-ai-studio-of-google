import firebaseConfig from '../../firebase-applet-config.json';
import { getCompetencyById } from '../shared/competencies';
import {
  AnswerEvaluation,
  buildCompetencyMatrix,
  buildDomainChampions,
  buildGradingFeedback,
  buildLeaderboard,
  calculatePoints,
  clampElapsedMs,
  dedupeOfficialSubmissionsBySlotQuestion,
  evaluateAnswerMatch,
  formatGroupId,
  getTabletSlotKey,
  isSameClassId,
} from '../shared/scoring';
import {
  AdminSecurityConfig,
  createDefaultAdminSecurity,
  createEmptyStore,
  PRIMARY_ADMIN_EMAIL,
  StoreData,
} from '../shared/seedData';
import {
  buildLiveSessionSubmissionId,
  filterSubmissionsForLiveSession,
  getLiveSessionDocId,
} from '../shared/liveSession';
import {
  ActivityLog,
  AnswerSubmission,
  AssessmentExerciseOutcome,
  AssessmentLevel,
  AssessmentSessionAttempt,
  AssessmentSessionMode,
  ClassRoom,
  Language,
  LearnerGradeBand,
  LearnerProfile,
  Lesson,
  LiveQuizSession,
  OfflineQueueItem,
  PushNotification,
  Question,
  QuestionType,
  LearnerDirectorySchool,
  TeacherAward,
} from '../shared/types';
import {
  assignLearnersSchoolClassInStore,
  createTeacherAwardInStore,
  deleteTeacherAwardInStore,
  ensureLearnerCollections,
  getLearnerDirectoryFromStore,
  getPublicHonorFromStore,
  hydrateLearnerProfileInStore,
  mergeLearnerClassesInStore,
  recordAssessmentAttemptInStore,
  saveLearnerDirectoryInStore,
  upsertLearnerProfileInStore,
} from '../shared/learnerStoreOps';
import {
  applyAuthoritativeCloudHydrate,
  CloudHydratePayload,
  dedupeById,
  DEFAULT_PUBLIC_WORKSPACE_ID,
  isDefaultSeedClassesOnly,
  isDemoSeedArtifactId,
  isDemoSeedClass,
  isLessonAssignedToClass,
  LEGACY_FALLBACK_WORKSPACE_ID,
  mergeLatestSubmissions,
  mergeSubmissionActivityLogs,
  normalizeClassCode,
  sanitizeStoreRemoveDemoArtifacts,
} from './firestoreHelpers';
import {
  fetchLiveQuizSessionWithLessonViaRest,
  fetchPublicSubmissionsViaRestDetailed,
  fetchPublicWorkspaceSnapshot,
  PublicWorkspaceSnapshot,
  writePublicSubmissionViaRest,
} from './publicFirestoreRest';
import { isFirestoreQuotaCooldownActive } from './firestoreQuotaGuard';
import {
  fetchTenGroupArenaSubmissionsViaRest,
  fetchTenGroupArenaWithLessonViaRest,
  writeTenGroupArenaSubmissionViaRest,
} from './tenGroupArenaRest';
import {
  applyTenGroupArenaControl,
  buildTenGroupArenaPublicResponse,
  gradeAndStoreTenGroupArenaAnswer,
  TenGroupArenaControlPayload,
  TenGroupArenaSubmitPayload,
} from '../shared/tenGroupArenaEngine';
import { TenGroupArenaOfflineItem, TenGroupArenaRoundSubmission } from '../shared/tenGroupArena';
import {
  hashPinWebCrypto,
  validateTeacherPin,
  verifyPinWebCrypto,
} from './pinCrypto';
import { recoverMissingCorrectAnswers } from './answerRecovery';
import {
  buildOfficialLiveCreditId,
  createReverseOrderedSelfPacedSubId,
} from './livePointsCommit';
import {
  loadStudentPublicMemory,
  saveStudentPublicMemory,
} from './studentPublicMemory';

const STATIC_STORE_KEY = 'edubot_static_store_v1';
const SYNC_SNAPSHOT_KEY = 'edubot_cloud_sync_snapshot_v1';

interface LocalAdminSession {
  role: 'admin' | 'teacher';
  method: 'pin' | 'google';
  email?: string;
  tv: number;
  exp: number;
}

const localSessions = new Map<string, LocalAdminSession>();
let localFailedPinCount = 0;
let localPinLockUntil = 0;

function ensureLocalAdminSecurity(existing?: AdminSecurityConfig): AdminSecurityConfig {
  // Static/GitHub Pages defaults to Admin-Only Google mode so students on shared tablets
  // cannot hijack first-run PIN setup on a fresh browser.
  const base = createDefaultAdminSecurity(true);
  if (!existing) return base;
  const emails = new Set<string>([PRIMARY_ADMIN_EMAIL.toLowerCase()]);
  for (const e of existing.adminEmails ?? []) {
    const clean = String(e || '').trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) emails.add(clean);
  }
  return {
    pinHash: existing.pinHash,
    adminOnlyMode: Boolean(existing.adminOnlyMode),
    adminEmails: Array.from(emails),
    tokenVersion:
      typeof existing.tokenVersion === 'number' && existing.tokenVersion >= 1
        ? existing.tokenVersion
        : 1,
    updatedAt: existing.updatedAt,
  };
}

function issueLocalToken(session: Omit<LocalAdminSession, 'exp'>): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  const token = `local_${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`;
  localSessions.set(token, {
    ...session,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });
  return token;
}

function verifyLocalToken(
  token: string | undefined,
  expectedTv: number,
): LocalAdminSession | null {
  if (!token) return null;
  const rec = localSessions.get(token);
  if (!rec) return null;
  if (rec.exp < Date.now() || rec.tv !== expectedTv) {
    localSessions.delete(token);
    return null;
  }
  return rec;
}

async function verifyGoogleIdTokenStatic(
  idToken: string,
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  if (!idToken || !firebaseConfig?.apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseConfig.apiKey,
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.email || !u?.localId) return null;
    return {
      uid: u.localId,
      email: u.email.toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memoryFallback = new Map<string, string>();
const defaultStorage: StorageLike = {
  getItem(key: string) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // ignore
    }
    return memoryFallback.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch {
      // ignore
    }
    memoryFallback.set(key, value);
  },
};

const hydratedWorkspaceCache = new Map<string, number>();
let activePublicWorkspaceId: string = DEFAULT_PUBLIC_WORKSPACE_ID;

export function resetLocalHydrationCache(): void {
  hydratedWorkspaceCache.clear();
  activePublicWorkspaceId = DEFAULT_PUBLIC_WORKSPACE_ID;
}

export function loadLocalStore(storage: StorageLike = defaultStorage): StoreData {
  const tryParse = (raw: string | null): StoreData | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as StoreData;
      if (Array.isArray(parsed.classes) && Array.isArray(parsed.lessons)) {
        const { changed } = sanitizeStoreRemoveDemoArtifacts(parsed);
        parsed.lessons = recoverMissingCorrectAnswers(parsed.lessons);
        if (changed) {
          saveLocalStore(parsed, storage);
        }
        return parsed;
      }
    } catch {
      // ignore corrupted entry
    }
    return null;
  };

  // 1) Primary local store
  const primary = tryParse(storage.getItem(STATIC_STORE_KEY));
  if (primary) return primary;

  // 2) Restore from durable Cloud Sync Snapshot if primary store was cleared (prevents data loss!)
  const snapshot = tryParse(storage.getItem(SYNC_SNAPSHOT_KEY));
  if (snapshot) {
    saveLocalStore(snapshot, storage);
    return snapshot;
  }

  // 3) Restore from dedicated Student Public Memory if available (decoupled from Admin session!)
  const studentMem = loadStudentPublicMemory(storage);
  if (studentMem) {
    const hydratedFromStudentMem = createEmptyStore();
    hydratedFromStudentMem.classes = studentMem.classes;
    hydratedFromStudentMem.lessons = studentMem.lessons;
    hydratedFromStudentMem.notifications = studentMem.notifications;
    saveLocalStore(hydratedFromStudentMem, storage);
    return hydratedFromStudentMem;
  }

  // 4) Clean empty store — NEVER create fake/virtual LOP-5A/5B/6A classes!
  const empty = createEmptyStore();
  saveLocalStore(empty, storage);
  return empty;
}

export function saveLocalStore(
  data: StoreData,
  storage: StorageLike = defaultStorage,
): void {
  sanitizeStoreRemoveDemoArtifacts(data);
  try {
    const serialized = JSON.stringify(data);
    storage.setItem(STATIC_STORE_KEY, serialized);
    // Keep a durable Cloud Sync Snapshot backup whenever real synced data exists
    if (data.syncMeta || data.classes.length > 0 || data.lessons.length > 0) {
      storage.setItem(SYNC_SNAPSHOT_KEY, serialized);
    }
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Mirrors an authoritative zero-login Cloud Public Workspace snapshot (e.g. from Firebase Web SDK
 * `onSnapshot` / `getDoc`) into the browser local store & dedicated Student Public Memory so
 * self-paced classroom lessons & local grading work seamlessly with zero login.
 */
export function applyPublicWorkspaceSnapshotToLocalStore(
  snapshot: PublicWorkspaceSnapshot,
  storage: StorageLike = defaultStorage,
): void {
  if (!snapshot) return;
  activePublicWorkspaceId = snapshot.workspaceId || activePublicWorkspaceId;
  const store = loadLocalStore(storage);
  const studentMem = loadStudentPublicMemory(storage);
  let changed = false;

  const cleanClasses = dedupeById(
    snapshot.classes.filter((c) => Boolean(c?.id && c?.name) && !isDemoSeedClass(c)),
  );
  if (cleanClasses.length > 0) {
    store.classes = cleanClasses;
    changed = true;
  }
  if (snapshot.lessons.length > 0) {
    store.lessons = dedupeById(
      recoverMissingCorrectAnswers(snapshot.lessons, [
        ...store.lessons,
        ...(studentMem?.lessons ?? []),
      ]),
    );
    changed = true;
  }
  if (snapshot.notifications && snapshot.notifications.length > 0) {
    const activeClassIds = new Set(store.classes.map((c) => c.id));
    const readMap = new Map(
      store.notifications.map((n) => [n.id, new Set(n.readByGroupIds ?? [])]),
    );
    store.notifications = dedupeById(
      snapshot.notifications
        .filter(
          (n) =>
            Boolean(n?.id) &&
            !isDemoSeedArtifactId(n.id) &&
            (!n.classId || activeClassIds.size === 0 || activeClassIds.has(n.classId)),
        )
        .map((n) => {
          const existingRead = readMap.get(n.id);
          const mergedRead = Array.from(
            new Set([
              ...(n.readByGroupIds ?? []),
              ...(existingRead ? Array.from(existingRead) : []),
            ]),
          );
          return { ...n, readByGroupIds: mergedRead };
        }),
    );
    changed = true;
  }
  if (changed) {
    saveLocalStore(store, storage);
    if (store.classes.length > 0 || store.lessons.length > 0) {
      saveStudentPublicMemory(
        {
          classes: store.classes,
          lessons: store.lessons,
          notifications: store.notifications,
          workspaceId: snapshot.workspaceId || activePublicWorkspaceId,
        },
        storage,
      );
    }
  }
}

/**
 * Merges real-time zero-login public student submissions (received via Firebase Web SDK over Wi-Fi)
 * directly into the browser local store so both Teacher gradebook/CSV export and Student Honor Board
 * stay synchronized instantaneously.
 */
export function applyPublicSubmissionsToLocalStore(
  incoming: AnswerSubmission[],
  storage: StorageLike = defaultStorage,
): AnswerSubmission[] {
  const clean = incoming.filter((s) => Boolean(s?.id && s?.classId && s?.lessonId && s?.questionId) && !isDemoSeedArtifactId(s.id));
  const store = loadLocalStore(storage);
  if (clean.length === 0) return store.submissions;
  const merged = dedupeOfficialSubmissionsBySlotQuestion(
    mergeLatestSubmissions(store.submissions, clean),
  );
  if (
    merged.length !== store.submissions.length ||
    clean.some(
      (c) =>
        !store.submissions.some(
          (e) =>
            e.id === c.id &&
            e.totalPoints === c.totalPoints &&
            e.submittedAt === c.submittedAt,
        ),
    )
  ) {
    store.submissions = merged;
    store.activityLogs = mergeSubmissionActivityLogs(store.activityLogs, store.submissions);
    saveLocalStore(store, storage);
  }
  return store.submissions;
}

async function hydrateLocalFromPublicWorkspace(
  workspaceCode: string,
  storage: StorageLike,
  options: { replaceContent: boolean; forceRefresh?: boolean; skipSubmissions?: boolean } = {
    replaceContent: true,
  },
): Promise<string | null> {
  if (isFirestoreQuotaCooldownActive()) {
    return activePublicWorkspaceId;
  }
  const cacheKey = `${workspaceCode.trim() || '__default__'}::${options.replaceContent ? 'full' : 'subs'}${options.skipSubmissions ? '::nosubs' : ''}`;
  const lastFetched = hydratedWorkspaceCache.get(cacheKey) ?? 0;
  // 10-minute TTL prevents repeated 300-doc REST scans while onSnapshot delivers instant updates
  if (!options.forceRefresh && Date.now() - lastFetched < 600_000) {
    return activePublicWorkspaceId;
  }

  try {
    let snapshot = await fetchPublicWorkspaceSnapshot(firebaseConfig, workspaceCode || null);
    // Browser fallback: if raw Firestore REST failed (and NOT quota-throttled), read via Firebase Web SDK (zero login!)
    if (
      (!snapshot || snapshot.lessons.length === 0) &&
      typeof window !== 'undefined' &&
      !isFirestoreQuotaCooldownActive()
    ) {
      try {
        const { fetchPublicWorkspaceViaSdk } = await import('./firestoreSync');
        const sdkSnap = await fetchPublicWorkspaceViaSdk(workspaceCode || null);
        if (sdkSnap && (sdkSnap.lessons.length > 0 || sdkSnap.classes.length > 0)) {
          snapshot = sdkSnap;
        }
      } catch {
        // Non-fatal
      }
    }
    const resolvedWsId = snapshot?.workspaceId || workspaceCode.trim() || activePublicWorkspaceId;
    if (snapshot) {
      activePublicWorkspaceId = snapshot.workspaceId;
    }

    const store = loadLocalStore(storage);
    const studentMem = loadStudentPublicMemory(storage);
    let changed = false;

    if (snapshot && options.replaceContent) {
      const cleanSnapClasses = dedupeById(
        snapshot.classes.filter((c) => Boolean(c?.id && c?.name) && !isDemoSeedClass(c)),
      );
      if (cleanSnapClasses.length > 0) {
        store.classes = cleanSnapClasses;
        changed = true;
      }
      if (snapshot.lessons.length > 0) {
        store.lessons = dedupeById(
          recoverMissingCorrectAnswers(snapshot.lessons, [
            ...store.lessons,
            ...(studentMem?.lessons ?? []),
          ]),
        );
        changed = true;
      } else if (store.lessons.length === 0 && studentMem && studentMem.lessons.length > 0) {
        // Cloud had classes but 0 lessons yet — preserve dedicated Student Public Memory lessons
        store.lessons = dedupeById(studentMem.lessons);
        changed = true;
      }
      if (snapshot.notifications && snapshot.notifications.length > 0) {
        const activeClassIds = new Set(store.classes.map((c) => c.id));
        const readMap = new Map(
          store.notifications.map((n) => [n.id, new Set(n.readByGroupIds ?? [])]),
        );
        store.notifications = dedupeById(
          snapshot.notifications
            .filter(
              (n) =>
                Boolean(n?.id) &&
                !isDemoSeedArtifactId(n.id) &&
                (!n.classId || activeClassIds.size === 0 || activeClassIds.has(n.classId)),
            )
            .map((n) => {
              const existingRead = readMap.get(n.id);
              const mergedRead = Array.from(
                new Set([
                  ...(n.readByGroupIds ?? []),
                  ...(existingRead ? Array.from(existingRead) : []),
                ]),
              );
              return { ...n, readByGroupIds: mergedRead };
            }),
        );
        changed = true;
      }

      // Mirror freshly fetched cloud data into dedicated Student Public Memory for offline/admin-disconnected resilience
      if (store.classes.length > 0 || store.lessons.length > 0) {
        saveStudentPublicMemory(
          {
            classes: store.classes,
            lessons: store.lessons,
            notifications: store.notifications,
            workspaceId: resolvedWsId,
          },
          storage,
        );
      }
    } else if (!snapshot && options.replaceContent && studentMem) {
      // Cloud unavailable / Admin disconnected -> fall back cleanly to dedicated Student Public Memory!
      if (store.classes.length === 0 && studentMem.classes.length > 0) {
        store.classes = studentMem.classes;
        changed = true;
      }
      if (store.lessons.length === 0 && studentMem.lessons.length > 0) {
        store.lessons = studentMem.lessons;
        changed = true;
      }
      if (store.notifications.length === 0 && studentMem.notifications.length > 0) {
        store.notifications = studentMem.notifications;
        changed = true;
      }
    }

    // Fetch live student submissions ONLY when needed (skipped for student non-honor requests to save 300 reads/tablet!)
    const primarySubSources = options.skipSubmissions
      ? []
      : Array.from(
          new Set(
            resolvedWsId === DEFAULT_PUBLIC_WORKSPACE_ID
              ? [DEFAULT_PUBLIC_WORKSPACE_ID]
              : [resolvedWsId, DEFAULT_PUBLIC_WORKSPACE_ID],
          ),
        );
    const cloudSubs: AnswerSubmission[] = [];
    let allPrimaryQueriesOk = !options.skipSubmissions && primarySubSources.length > 0;
    if (!options.skipSubmissions && !isFirestoreQuotaCooldownActive()) {
      for (const wsId of primarySubSources) {
        if (isFirestoreQuotaCooldownActive()) {
          allPrimaryQueriesOk = false;
          break;
        }
        const subRes = await fetchPublicSubmissionsViaRestDetailed(firebaseConfig, wsId);
        if (!subRes.ok) {
          if (wsId === resolvedWsId || wsId === DEFAULT_PUBLIC_WORKSPACE_ID) {
            allPrimaryQueriesOk = false;
          }
        } else if (subRes.submissions.length > 0) {
          cloudSubs.push(...subRes.submissions.filter((s) => !isDemoSeedArtifactId(s.id)));
        }
      }
    } else {
      allPrimaryQueriesOk = false;
    }

    if (
      !options.skipSubmissions &&
      typeof window !== 'undefined' &&
      !allPrimaryQueriesOk &&
      !isFirestoreQuotaCooldownActive()
    ) {
      // Browser Firebase Web SDK fallback ONLY when REST actually failed (not when a fresh class simply has 0 rows!)
      try {
        const { fetchPublicSubmissionsViaSdk } = await import('./firestoreSync');
        const sdkSubRes = await fetchPublicSubmissionsViaSdk(primarySubSources);
        if (sdkSubRes.ok) {
          if (sdkSubRes.submissions.length > 0) {
            cloudSubs.push(...sdkSubRes.submissions.filter((s) => !isDemoSeedArtifactId(s.id)));
          }
          allPrimaryQueriesOk = true;
        }
      } catch {
        // Non-fatal
      }
    }

    const dedupedCloudSubs = mergeLatestSubmissions([], cloudSubs);

    if (snapshot && allPrimaryQueriesOk) {
      // Authoritative reconciliation: remove local submissions older than 15s that no longer exist in Cloud
      // (so when a teacher deletes a tablet's previous test answers, that tablet unlocks cleanly on reload!).
      const nowMs = Date.now();
      const cloudIdSet = new Set(dedupedCloudSubs.map((s) => s.id));
      const freshInFlightLocal = store.submissions.filter((s) => {
        if (cloudIdSet.has(s.id)) return false;
        const ts = Date.parse(s.submittedAt);
        return Number.isFinite(ts) && nowMs - ts >= 0 && nowMs - ts < 15_000;
      });
      const reconciled = mergeLatestSubmissions(freshInFlightLocal, dedupedCloudSubs);
      const activeSubIds = new Set(reconciled.map((s) => s.id));
      const prunedLogs = store.activityLogs.filter((l) => {
        if (!l.id.startsWith('log-sub-')) return true;
        return activeSubIds.has(l.id.slice('log-sub-'.length));
      });
      if (
        reconciled.length !== store.submissions.length ||
        dedupedCloudSubs.length > 0
      ) {
        store.submissions = reconciled;
        store.activityLogs = mergeSubmissionActivityLogs(prunedLogs, store.submissions);
        changed = true;
      }
    } else if (dedupedCloudSubs.length > 0) {
      store.submissions = mergeLatestSubmissions(store.submissions, dedupedCloudSubs);
      store.activityLogs = mergeSubmissionActivityLogs(store.activityLogs, store.submissions);
      changed = true;
    }

    const sanitized = sanitizeStoreRemoveDemoArtifacts(store);
    if (sanitized.changed) changed = true;

    if (changed || snapshot) {
      store.syncMeta = {
        lastSyncedAt: new Date().toISOString(),
        source: 'public_workspace',
        workspaceId: resolvedWsId,
        ownerUid: store.syncMeta?.ownerUid,
        ownerEmail: store.syncMeta?.ownerEmail,
        classesCount: store.classes.length,
        lessonsCount: store.lessons.length,
        submissionsCount: store.submissions.length,
        notificationsCount: store.notifications.length,
        learnersCount: Array.isArray(store.learnerProfiles) ? store.learnerProfiles.length : 0,
        syncRevision: (store.syncMeta?.syncRevision ?? 0) + (changed ? 1 : 0),
      };
      saveLocalStore(store, storage);
    }
    hydratedWorkspaceCache.set(cacheKey, Date.now());
    return resolvedWsId;
  } catch {
    return activePublicWorkspaceId;
  }
}

type LocalGradeResult =
  | {
      status: 'ok';
      submission: AnswerSubmission;
      officialSubmission?: AnswerSubmission;
      alreadySubmitted?: boolean;
      evaluation?: AnswerEvaluation;
      correctAnswer?: string;
    }
  | { status: 'forbidden' }
  | { status: 'not_found' };

function gradeOneLocally(
  store: StoreData,
  item: {
    classId: string;
    tabletNumber: number;
    groupName: string;
    lessonId: string;
    questionId: string;
    userAnswer: string;
    elapsedMs: number;
    submittedAt?: string;
    liveSessionId?: string;
  },
  lang: Language,
  syncedFromOffline = false,
): LocalGradeResult {
  const lesson = store.lessons.find((l) => l.id === item.lessonId);
  const question = lesson?.questions.find((q) => q.id === item.questionId);
  if (!lesson || !question) return { status: 'not_found' };

  if (
    item.classId &&
    lesson.assignedClassIds.length > 0 &&
    !isLessonAssignedToClass(lesson, item.classId)
  ) {
    return { status: 'forbidden' };
  }

  const groupId = formatGroupId(item.tabletNumber, item.groupName);
  const targetSlot = getTabletSlotKey(item.tabletNumber, groupId);
  const cleanLiveSessionId = item.liveSessionId?.trim() || '';

  // Official 1st-attempt record in Self-Paced / main classroom store
  const existingOfficial = store.submissions.find(
    (s) =>
      isSameClassId(s.classId, item.classId) &&
      getTabletSlotKey(s.tabletNumber, s.groupId) === targetSlot &&
      s.lessonId === lesson.id &&
      s.questionId === question.id,
  );

  if (cleanLiveSessionId) {
    // Live Presentation mode: lock ONLY per (sessionId, classId, tabletSlot, questionId)
    // so students who already completed Self-Paced earlier can ALWAYS participate freely on Live Presentation!
    const liveBucket = store.liveSessionSubmissions?.[cleanLiveSessionId] ?? [];
    const existingLive = liveBucket.find(
      (s) =>
        isSameClassId(s.classId, item.classId) &&
        getTabletSlotKey(s.tabletNumber, s.groupId) === targetSlot &&
        s.lessonId === lesson.id &&
        s.questionId === question.id,
    );
    if (existingLive) {
      return {
        status: 'ok',
        alreadySubmitted: true,
        submission: existingLive,
      };
    }
  } else if (existingOfficial) {
    // Self-Paced mode: strictly locked by (ClassCode + TabletNumber), NEVER bypassed by renaming team!
    const padTab = String(item.tabletNumber).padStart(2, '0');
    return {
      status: 'ok',
      alreadySubmitted: true,
      submission: {
        ...existingOfficial,
        feedbackText:
          lang === 'en'
            ? `Tablet ${padTab} (${item.classId}) already submitted this question earlier (${existingOfficial.totalPoints} pts). Scores are locked by Class + Tablet so renaming your team cannot reset or overwrite it.`
            : `Máy ${padTab} (Lớp ${item.classId}) đã hoàn thành câu này trước đó (${existingOfficial.totalPoints} điểm). Điểm được khóa cố định theo Mã lớp + Số máy — đổi tên nhóm sẽ không làm mới hay ghi đè kết quả đã khóa.`,
      },
    };
  }

  let resolvedCorrectAnswer = question.correctAnswer ?? '';
  if (!resolvedCorrectAnswer.trim()) {
    const healedLesson = recoverMissingCorrectAnswers([lesson])[0];
    const healedQuestion = healedLesson?.questions.find((q) => q.id === item.questionId);
    if (healedQuestion?.correctAnswer?.trim()) {
      resolvedCorrectAnswer = healedQuestion.correctAnswer.trim();
      question.correctAnswer = resolvedCorrectAnswer;
    }
  }

  const comp = getCompetencyById(question.competencyId);
  const safeElapsedMs = clampElapsedMs(item.elapsedMs, question.type);
  const evaluation = evaluateAnswerMatch(
    item.userAnswer,
    resolvedCorrectAnswer,
    question.type,
    question.options,
  );
  const isCorrect = evaluation.isCorrect;
  const breakdown = calculatePoints(
    isCorrect,
    safeElapsedMs,
    question.type,
    evaluation.creditFactor,
  );
  const feedbackText = buildGradingFeedback(
    item.groupName,
    evaluation,
    breakdown,
    lang,
  );
  const submittedAt = item.submittedAt || new Date().toISOString();

  const baseFields = {
    classId: item.classId,
    groupId,
    tabletNumber: item.tabletNumber,
    groupName: item.groupName,
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    questionId: question.id,
    competencyId: question.competencyId,
    competencyIds: question.competencyIds ?? [question.competencyId],
    userAnswer: item.userAnswer,
    isCorrect,
    basePoints: breakdown.basePoints,
    speedBonus: breakdown.speedBonus,
    totalPoints: breakdown.totalPoints,
    elapsedMs: safeElapsedMs,
    submittedAt,
    feedbackText,
    explanation: question.explanation,
    syncedFromOffline,
  };

  if (cleanLiveSessionId) {
    const liveSubmission: AnswerSubmission = {
      ...baseFields,
      id: buildLiveSessionSubmissionId(cleanLiveSessionId, item.tabletNumber, question.id),
    };
    const prevMap = store.liveSessionSubmissions ?? {};
    const prevList = prevMap[cleanLiveSessionId] ?? [];
    store.liveSessionSubmissions = {
      ...prevMap,
      [cleanLiveSessionId]: [...prevList, liveSubmission],
    };

    // One-way priority sync (Live refreshes official; Self-Paced inherits Live!):
    // - During Live Presentation (including `Phiên mới`), students get a completely fresh score
    //   and are NEVER locked by an earlier Self-Paced attempt — we replace any prior official
    //   submission for this `(classId, tabletSlot, lessonId, questionId)` with the new Live score!
    // - When students switch to Self-Paced afterwards, Self-Paced automatically picks up this
    //   Live score and lets them continue seamlessly from the remaining unanswered questions!
    const officialSubmission: AnswerSubmission = {
      ...baseFields,
      id: buildOfficialLiveCreditId(
        item.classId,
        item.tabletNumber,
        lesson.id,
        question.id,
        cleanLiveSessionId,
      ),
    };
    store.submissions = store.submissions.filter(
      (s) =>
        !(
          isSameClassId(s.classId, item.classId) &&
          getTabletSlotKey(s.tabletNumber, s.groupId) === targetSlot &&
          s.lessonId === lesson.id &&
          s.questionId === question.id
        ),
    );
    store.submissions.push(officialSubmission);
    const isPartial = evaluation.matchTier === 'fuzzy_partial';
    store.activityLogs.unshift({
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      classId: officialSubmission.classId,
      groupId: officialSubmission.groupId,
      action: isCorrect
        ? isPartial
          ? 'Trình chiếu trực tiếp · Gần đúng'
          : 'Trình chiếu trực tiếp · Đúng'
        : 'Trình chiếu trực tiếp · Chưa đúng',
      detail: `Năng lực ${comp.id} (${comp.nameVi}) · ${(officialSubmission.elapsedMs / 1000).toFixed(1)}s`,
      competencyId: officialSubmission.competencyId,
      pointsDelta: officialSubmission.totalPoints,
      timestamp: officialSubmission.submittedAt,
    });

    return {
      status: 'ok',
      submission: liveSubmission,
      officialSubmission,
      evaluation,
    };
  }

  const submission: AnswerSubmission = {
    ...baseFields,
    id: createReverseOrderedSelfPacedSubId(),
  };

  store.submissions.push(submission);

  const isPartial = evaluation.matchTier === 'fuzzy_partial';
  store.activityLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    classId: submission.classId,
    groupId: submission.groupId,
    action: syncedFromOffline
      ? isCorrect
        ? isPartial
          ? 'Đồng bộ ngoại tuyến · Gần đúng'
          : 'Đồng bộ ngoại tuyến · Đúng'
        : 'Đồng bộ ngoại tuyến · Chưa đúng'
      : isCorrect
        ? isPartial
          ? 'Trả lời gần đúng (Khuyến khích)'
          : 'Trả lời đúng'
        : 'Trả lời chưa đúng',
    detail: `Năng lực ${comp.id} (${comp.nameVi}) · ${(submission.elapsedMs / 1000).toFixed(1)}s`,
    competencyId: submission.competencyId,
    pointsDelta: submission.totalPoints,
    timestamp: submission.submittedAt,
  });

  return {
    status: 'ok',
    submission,
    officialSubmission: submission,
    evaluation,
    correctAnswer: resolvedCorrectAnswer,
  };
}

export interface LocalApiResult {
  ok: boolean;
  status: number;
  data: unknown;
}

export async function handleLocalApi(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    authToken?: string;
    learnerToken?: string;
  } = {},
  storage: StorageLike = defaultStorage,
): Promise<LocalApiResult> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://local.edubot');
  const pathname = parsedUrl.pathname;
  const body =
    typeof options.body === 'string'
      ? JSON.parse(options.body || '{}')
      : (options.body ?? {});

  const getLocalAuth = (store: StoreData): LocalAdminSession | null => {
    const sec = ensureLocalAdminSecurity(store.adminSecurity);
    return verifyLocalToken(options.authToken, sec.tokenVersion);
  };

  // GET /api/auth/domains
  if (pathname === '/api/auth/domains' && method === 'GET') {
    return {
      ok: true,
      status: 200,
      data: {
        projectId: firebaseConfig?.projectId || '',
        authDomain: firebaseConfig?.authDomain || '',
        devAppUrl: '',
        sharedAppUrl: '',
        callbackUrls: firebaseConfig?.authDomain
          ? [`https://${firebaseConfig.authDomain}/__/auth/handler`]
          : [],
      },
    };
  }

  // GET /api/teacher/auth-status
  if (pathname === '/api/teacher/auth-status' && method === 'GET') {
    const store = loadLocalStore(storage);
    const sec = ensureLocalAdminSecurity(store.adminSecurity);
    const auth = verifyLocalToken(options.authToken, sec.tokenVersion);
    return {
      ok: true,
      status: 200,
      data: {
        pinConfigured: Boolean(sec.pinHash),
        pinLockedByEnv: false,
        adminOnlyMode: sec.adminOnlyMode,
        adminEmails: auth ? sec.adminEmails : [],
        primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
        // Never allow anonymous first-run PIN setup on static GitHub Pages browsers
        canFirstRunSetup: false,
        isAuthenticated: Boolean(auth),
        authMethod: auth?.method ?? null,
        adminEmail: auth?.email ?? null,
        devAppUrl: '',
        sharedAppUrl: '',
      },
    };
  }

  // POST /api/teacher/setup-pin (disabled on static host — require Google Admin first)
  if (pathname === '/api/teacher/setup-pin' && method === 'POST') {
    return {
      ok: false,
      status: 403,
      data: {
        error:
          'Trên chế độ tĩnh (GitHub Pages), vui lòng đăng nhập bằng tài khoản Google Admin để thiết lập hoặc đổi mã PIN.',
      },
    };
  }

  // POST /api/teacher/verify-pin
  if (pathname === '/api/teacher/verify-pin' && method === 'POST') {
    if (localPinLockUntil > Date.now()) {
      const wait = Math.ceil((localPinLockUntil - Date.now()) / 1000);
      return {
        ok: false,
        status: 429,
        data: { error: `Nhập sai quá nhiều lần. Vui lòng thử lại sau ${wait} giây.` },
      };
    }
    const store = loadLocalStore(storage);
    const sec = ensureLocalAdminSecurity(store.adminSecurity);
    if (sec.adminOnlyMode || !sec.pinHash) {
      return {
        ok: false,
        status: 403,
        data: {
          error:
            'Chế độ Chỉ Admin Google đang bật. Vui lòng đăng nhập bằng tài khoản Google Admin.',
        },
      };
    }
    const pin = String((body as { pin?: string }).pin ?? '').trim();
    const ok = await verifyPinWebCrypto(pin, sec.pinHash);
    if (!ok) {
      localFailedPinCount += 1;
      if (localFailedPinCount >= 5) {
        localPinLockUntil = Date.now() + 60_000;
      }
      return {
        ok: false,
        status: 401,
        data: { error: 'Mã PIN Giáo viên chưa đúng. Vui lòng thử lại.' },
      };
    }
    localFailedPinCount = 0;
    localPinLockUntil = 0;
    const token = issueLocalToken({
      role: 'teacher',
      method: 'pin',
      tv: sec.tokenVersion,
    });
    return { ok: true, status: 200, data: { ok: true, token, authMethod: 'pin' } };
  }

  // POST /api/teacher/verify-google
  if (pathname === '/api/teacher/verify-google' && method === 'POST') {
    const { idToken } = body as { idToken?: string };
    if (!idToken) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Thiếu mã xác thực Google.' },
      };
    }
    const verified = await verifyGoogleIdTokenStatic(idToken);
    if (!verified || !verified.emailVerified) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Không thể xác thực tài khoản Google. Vui lòng đăng nhập lại.' },
      };
    }
    const store = loadLocalStore(storage);
    const sec = ensureLocalAdminSecurity(store.adminSecurity);
    if (!sec.adminEmails.includes(verified.email)) {
      return {
        ok: false,
        status: 403,
        data: {
          error: `Tài khoản ${verified.email} không có quyền Quản trị / Giáo viên. Học sinh chỉ được truy cập Cổng Học sinh.`,
        },
      };
    }
    const token = issueLocalToken({
      role: 'admin',
      method: 'google',
      email: verified.email,
      tv: sec.tokenVersion,
    });
    return {
      ok: true,
      status: 200,
      data: { ok: true, token, authMethod: 'google', adminEmail: verified.email },
    };
  }

  // POST /api/teacher/change-pin
  if (pathname === '/api/teacher/change-pin' && method === 'POST') {
    const store = loadLocalStore(storage);
    const sec = ensureLocalAdminSecurity(store.adminSecurity);
    const auth = verifyLocalToken(options.authToken, sec.tokenVersion);
    if (!auth) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Vui lòng đăng nhập Giáo viên / Admin trước.' },
      };
    }
    const { currentPin, newPin } = body as { currentPin?: string; newPin?: string };
    if (auth.method !== 'google' && sec.pinHash) {
      const okCurrent = await verifyPinWebCrypto(
        String(currentPin ?? '').trim(),
        sec.pinHash,
      );
      if (!okCurrent) {
        return {
          ok: false,
          status: 401,
          data: { error: 'Mã PIN hiện tại không chính xác.' },
        };
      }
    }
    const cleanNewPin = String(newPin ?? '').trim();
    const check = validateTeacherPin(cleanNewPin, 'vi');
    if (!check.valid) {
      return { ok: false, status: 400, data: { error: check.reason } };
    }
    sec.pinHash = await hashPinWebCrypto(cleanNewPin);
    sec.tokenVersion += 1;
    sec.updatedAt = new Date().toISOString();
    store.adminSecurity = sec;
    saveLocalStore(store, storage);
    const freshToken = issueLocalToken({
      role: auth.role,
      method: auth.method,
      email: auth.email,
      tv: sec.tokenVersion,
    });
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        token: freshToken,
        message: 'Đã cập nhật mã PIN Giáo viên mới thành công.',
      },
    };
  }

  // PUT /api/teacher/security-settings
  if (pathname === '/api/teacher/security-settings' && method === 'PUT') {
    const store = loadLocalStore(storage);
    const sec = ensureLocalAdminSecurity(store.adminSecurity);
    const auth = verifyLocalToken(options.authToken, sec.tokenVersion);
    if (!auth) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Vui lòng đăng nhập Giáo viên / Admin trước.' },
      };
    }
    const { adminOnlyMode, adminEmails } = body as {
      adminOnlyMode?: boolean;
      adminEmails?: string[];
    };
    if (typeof adminOnlyMode === 'boolean') {
      sec.adminOnlyMode = adminOnlyMode;
    }
    if (Array.isArray(adminEmails)) {
      const set = new Set<string>([PRIMARY_ADMIN_EMAIL.toLowerCase()]);
      for (const e of adminEmails) {
        const clean = String(e || '').trim().toLowerCase();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) set.add(clean);
      }
      sec.adminEmails = Array.from(set);
    }
    sec.tokenVersion += 1;
    sec.updatedAt = new Date().toISOString();
    store.adminSecurity = sec;
    saveLocalStore(store, storage);
    const freshToken = issueLocalToken({
      role: auth.role,
      method: auth.method,
      email: auth.email,
      tv: sec.tokenVersion,
    });
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        token: freshToken,
        adminOnlyMode: sec.adminOnlyMode,
        adminEmails: sec.adminEmails,
        primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
      },
    };
  }

  // GET /api/bootstrap
  if (pathname === '/api/bootstrap' && method === 'GET') {
    const ws = parsedUrl.searchParams.get('ws') || '';
    const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
    const skipCloudSubs = parsedUrl.searchParams.get('skipCloudSubs') === '1';
    const preStore = loadLocalStore(storage);
    const includeAnswers =
      parsedUrl.searchParams.get('role') === 'teacher' && Boolean(getLocalAuth(preStore));

    const storeIsOnlyDemoSeed = isDefaultSeedClassesOnly(preStore.classes);
    // Student / unauthenticated requests ALWAYS hydrate authoritative teacher classes, lessons,
    // notifications (and submissions ONLY when needed — skipped on non-honor student loads to save 300 reads/tablet!).
    // Authenticated teacher requests also hydrate when the local store only holds starter demo classes (5A/5B/6A).
    const resolvedWsId = await hydrateLocalFromPublicWorkspace(ws, storage, {
      replaceContent: !includeAnswers || storeIsOnlyDemoSeed,
      forceRefresh: forceRefresh || storeIsOnlyDemoSeed,
      skipSubmissions: skipCloudSubs && !includeAnswers,
    });

    const store = loadLocalStore(storage);
    const classId = parsedUrl.searchParams.get('classId') || '';
    const lessonIdFilter = parsedUrl.searchParams.get('lessonId') || '';
    const groupIdFilter = parsedUrl.searchParams.get('groupId') || '';
    const lang = (parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'vi') as Language;

    const targetClassId =
      classId && store.classes.some((c) => c.id === classId)
        ? classId
        : store.classes[0]?.id || '';

    // Strict class isolation for students: only expose lessons assigned to their class
    const visibleLessons =
      !includeAnswers && classId
        ? store.lessons.filter((l) => isLessonAssignedToClass(l, classId))
        : store.lessons;

    const sanitizedLessons = visibleLessons.map((lesson) => ({
      ...lesson,
      questions: lesson.questions.map((q) =>
        includeAnswers ? q : { ...q, correctAnswer: undefined },
      ),
    }));

    const leaderboard = buildLeaderboard(
      targetClassId,
      store.submissions,
      lang,
      lessonIdFilter || undefined,
    );
    const domainChampions = buildDomainChampions(
      targetClassId,
      store.submissions,
      lang,
      lessonIdFilter || undefined,
    );
    const competencyMatrix = buildCompetencyMatrix(
      store.lessons,
      store.submissions,
      classId || undefined,
    );

    const tabletNumberFilter = Number(parsedUrl.searchParams.get('tabletNumber') || 0);
    const targetProgressSlot =
      tabletNumberFilter >= 1 && tabletNumberFilter <= 10
        ? getTabletSlotKey(tabletNumberFilter)
        : groupIdFilter
          ? getTabletSlotKey(undefined, groupIdFilter)
          : '';
    const groupProgress: Record<
      string,
      { answeredQuestionIds: string[]; correctCount: number; totalPoints: number }
    > = {};
    if (classId && targetProgressSlot) {
      const canonicalSubs = dedupeOfficialSubmissionsBySlotQuestion(store.submissions);
      for (const sub of canonicalSubs) {
        if (
          isSameClassId(sub.classId, classId) &&
          getTabletSlotKey(sub.tabletNumber, sub.groupId) === targetProgressSlot
        ) {
          const entry = groupProgress[sub.lessonId] ?? {
            answeredQuestionIds: [],
            correctCount: 0,
            totalPoints: 0,
          };
          if (!entry.answeredQuestionIds.includes(sub.questionId)) {
            entry.answeredQuestionIds.push(sub.questionId);
            if (sub.isCorrect) entry.correctCount += 1;
            entry.totalPoints += sub.totalPoints;
          }
          groupProgress[sub.lessonId] = entry;
        }
      }
    }

    const visibleLessonIds = new Set(visibleLessons.map((l) => l.id));
    const notifications = store.notifications
      .filter((n) => {
        if (classId && n.classId !== classId) return false;
        if (!includeAnswers && classId && n.lessonId && !visibleLessonIds.has(n.lessonId)) {
          return false;
        }
        return true;
      })
      .slice(0, 20);

    const activityLogs = store.activityLogs
      .filter((l) => !classId || l.classId === classId)
      .slice(0, 60);

    const studentMem = loadStudentPublicMemory(storage);
    return {
      ok: true,
      status: 200,
      data: {
        classes: store.classes,
        lessons: sanitizedLessons,
        leaderboard,
        domainChampions,
        competencyMatrix,
        notifications,
        activityLogs,
        groupProgress,
        submissionsCount: store.submissions.length,
        activeWorkspaceId: resolvedWsId || activePublicWorkspaceId,
        syncMeta: store.syncMeta ?? null,
        studentMemoryMeta: studentMem
          ? {
              revision: studentMem.revision,
              publishedAt: studentMem.publishedAt,
              publishedBy: studentMem.publishedBy,
              workspaceId: studentMem.workspaceId,
              classesCount: studentMem.classes.length,
              lessonsCount: studentMem.lessons.length,
            }
          : null,
        ...(includeAnswers ? { submissions: store.submissions } : {}),
      },
    };
  }

  // GET /api/student-memory (Public zero-login read of dedicated Student Public Memory — strips answer keys!)
  if (pathname === '/api/student-memory' && method === 'GET') {
    const mem = loadStudentPublicMemory(storage);
    const classId = parsedUrl.searchParams.get('classId') || '';
    if (!mem) {
      return { ok: true, status: 200, data: { memory: null } };
    }
    const visibleLessons = classId
      ? mem.lessons.filter((l) => isLessonAssignedToClass(l, classId))
      : mem.lessons;
    return {
      ok: true,
      status: 200,
      data: {
        memory: {
          version: mem.version,
          revision: mem.revision,
          publishedAt: mem.publishedAt,
          workspaceId: mem.workspaceId,
          classesCount: mem.classes.length,
          lessonsCount: mem.lessons.length,
          classes: mem.classes,
          lessons: visibleLessons.map((lesson) => ({
            ...lesson,
            questions: lesson.questions.map((q) => ({ ...q, correctAnswer: undefined })),
          })),
          notifications: classId
            ? mem.notifications.filter((n) => n.classId === normalizeClassCode(classId))
            : mem.notifications,
        },
      },
    };
  }

  // GET /api/live-session (Public zero-login read of active Teacher-Paced Live Session for a class)
  if (pathname === '/api/live-session' && method === 'GET') {
    const rawClassId = parsedUrl.searchParams.get('classId') || '';
    const localOnly = parsedUrl.searchParams.get('localOnly') === '1';
    const sessionOnly = parsedUrl.searchParams.get('sessionOnly') === '1';
    const normClassId = normalizeClassCode(rawClassId);
    if (!normClassId) {
      return { ok: true, status: 200, data: { session: null, submissions: [] } };
    }
    const store = loadLocalStore(storage);
    const localSession = store.liveSessions?.[normClassId] ?? null;

    let cloudSession: LiveQuizSession | null = null;
    let cloudEmbeddedLesson: Lesson | null = null;
    if (!localOnly && !isFirestoreQuotaCooldownActive()) {
      try {
        const fetched = await fetchLiveQuizSessionWithLessonViaRest(firebaseConfig, normClassId);
        cloudSession = fetched.session;
        cloudEmbeddedLesson = fetched.embeddedLesson;
      } catch {
        // Non-fatal
      }
    }

    let resolved: LiveQuizSession | null = localSession;
    let storeDirty = false;
    if (cloudSession) {
      const cloudTs = Date.parse(cloudSession.updatedAt || '') || 0;
      const localTs = Date.parse(localSession?.updatedAt || '') || 0;
      if (!localSession || cloudTs >= localTs) {
        resolved = cloudSession;
        store.liveSessions = { ...(store.liveSessions ?? {}), [normClassId]: cloudSession };
        storeDirty = true;
      }
    }
    if (cloudEmbeddedLesson && !store.lessons.some((l) => l.id === cloudEmbeddedLesson!.id)) {
      const assigned = Array.from(
        new Set([...(cloudEmbeddedLesson.assignedClassIds ?? []), normClassId]),
      );
      store.lessons.push({ ...cloudEmbeddedLesson, assignedClassIds: assigned });
      storeDirty = true;
    }
    if (storeDirty) {
      saveLocalStore(store, storage);
    }

    const activeSession = resolved && resolved.active ? resolved : null;

    // Pull ONLY submissions scoped to this exact Live Presentation sessionId
    // so earlier Self-Paced answers NEVER lock out students or pollute live rankings!
    let submissions: AnswerSubmission[] = activeSession
      ? filterSubmissionsForLiveSession(
          store.liveSessionSubmissions?.[activeSession.sessionId] ?? [],
          activeSession.sessionId,
        )
      : [];

    if (activeSession && !localOnly && !sessionOnly && !isFirestoreQuotaCooldownActive()) {
      const liveWsId = getLiveSessionDocId(normClassId);
      try {
        const { ok, submissions: rows } = await fetchPublicSubmissionsViaRestDetailed(
          firebaseConfig,
          liveWsId,
        );
        if (ok && rows.length > 0) {
          const matching = filterSubmissionsForLiveSession(rows, activeSession.sessionId).filter(
            (s) =>
              !isDemoSeedArtifactId(s.id) &&
              normalizeClassCode(s.classId) === normClassId &&
              s.lessonId === activeSession.lessonId,
          );
          if (matching.length > 0) {
            submissions = mergeLatestSubmissions(submissions, matching);
          }
        }
      } catch {
        // Non-fatal
      }
    }

    const matchedLesson = activeSession
      ? store.lessons.find((l) => l.id === activeSession.lessonId) ?? cloudEmbeddedLesson
      : null;
    const strippedLesson = matchedLesson
      ? {
          ...matchedLesson,
          questions: matchedLesson.questions.map((q) => ({ ...q, correctAnswer: undefined })),
        }
      : null;

    return { ok: true, status: 200, data: { session: activeSession, submissions, lesson: strippedLesson } };
  }

  // =========================================================================
  // ISOLATED MODE: ĐẤU TRƯỜNG 10 MÁY TÍNH BẢNG (10 NHÓM)
  // Strictly isolated in `store.tenGroupArenas` & `publicWorkspaces/ARENA10-{CLASS}`.
  // Never touches `store.submissions`, `store.activityLogs`, or `store.liveSessions`.
  // =========================================================================

  // GET /api/ten-group-arena (Public zero-login read)
  if (pathname === '/api/ten-group-arena' && method === 'GET') {
    const rawClassId = parsedUrl.searchParams.get('classId') || '';
    const localOnly = parsedUrl.searchParams.get('localOnly') === '1';
    const sessionOnly = parsedUrl.searchParams.get('sessionOnly') === '1';
    const normClassId = normalizeClassCode(rawClassId);
    if (!normClassId) {
      return { ok: true, status: 200, data: { arena: null, submissions: [], revealedAnswer: null, lesson: null } };
    }

    const store = loadLocalStore(storage);
    let remoteArena = null;
    let remoteEmbeddedLesson: Lesson | null = null;
    let remoteSubs: TenGroupArenaRoundSubmission[] = [];
    if (!localOnly && !isFirestoreQuotaCooldownActive()) {
      try {
        if (sessionOnly) {
          const a = await fetchTenGroupArenaWithLessonViaRest(firebaseConfig, normClassId);
          remoteArena = a.arena;
          remoteEmbeddedLesson = a.embeddedLesson;
        } else {
          const [a, s] = await Promise.all([
            fetchTenGroupArenaWithLessonViaRest(firebaseConfig, normClassId),
            fetchTenGroupArenaSubmissionsViaRest(firebaseConfig, normClassId),
          ]);
          remoteArena = a.arena;
          remoteEmbeddedLesson = a.embeddedLesson;
          if (s.ok) remoteSubs = s.submissions;
        }
      } catch {
        // Non-fatal: local store & cache remain active offline
      }
    }

    // Read-only fallback to dedicated studentPublicMemory if store.lessons is empty on static host
    const mem = loadStudentPublicMemory(storage);
    const readOnlyStore: StoreData =
      store.lessons.length > 0 || !mem?.lessons?.length
        ? store
        : { ...store, lessons: mem.lessons };

    const result = buildTenGroupArenaPublicResponse(
      readOnlyStore,
      normClassId,
      remoteArena,
      remoteSubs,
      remoteEmbeddedLesson,
    );
    if (readOnlyStore !== store && readOnlyStore.tenGroupArenas) {
      store.tenGroupArenas = readOnlyStore.tenGroupArenas;
    }
    if (remoteArena || remoteSubs.length > 0 || remoteEmbeddedLesson) {
      saveLocalStore(store, storage);
    }
    return { ok: true, status: 200, data: result };
  }

  // POST /api/ten-group-arena/submit (Public zero-login isolated grading & storage)
  if (pathname === '/api/ten-group-arena/submit' && method === 'POST') {
    const payload = body as TenGroupArenaSubmitPayload;
    const store = loadLocalStore(storage);
    const mem = loadStudentPublicMemory(storage);
    const readOnlyStore: StoreData =
      store.lessons.some((l) => l.id === payload?.lessonId) || !mem?.lessons?.length
        ? store
        : { ...store, lessons: [...store.lessons, ...mem.lessons] };

    let outcome = gradeAndStoreTenGroupArenaAnswer(readOnlyStore, payload, false);
    if (!outcome.ok && outcome.status === 404 && payload?.classId) {
      try {
        const normClassId = normalizeClassCode(payload.classId);
        const fetched = await fetchTenGroupArenaWithLessonViaRest(firebaseConfig, normClassId);
        if (fetched.arena || fetched.embeddedLesson) {
          buildTenGroupArenaPublicResponse(
            readOnlyStore,
            normClassId,
            fetched.arena,
            [],
            fetched.embeddedLesson,
          );
          outcome = gradeAndStoreTenGroupArenaAnswer(readOnlyStore, payload, false);
        }
      } catch {
        // Non-fatal
      }
    }
    if (!outcome.ok) {
      return { ok: false, status: outcome.status, data: { error: outcome.error } };
    }
    if (readOnlyStore !== store && readOnlyStore.tenGroupArenas) {
      store.tenGroupArenas = readOnlyStore.tenGroupArenas;
    }
    saveLocalStore(store, storage);

    try {
      void writeTenGroupArenaSubmissionViaRest(
        firebaseConfig,
        outcome.submission.classId,
        outcome.submission,
      ).then((ok) => {
        if (!ok && typeof window !== 'undefined') {
          void import('./tenGroupArenaSync')
            .then(({ writeTenGroupArenaSubmissionViaSdk }) =>
              writeTenGroupArenaSubmissionViaSdk(outcome.submission.classId, outcome.submission),
            )
            .catch(() => undefined);
        }
      });
    } catch {
      // Non-fatal
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        alreadySubmitted: outcome.alreadySubmitted,
        submission: outcome.submission,
      },
    };
  }

  // POST /api/ten-group-arena/sync-offline (Public zero-login offline queue replay)
  if (pathname === '/api/ten-group-arena/sync-offline' && method === 'POST') {
    const payload = body as { items?: TenGroupArenaOfflineItem[]; lang?: Language };
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const lang: Language = payload?.lang === 'en' ? 'en' : 'vi';
    const store = loadLocalStore(storage);
    const mem = loadStudentPublicMemory(storage);
    const readOnlyStore: StoreData =
      !mem?.lessons?.length
        ? store
        : { ...store, lessons: dedupeById([...store.lessons, ...mem.lessons]) };

    const syncedLocalIds: string[] = [];
    const submissions: TenGroupArenaRoundSubmission[] = [];

    for (const item of items) {
      const outcome = gradeAndStoreTenGroupArenaAnswer(
        readOnlyStore,
        {
          arenaId: item.arenaId,
          classId: item.classId,
          tabletNumber: item.tabletNumber,
          tabletResetVersion: item.tabletResetVersion,
          groupName: item.groupName,
          lessonId: item.lessonId,
          questionId: item.questionId,
          userAnswer: item.userAnswer,
          elapsedMs: item.elapsedMs,
          lang,
          submittedAt: item.submittedAt,
        },
        true,
      );
      if (outcome.ok) {
        syncedLocalIds.push(item.localId);
        submissions.push(outcome.submission);
      }
    }

    if (readOnlyStore !== store && readOnlyStore.tenGroupArenas) {
      store.tenGroupArenas = readOnlyStore.tenGroupArenas;
    }
    if (submissions.length > 0) {
      saveLocalStore(store, storage);
      try {
        for (const sub of submissions) {
          void writeTenGroupArenaSubmissionViaRest(firebaseConfig, sub.classId, sub);
        }
      } catch {
        // Non-fatal
      }
    }

    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        syncedCount: syncedLocalIds.length,
        syncedLocalIds,
        submissions,
      },
    };
  }

  const isTeacherOnlyPath =
    pathname.startsWith('/api/workspace/') ||
    pathname === '/api/sync/cloud-hydrate' ||
    pathname === '/api/student-memory/publish' ||
    (pathname === '/api/live-session' && method !== 'GET') ||
    pathname === '/api/ten-group-arena/control' ||
    pathname.startsWith('/api/classes') ||
    pathname.startsWith('/api/lessons') ||
    pathname.startsWith('/api/submissions/');

  if (isTeacherOnlyPath) {
    const authStore = loadLocalStore(storage);
    if (!getLocalAuth(authStore)) {
      return {
        ok: false,
        status: 401,
        data: {
          error:
            'Phiên Giáo viên / Admin chưa xác thực. Vui lòng đăng nhập lại.',
        },
      };
    }
  }

  // POST /api/live-session (Teacher-authenticated update for Kahoot/Quizizz live presentation)
  if (pathname === '/api/live-session' && method === 'POST') {
    const payload = body as Partial<LiveQuizSession>;
    const normClassId = normalizeClassCode(payload.classId || '');
    if (!normClassId || !payload.lessonId) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Thiếu mã lớp hoặc mã bài học cho phiên trình chiếu trực tiếp.' },
      };
    }
    const store = loadLocalStore(storage);
    const lesson = store.lessons.find((l) => l.id === payload.lessonId);
    const totalQuestions = Math.max(
      1,
      Number(payload.totalQuestions) || lesson?.questions.length || 1,
    );
    const nextSession: LiveQuizSession = {
      sessionId: String(payload.sessionId || `live-${Date.now()}`).slice(0, 80),
      classId: normClassId,
      lessonId: String(payload.lessonId),
      lessonTitle: String(payload.lessonTitle || lesson?.title || 'Bài học trực tiếp').slice(0, 240),
      hostName: String(payload.hostName || 'Giáo viên').slice(0, 120),
      workspaceId: String(payload.workspaceId || activePublicWorkspaceId || DEFAULT_PUBLIC_WORKSPACE_ID),
      phase:
        payload.phase === 'lobby' ||
        payload.phase === 'question' ||
        payload.phase === 'reveal' ||
        payload.phase === 'leaderboard' ||
        payload.phase === 'finished'
          ? payload.phase
          : 'lobby',
      currentQuestionIndex: Math.max(
        0,
        Math.min(totalQuestions - 1, Math.round(Number(payload.currentQuestionIndex) || 0)),
      ),
      totalQuestions,
      questionDurationSec: Math.max(
        1,
        Math.min(180, Math.round(Number(payload.questionDurationSec) || 30)),
      ),
      questionStartedAt: String(payload.questionStartedAt || new Date().toISOString()),
      active: payload.active !== false,
      updatedAt: new Date().toISOString(),
    };
    store.liveSessions = { ...(store.liveSessions ?? {}), [normClassId]: nextSession };
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { ok: true, session: nextSession } };
  }

  // POST /api/ten-group-arena/control (Teacher-authenticated control for Ten-Group Arena)
  if (pathname === '/api/ten-group-arena/control' && method === 'POST') {
    const payload = body as TenGroupArenaControlPayload;
    const store = loadLocalStore(storage);
    const outcome = applyTenGroupArenaControl(store, payload);
    if (!outcome.ok) {
      return { ok: false, status: outcome.status, data: { error: outcome.error } };
    }
    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        arena: outcome.record.state,
        submissions: outcome.record.submissions,
      },
    };
  }

  // POST /api/student-memory/publish (Teacher-authenticated publish into dedicated Student Public Memory)
  if (pathname === '/api/student-memory/publish' && method === 'POST') {
    const store = loadLocalStore(storage);
    const payload = body as {
      classes?: ClassRoom[];
      lessons?: Lesson[];
      notifications?: PushNotification[];
      workspaceId?: string;
      publishedBy?: string;
    };
    const nextClasses = Array.isArray(payload.classes) && payload.classes.length > 0
      ? payload.classes
      : store.classes;
    const nextLessons = Array.isArray(payload.lessons) && payload.lessons.length > 0
      ? payload.lessons
      : store.lessons;
    const nextNotifs = Array.isArray(payload.notifications)
      ? payload.notifications
      : store.notifications;

    const saved = saveStudentPublicMemory(
      {
        classes: nextClasses,
        lessons: nextLessons,
        notifications: nextNotifs,
        workspaceId: payload.workspaceId || store.syncMeta?.workspaceId || activePublicWorkspaceId,
        publishedBy: payload.publishedBy || store.syncMeta?.ownerEmail,
      },
      storage,
    );
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        memory: saved
          ? {
              revision: saved.revision,
              publishedAt: saved.publishedAt,
              publishedBy: saved.publishedBy,
              workspaceId: saved.workspaceId,
              classesCount: saved.classes.length,
              lessonsCount: saved.lessons.length,
            }
          : null,
      },
    };
  }

  // GET /api/workspace/export
  if (pathname === '/api/workspace/export' && method === 'GET') {
    const store = loadLocalStore(storage);
    return {
      ok: true,
      status: 200,
      data: {
        exportedAt: new Date().toISOString(),
        classes: store.classes,
        lessons: store.lessons,
      },
    };
  }

  // POST /api/workspace/import
  if (pathname === '/api/workspace/import' && method === 'POST') {
    const payload = body as { classes?: ClassRoom[]; lessons?: Lesson[] };
    if (!Array.isArray(payload.classes) && !Array.isArray(payload.lessons)) {
      return { ok: false, status: 400, data: { error: 'Tệp cấu hình không hợp lệ.' } };
    }
    const store = loadLocalStore(storage);
    let importedClasses = 0;
    let importedLessons = 0;

    if (Array.isArray(payload.classes)) {
      const classMap = new Map(store.classes.map((c) => [c.id, c]));
      for (const cls of payload.classes) {
        if (cls?.id && cls?.name) {
          classMap.set(cls.id, cls);
          importedClasses++;
        }
      }
      store.classes = Array.from(classMap.values());
    }

    if (Array.isArray(payload.lessons)) {
      const lessonMap = new Map(store.lessons.map((l) => [l.id, l]));
      for (const lesson of payload.lessons) {
        if (
          lesson?.id &&
          lesson?.title &&
          Array.isArray(lesson.questions) &&
          lesson.questions.length > 0
        ) {
          lessonMap.set(lesson.id, lesson);
          importedLessons++;
        }
      }
      store.lessons = Array.from(lessonMap.values());
    }

    saveLocalStore(store, storage);
    saveStudentPublicMemory(
      {
        classes: store.classes,
        lessons: store.lessons,
        notifications: store.notifications,
        workspaceId: store.syncMeta?.workspaceId || activePublicWorkspaceId,
      },
      storage,
    );
    return { ok: true, status: 200, data: { ok: true, importedClasses, importedLessons } };
  }

  // POST /api/sync/cloud-hydrate
  if (pathname === '/api/sync/cloud-hydrate' && method === 'POST') {
    const payload = body as CloudHydratePayload;
    const store = loadLocalStore(storage);
    const syncMeta = applyAuthoritativeCloudHydrate(store, payload);
    saveLocalStore(store, storage);
    const studentMemory = saveStudentPublicMemory(
      {
        classes: store.classes,
        lessons: store.lessons,
        notifications: store.notifications,
        workspaceId: syncMeta.workspaceId,
        publishedBy: syncMeta.ownerEmail,
      },
      storage,
    );
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        syncMeta,
        studentMemoryMeta: studentMemory
          ? {
              revision: studentMemory.revision,
              publishedAt: studentMemory.publishedAt,
              publishedBy: studentMemory.publishedBy,
              workspaceId: studentMemory.workspaceId,
              classesCount: studentMemory.classes.length,
              lessonsCount: studentMemory.lessons.length,
            }
          : null,
      },
    };
  }

  // POST /api/classes
  if (pathname === '/api/classes' && method === 'POST') {
    const { id, name, grade, teacherName } = body as Partial<ClassRoom>;
    const cleanId = normalizeClassCode(id ?? '');
    if (!cleanId || !name?.trim()) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng nhập Mã lớp (không dấu) và Tên lớp học.' },
      };
    }
    const store = loadLocalStore(storage);
    const existing = store.classes.find((c) => c.id === cleanId);
    let savedClass: ClassRoom;
    if (existing) {
      existing.name = name.trim();
      existing.grade = grade?.trim() || existing.grade;
      existing.teacherName = teacherName?.trim() || existing.teacherName;
      savedClass = existing;
    } else {
      savedClass = {
        id: cleanId,
        name: name.trim(),
        grade: grade?.trim() || 'Khối 5',
        teacherName: teacherName?.trim() || 'Giáo viên',
        createdAt: new Date().toISOString(),
      };
      store.classes.unshift(savedClass);
    }
    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: { classes: store.classes, createdId: cleanId, classRoom: savedClass },
    };
  }

  // PUT / DELETE /api/classes/:id
  const classMatch = pathname.match(/^\/api\/classes\/([^/]+)$/);
  if (classMatch && method === 'PUT') {
    const oldId = decodeURIComponent(classMatch[1]);
    const { newId, name, grade, teacherName } = body as Partial<ClassRoom> & {
      newId?: string;
    };
    if (!name?.trim()) {
      return { ok: false, status: 400, data: { error: 'Tên lớp học không được để trống.' } };
    }
    const store = loadLocalStore(storage);
    const target = store.classes.find((c) => c.id === oldId);
    if (!target) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy lớp học cần chỉnh sửa.' } };
    }
    const nextId = newId?.trim() ? normalizeClassCode(newId) : oldId;
    if (!nextId) {
      return { ok: false, status: 400, data: { error: 'Mã lớp mới không hợp lệ.' } };
    }
    if (nextId !== oldId) {
      if (store.classes.some((c) => c.id === nextId)) {
        return { ok: false, status: 409, data: { error: `Mã lớp "${nextId}" đã tồn tại.` } };
      }
      target.id = nextId;
      for (const lesson of store.lessons) {
        lesson.assignedClassIds = Array.from(
          new Set(lesson.assignedClassIds.map((cid) => (cid === oldId ? nextId : cid))),
        );
      }
      for (const sub of store.submissions) if (sub.classId === oldId) sub.classId = nextId;
      for (const notif of store.notifications) if (notif.classId === oldId) notif.classId = nextId;
      for (const log of store.activityLogs) if (log.classId === oldId) log.classId = nextId;
    }
    target.name = name.trim();
    target.grade = grade?.trim() || target.grade;
    target.teacherName = teacherName?.trim() || target.teacherName;
    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: { classRoom: target, classes: store.classes, oldId },
    };
  }

  if (classMatch && method === 'DELETE') {
    const classId = decodeURIComponent(classMatch[1]);
    const store = loadLocalStore(storage);
    if (!store.classes.some((c) => c.id === classId)) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy lớp học.' } };
    }
    if (store.classes.length <= 1) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Cần giữ lại ít nhất 1 lớp học trong hệ thống.' },
      };
    }
    store.classes = store.classes.filter((c) => c.id !== classId);
    for (const lesson of store.lessons) {
      lesson.assignedClassIds = lesson.assignedClassIds.filter((cid) => cid !== classId);
    }
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { ok: true, classes: store.classes } };
  }

  // POST /api/lessons/save-generated (Persist AI lesson generated directly in Teacher browser on GitHub Pages)
  if (pathname === '/api/lessons/save-generated' && method === 'POST') {
    const incoming = (body as { lesson?: Lesson })?.lesson;
    if (!incoming || !incoming.title?.trim() || !Array.isArray(incoming.questions) || incoming.questions.length === 0) {
      return { ok: false, status: 400, data: { error: 'Dữ liệu bài học AI không hợp lệ.' } };
    }
    const store = loadLocalStore(storage);
    const targetClasses =
      incoming.assignedClassIds && incoming.assignedClassIds.length > 0
        ? Array.from(new Set(incoming.assignedClassIds.map((c) => normalizeClassCode(c)).filter(Boolean)))
        : store.classes[0]?.id
          ? [store.classes[0].id]
          : [];
    const savedLesson: Lesson = {
      ...incoming,
      id: incoming.id || `lesson-${Date.now()}`,
      assignedClassIds: targetClasses,
      createdAt: incoming.createdAt || new Date().toISOString(),
    };
    store.lessons = [savedLesson, ...store.lessons.filter((l) => l.id !== savedLesson.id)];
    for (const classId of targetClasses) {
      store.notifications.unshift({
        id: `notif-${Date.now()}-${classId}`,
        classId,
        lessonId: savedLesson.id,
        title: `Bài tập mới: ${savedLesson.title}`,
        message: `Giáo viên vừa giao ${savedLesson.questions.length} câu hỏi Công dân số cho lớp ${classId}. Hãy tra cứu từ khóa AI và chinh phục bảng xếp hạng!`,
        createdAt: new Date().toISOString(),
        readByGroupIds: [],
      });
    }
    store.activityLogs.unshift({
      id: `log-${Date.now()}`,
      classId: targetClasses[0],
      groupId: 'Giáo viên',
      action: 'Tạo bài học AI',
      detail: `${savedLesson.title} (${savedLesson.questions.length} câu hỏi · Giao cho ${targetClasses.join(', ')})`,
      timestamp: new Date().toISOString(),
    });
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { lesson: savedLesson } };
  }

  // POST /api/lessons/generate (static hosting notice)
  if (pathname === '/api/lessons/generate' && method === 'POST') {
    const lang = (body as { language?: Language }).language === 'en' ? 'en' : 'vi';
    return {
      ok: false,
      status: 503,
      data: {
        error:
          lang === 'vi'
            ? 'Trang đang chạy trên máy chủ tĩnh GitHub Pages (không có Node.js để gọi Gemini AI trực tiếp). Thầy/cô hãy nhập Gemini API Key cá nhân ngay ở ô bên trên để tạo bài AI trực tiếp tại đây, hoặc tạo trên AI Studio rồi đồng bộ Firestore.'
            : 'Running on static GitHub Pages (no backend server). Paste your personal Gemini API Key above to generate AI lessons directly here, or generate in AI Studio and sync via Firestore.',
      },
    };
  }

  // POST /api/lessons/:id/assign
  const assignMatch = pathname.match(/^\/api\/lessons\/([^/]+)\/assign$/);
  if (assignMatch && method === 'POST') {
    const lessonId = decodeURIComponent(assignMatch[1]);
    const { classIds } = body as { classIds?: string[] };
    const store = loadLocalStore(storage);
    const lesson = store.lessons.find((l) => l.id === lessonId);
    if (!lesson) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy bài học.' } };
    }
    const previous = new Set(lesson.assignedClassIds.map((c) => normalizeClassCode(c)));
    const nextList = Array.from(
      new Set((classIds ?? []).map((c) => normalizeClassCode(String(c ?? ''))).filter(Boolean)),
    );
    lesson.assignedClassIds = nextList;
    for (const cid of nextList) {
      if (!previous.has(cid)) {
        store.notifications.unshift({
          id: `notif-${Date.now()}-${cid}`,
          classId: cid,
          lessonId: lesson.id,
          title: `Bài tập mới: ${lesson.title}`,
          message: `Bài học "${lesson.title}" vừa được giao thêm cho lớp ${cid}!`,
          createdAt: new Date().toISOString(),
          readByGroupIds: [],
        });
      }
    }
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { lesson } };
  }

  // PUT / DELETE /api/lessons/:id
  const lessonMatch = pathname.match(/^\/api\/lessons\/([^/]+)$/);
  if (lessonMatch && method === 'PUT') {
    const lessonId = decodeURIComponent(lessonMatch[1]);
    const { title, topic, summary, assignedClassIds, questions } = body as Partial<Lesson>;
    if (!title?.trim()) {
      return { ok: false, status: 400, data: { error: 'Tên bài học không được để trống.' } };
    }
    if (!Array.isArray(questions) || questions.length === 0) {
      return { ok: false, status: 400, data: { error: 'Bài học cần có ít nhất 1 câu hỏi.' } };
    }
    const store = loadLocalStore(storage);
    const lesson = store.lessons.find((l) => l.id === lessonId);
    if (!lesson) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy bài học cần chỉnh sửa.' } };
    }
    const sanitizedQuestions: Question[] = questions.map((q, idx) => {
      const compIds =
        Array.isArray(q.competencyIds) && q.competencyIds.length > 0
          ? q.competencyIds
          : [q.competencyId || '1.1'];
      const qType: QuestionType =
        q.type === 'fill_blank' ||
        q.type === 'short_answer' ||
        q.type === 'true_false' ||
        q.type === 'true_false_multi'
          ? q.type
          : 'multiple_choice';
      const cleanedOptions =
        qType === 'multiple_choice' || qType === 'true_false_multi'
          ? (q.options ?? []).map((opt) => opt.trim()).filter(Boolean)
          : qType === 'true_false'
            ? ['Đúng', 'Sai']
            : undefined;
      return {
        id: q.id?.trim() || `${lessonId}-q${idx + 1}`,
        type: qType,
        questionText: (q.questionText ?? '').trim(),
        ...(cleanedOptions && cleanedOptions.length >= 2 ? { options: cleanedOptions } : {}),
        aiSearchKeywordHint: (q.aiSearchKeywordHint ?? '').trim() || 'công dân số TT 02/2025',
        correctAnswer: (q.correctAnswer ?? '').trim(),
        competencyId: compIds[0],
        competencyIds: compIds,
        explanation: (q.explanation ?? '').trim(),
      };
    });
    if (sanitizedQuestions.some((q) => !q.questionText || !q.correctAnswer)) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Mỗi câu hỏi cần có đầy đủ nội dung câu hỏi và đáp án đúng.' },
      };
    }
    lesson.title = title.trim();
    lesson.topic = topic?.trim() || lesson.topic;
    lesson.summary = summary?.trim() ?? lesson.summary;
    lesson.assignedClassIds = Array.isArray(assignedClassIds)
      ? Array.from(new Set(assignedClassIds))
      : lesson.assignedClassIds;
    lesson.questions = sanitizedQuestions;
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { lesson } };
  }

  if (lessonMatch && method === 'DELETE') {
    const lessonId = decodeURIComponent(lessonMatch[1]);
    const store = loadLocalStore(storage);
    store.lessons = store.lessons.filter((l) => l.id !== lessonId);
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { ok: true } };
  }

  // POST /api/submissions/:id/override (Teacher manual review / re-grade)
  const overrideMatch = pathname.match(/^\/api\/submissions\/([^/]+)\/override$/);
  if (overrideMatch && method === 'POST') {
    const subId = decodeURIComponent(overrideMatch[1]);
    const { isCorrect } = body as { isCorrect?: boolean };
    if (typeof isCorrect !== 'boolean') {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng chọn kết quả chấm lại (Đúng hoặc Chưa đúng).' },
      };
    }
    const store = loadLocalStore(storage);
    const sub = store.submissions.find((s) => s.id === subId);
    if (!sub) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy bài làm cần phúc khảo.' } };
    }
    const lesson = store.lessons.find((l) => l.id === sub.lessonId);
    const question = lesson?.questions.find((q) => q.id === sub.questionId);
    const breakdown = calculatePoints(isCorrect, sub.elapsedMs, question?.type ?? 'fill_blank');

    sub.isCorrect = isCorrect;
    sub.basePoints = breakdown.basePoints;
    sub.speedBonus = breakdown.speedBonus;
    sub.totalPoints = breakdown.totalPoints;
    sub.feedbackText = isCorrect
      ? `[GV phúc khảo] Công nhận đáp án đúng! Nhóm ${sub.groupName} nhận +${breakdown.totalPoints} điểm.`
      : `[GV phúc khảo] Đánh dấu chưa đạt (0 điểm).`;

    store.activityLogs.unshift({
      id: `log-ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      classId: sub.classId,
      groupId: sub.groupId,
      action: isCorrect ? 'GV phúc khảo · Công nhận đúng' : 'GV phúc khảo · Chưa đúng',
      detail: `${sub.lessonTitle} · Đáp án HS: "${sub.userAnswer.slice(0, 80)}"`,
      competencyId: sub.competencyId,
      pointsDelta: sub.totalPoints,
      timestamp: new Date().toISOString(),
    });

    saveLocalStore(store, storage);
    const leaderboard = buildLeaderboard(sub.classId, store.submissions, 'vi');
    return {
      ok: true,
      status: 200,
      data: { submission: sub, submissions: store.submissions, leaderboard },
    };
  }

  // POST /api/submissions/delete-bulk (Teacher bulk delete to unlock tablets for re-attempt)
  if (pathname === '/api/submissions/delete-bulk' && method === 'POST') {
    const delBody = body as {
      ids?: string[];
      classId?: string;
      lessonId?: string;
      groupId?: string;
    };
    const idSet = new Set(
      Array.isArray(delBody.ids) ? delBody.ids.map((id) => String(id).trim()).filter(Boolean) : [],
    );
    const classId = delBody.classId?.trim() || '';
    const lessonId = delBody.lessonId?.trim() || '';
    const groupId = delBody.groupId?.trim() || '';

    if (idSet.size === 0 && !classId && !lessonId && !groupId) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng chọn ít nhất một bài làm, nhóm/máy, bài học hoặc lớp cần xóa.' },
      };
    }

    const store = loadLocalStore(storage);
    const targetDeleteSlot = groupId ? getTabletSlotKey(undefined, groupId) : '';
    const toDelete = store.submissions.filter((s) => {
      if (idSet.size > 0) return idSet.has(s.id);
      if (classId && !isSameClassId(s.classId, classId)) return false;
      if (lessonId && s.lessonId !== lessonId) return false;
      if (
        groupId &&
        s.groupId !== groupId &&
        getTabletSlotKey(s.tabletNumber, s.groupId) !== targetDeleteSlot
      ) {
        return false;
      }
      return true;
    });

    if (toDelete.length === 0) {
      return {
        ok: true,
        status: 200,
        data: { ok: true, deletedIds: [], deletedCount: 0, submissions: store.submissions },
      };
    }

    const deleteIdSet = new Set(toDelete.map((s) => s.id));
    const logIdSet = new Set(toDelete.map((s) => `log-sub-${s.id}`));
    store.submissions = store.submissions.filter((s) => !deleteIdSet.has(s.id));
    store.activityLogs = store.activityLogs.filter((l) => !logIdSet.has(l.id));

    const first = toDelete[0];
    store.activityLogs.unshift({
      id: `log-del-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      classId: classId || first.classId,
      groupId: groupId || (toDelete.every((s) => s.groupId === first.groupId) ? first.groupId : 'Tất cả nhóm'),
      action: `GV xóa ${toDelete.length} kết quả · Mở khóa làm lại`,
      detail: `${lessonId ? first.lessonTitle || lessonId : 'Nhiều bài học'} (${toDelete.length} câu đã xóa)`,
      timestamp: new Date().toISOString(),
    });

    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        deletedIds: Array.from(deleteIdSet),
        deletedCount: deleteIdSet.size,
        submissions: store.submissions,
      },
    };
  }

  // DELETE /api/submissions/:id (Teacher delete single answer to unlock tablet re-attempt)
  const deleteSubMatch = pathname.match(/^\/api\/submissions\/([^/]+)$/);
  if (deleteSubMatch && method === 'DELETE') {
    const subId = decodeURIComponent(deleteSubMatch[1]);
    const store = loadLocalStore(storage);
    const target = store.submissions.find((s) => s.id === subId);
    if (!target) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy bài làm cần xóa.' } };
    }
    store.submissions = store.submissions.filter((s) => s.id !== subId);
    store.activityLogs = store.activityLogs.filter((l) => l.id !== `log-sub-${subId}`);
    store.activityLogs.unshift({
      id: `log-del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      classId: target.classId,
      groupId: target.groupId,
      action: 'GV xóa kết quả · Mở khóa làm lại',
      detail: `${target.lessonTitle || target.lessonId} · ${target.groupId}`,
      competencyId: target.competencyId,
      pointsDelta: -target.totalPoints,
      timestamp: new Date().toISOString(),
    });
    saveLocalStore(store, storage);
    const leaderboard = buildLeaderboard(target.classId, store.submissions, 'vi');
    return {
      ok: true,
      status: 200,
      data: {
        ok: true,
        deletedIds: [subId],
        deletedCount: 1,
        submissions: store.submissions,
        leaderboard,
      },
    };
  }

  // POST /api/quiz/submit
  if (pathname === '/api/quiz/submit' && method === 'POST') {
    const item = body as {
      classId: string;
      tabletNumber: number;
      groupName: string;
      lessonId: string;
      questionId: string;
      userAnswer: string;
      elapsedMs: number;
      lang?: Language;
      liveSessionId?: string;
      liveSessionDocId?: string;
      liveWorkspaceId?: string;
    };
    const store = loadLocalStore(storage);
    const lang: Language = item.lang === 'en' ? 'en' : 'vi';
    let graded = gradeOneLocally(store, item, lang, false);
    if (graded.status === 'not_found' && item.classId) {
      try {
        const normClassId = normalizeClassCode(item.classId);
        const fetched = await fetchLiveQuizSessionWithLessonViaRest(firebaseConfig, normClassId);
        if (fetched.embeddedLesson && fetched.embeddedLesson.id === item.lessonId) {
          const assigned = Array.from(
            new Set([...(fetched.embeddedLesson.assignedClassIds ?? []), normClassId]),
          );
          if (!store.lessons.some((l) => l.id === fetched.embeddedLesson!.id)) {
            store.lessons.push({ ...fetched.embeddedLesson, assignedClassIds: assigned });
          }
          graded = gradeOneLocally(store, item, lang, false);
        }
      } catch {
        // Non-fatal
      }
    }
    if (graded.status === 'forbidden') {
      return {
        ok: false,
        status: 403,
        data: { error: 'Bài tập này thuộc lớp học khác, không được giao cho lớp của em.' },
      };
    }
    if (graded.status === 'not_found') {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy câu hỏi tương ứng.' } };
    }
    const { submission, officialSubmission, alreadySubmitted } = graded;
    if (!alreadySubmitted) {
      saveLocalStore(store, storage);
      const isLiveMode = Boolean(item.liveSessionId?.trim());

      // Run LIVE-{CLASS} write IN PARALLEL with official (`default` + `WS`) writes so slow school Wi-Fi
      // or official fallback retries NEVER delay or drop a student's live answer on the Teacher Projector!
      const liveDocTarget =
        item.liveSessionDocId?.trim() ||
        (isLiveMode || store.liveSessions?.[normalizeClassCode(item.classId)]?.active
          ? getLiveSessionDocId(item.classId)
          : '');

      const writeLiveTask = async () => {
        if (!liveDocTarget || !isLiveMode) return;
        let ok = await writePublicSubmissionViaRest(firebaseConfig, liveDocTarget, submission);
        if (!ok && typeof window !== 'undefined') {
          try {
            const { writePublicSubmissionViaSdk } = await import('./firestoreSync');
            ok = await writePublicSubmissionViaSdk(liveDocTarget, submission);
          } catch {
            ok = false;
          }
        }
        // One fast retry after 500ms if transient school Wi-Fi dropped the first packet
        if (!ok) {
          await new Promise((r) => setTimeout(r, 500));
          const retryRestOk = await writePublicSubmissionViaRest(
            firebaseConfig,
            liveDocTarget,
            submission,
          );
          if (!retryRestOk && typeof window !== 'undefined') {
            try {
              const { writePublicSubmissionViaSdk } = await import('./firestoreSync');
              await writePublicSubmissionViaSdk(liveDocTarget, submission);
            } catch {
              // Non-fatal
            }
          }
        }
      };

      const writeOfficialTask = async () => {
        const officialTarget = isLiveMode ? officialSubmission : submission;
        if (!officialTarget) return;
        const primaryWs = item.liveWorkspaceId?.trim() || activePublicWorkspaceId;
        const targetWorkspaces = Array.from(
          new Set([DEFAULT_PUBLIC_WORKSPACE_ID, primaryWs].filter(Boolean)),
        );
        const restResults = await Promise.all(
          targetWorkspaces.map((ws) =>
            writePublicSubmissionViaRest(firebaseConfig, ws, officialTarget),
          ),
        );
        let written = restResults.some(Boolean);
        if (!written) {
          written = await writePublicSubmissionViaRest(
            firebaseConfig,
            LEGACY_FALLBACK_WORKSPACE_ID,
            officialTarget,
          );
        }
        if (!written && typeof window !== 'undefined') {
          try {
            const { writePublicSubmissionViaSdk } = await import('./firestoreSync');
            const sdkResults = await Promise.all(
              targetWorkspaces.map((ws) => writePublicSubmissionViaSdk(ws, officialTarget)),
            );
            if (!sdkResults.some(Boolean)) {
              await writePublicSubmissionViaSdk(LEGACY_FALLBACK_WORKSPACE_ID, officialTarget);
            }
          } catch {
            // Non-fatal
          }
        }
      };

      await Promise.all([writeLiveTask(), writeOfficialTask()]);
    }
    const leaderboard = buildLeaderboard(item.classId, store.submissions, lang);
    const isLiveResponse = Boolean(item.liveSessionId?.trim());
    return {
      ok: true,
      status: 200,
      data: {
        submission,
        officialSubmission: officialSubmission ?? null,
        alreadySubmitted: Boolean(alreadySubmitted),
        evaluation: isLiveResponse ? undefined : graded.evaluation,
        correctAnswer: isLiveResponse ? undefined : graded.correctAnswer,
        leaderboard,
      },
    };
  }

  // POST /api/quiz/sync
  if (pathname === '/api/quiz/sync' && method === 'POST') {
    const { items, lang } = body as { items?: OfflineQueueItem[]; lang?: Language };
    const store = loadLocalStore(storage);
    const resolvedLang: Language = lang === 'en' ? 'en' : 'vi';
    const synced: AnswerSubmission[] = [];
    for (const item of items ?? []) {
      const graded = gradeOneLocally(store, item, resolvedLang, true);
      if (graded.status === 'ok') {
        synced.push(graded.submission);
        if (!graded.alreadySubmitted) {
          let written = await writePublicSubmissionViaRest(
            firebaseConfig,
            activePublicWorkspaceId,
            graded.submission,
          );
          if (!written && activePublicWorkspaceId !== DEFAULT_PUBLIC_WORKSPACE_ID) {
            written = await writePublicSubmissionViaRest(
              firebaseConfig,
              DEFAULT_PUBLIC_WORKSPACE_ID,
              graded.submission,
            );
          }
          if (!written) {
            written = await writePublicSubmissionViaRest(
              firebaseConfig,
              LEGACY_FALLBACK_WORKSPACE_ID,
              graded.submission,
            );
          }
          if (!written && typeof window !== 'undefined') {
            try {
              const { writePublicSubmissionViaSdk } = await import('./firestoreSync');
              const sdkOk = await writePublicSubmissionViaSdk(activePublicWorkspaceId, graded.submission);
              if (!sdkOk && activePublicWorkspaceId !== DEFAULT_PUBLIC_WORKSPACE_ID) {
                await writePublicSubmissionViaSdk(DEFAULT_PUBLIC_WORKSPACE_ID, graded.submission);
              }
              if (!sdkOk) {
                await writePublicSubmissionViaSdk(LEGACY_FALLBACK_WORKSPACE_ID, graded.submission);
              }
            } catch {
              // Non-fatal
            }
          }
        }
      }
    }
    saveLocalStore(store, storage);
    const classId = items?.[0]?.classId || store.classes[0]?.id || '';
    const leaderboard = buildLeaderboard(classId, store.submissions, resolvedLang);
    return { ok: true, status: 200, data: { synced, leaderboard } };
  }

  // POST /api/notifications/read
  if (pathname === '/api/notifications/read' && method === 'POST') {
    const { notificationId, groupId } = body as {
      notificationId?: string;
      groupId?: string;
    };
    const store = loadLocalStore(storage);
    const target = store.notifications.find((n) => n.id === notificationId);
    if (target && groupId && !target.readByGroupIds.includes(groupId)) {
      target.readByGroupIds.push(groupId);
      saveLocalStore(store, storage);
    }
    return { ok: true, status: 200, data: { ok: true } };
  }

  // GET /api/export
  if (pathname === '/api/export' && method === 'GET') {
    const store = loadLocalStore(storage);
    const classId = parsedUrl.searchParams.get('classId') || store.classes[0]?.id || '';
    const lang: Language = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'vi';
    const leaderboard = buildLeaderboard(classId, store.submissions, lang);
    return {
      ok: true,
      status: 200,
      data: {
        exportedAt: new Date().toISOString(),
        ClassID: classId,
        rankings: leaderboard.map((row) => ({
          ClassID: row.ClassID,
          GroupID: row.GroupID,
          Score: row.Score,
          Rank: row.Rank,
          SkillLevel: row.SkillLevel,
          AccuracyPercent: row.accuracyPercent,
          AvgTimeSeconds: Number((row.avgElapsedMs / 1000).toFixed(1)),
        })),
      },
    };
  }

  // POST /api/learners/profile (Verified Google Gmail REQUIRED)
  if (pathname === '/api/learners/profile' && method === 'POST') {
    const pBody = body as {
      idToken?: string;
      photoUrl?: string;
      fullName?: string;
      className?: string;
      schoolName?: string;
      gradeBand?: LearnerGradeBand;
    };
    const fullName = String(pBody.fullName ?? '').trim();
    const className = String(pBody.className ?? '').trim();
    const schoolName = String(pBody.schoolName ?? '').trim();
    if (!fullName || !className || !schoolName) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng nhập đầy đủ Họ tên, Lớp học và Trường học để lưu hồ sơ.' },
      };
    }

    if (!pBody.idToken) {
      return {
        ok: false,
        status: 401,
        data: {
          error:
            'Bắt buộc đăng nhập bằng Gmail cá nhân (Google) để tham gia Tự đánh giá 24 Năng lực (chống xem trước đề).',
        },
      };
    }

    const verified = await verifyGoogleIdTokenStatic(String(pBody.idToken));
    if (!verified || !verified.emailVerified) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Không thể xác thực tài khoản Gmail (Google) của học sinh.' },
      };
    }

    const store = loadLocalStore(storage);
    const profile = upsertLearnerProfileInStore(store, {
      uid: verified.uid,
      authType: 'google',
      email: verified.email,
      photoUrl: pBody.photoUrl,
      fullName,
      className,
      schoolName,
      gradeBand: pBody.gradeBand,
    });
    saveLocalStore(store, storage);
    const { assessmentAttempts, teacherAwards } = ensureLearnerCollections(store);
    return {
      ok: true,
      status: 200,
      data: {
        profile,
        attempts: assessmentAttempts.filter((a) => a.learnerUid === profile.uid).slice(0, 30),
        awards: teacherAwards.filter((a) => a.learnerUid === profile.uid),
      },
    };
  }

  // GET /api/learners/me (Verified Google Gmail REQUIRED)
  if (pathname === '/api/learners/me' && method === 'GET') {
    if (!options.learnerToken) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Bắt buộc đăng nhập bằng Gmail cá nhân (Google) để xem tiến độ cá nhân.' },
      };
    }

    const verified = await verifyGoogleIdTokenStatic(options.learnerToken);
    if (!verified?.uid || !verified.emailVerified) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên đăng nhập Google không hợp lệ. Vui lòng đăng nhập lại.' },
      };
    }

    const store = loadLocalStore(storage);
    const { learnerProfiles, assessmentAttempts, teacherAwards } =
      ensureLearnerCollections(store);
    let profile = learnerProfiles.find((p) => p.uid === verified.uid) ?? null;
    let matchedOldUid: string | null = null;
    if (!profile && verified.email) {
      const targetEmail = verified.email.trim().toLowerCase();
      const byEmail = learnerProfiles
        .filter((p) => (p.email || '').trim().toLowerCase() === targetEmail)
        .sort((a, b) => (b.totalXp || 0) - (a.totalXp || 0))[0];
      if (byEmail) {
        matchedOldUid = byEmail.uid;
        profile = {
          ...byEmail,
          uid: verified.uid,
          email: verified.email,
        };
        const idx = learnerProfiles.findIndex((p) => p.uid === byEmail.uid);
        if (idx >= 0) {
          learnerProfiles[idx] = profile;
        }
        for (const att of assessmentAttempts) {
          if (att.learnerUid === matchedOldUid) att.learnerUid = verified.uid;
        }
        for (const aw of teacherAwards) {
          if (aw.learnerUid === matchedOldUid) aw.learnerUid = verified.uid;
        }
        saveLocalStore(store, storage);
      }
    }
    return {
      ok: true,
      status: 200,
      data: {
        profile,
        attempts: profile
          ? assessmentAttempts.filter((a) => a.learnerUid === profile!.uid).slice(0, 30)
          : [],
        awards: profile ? teacherAwards.filter((a) => a.learnerUid === profile!.uid) : [],
      },
    };
  }

  // POST /api/learners/hydrate (Sync Cloud Firestore learner bundle into local store without data loss; Verified Google Gmail REQUIRED)
  if (pathname === '/api/learners/hydrate' && method === 'POST') {
    const hBody = body as {
      idToken?: string;
      profile?: LearnerProfile;
      attempts?: AssessmentSessionAttempt[];
      awards?: TeacherAward[];
    };
    if (!hBody.profile) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Thiếu dữ liệu đồng bộ hồ sơ học sinh.' },
      };
    }
    if (!hBody.idToken) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Bắt buộc đăng nhập Gmail cá nhân (Google) để đồng bộ hồ sơ.' },
      };
    }

    const verified = await verifyGoogleIdTokenStatic(String(hBody.idToken));
    if (!verified?.uid || !verified.emailVerified || hBody.profile.uid !== verified.uid) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Không thể xác thực tài khoản Google để đồng bộ hồ sơ.' },
      };
    }

    const store = loadLocalStore(storage);
    const merged = hydrateLearnerProfileInStore(
      store,
      {
        ...hBody.profile,
        uid: verified.uid,
        authType: 'google',
        email: verified.email || hBody.profile.email,
      },
      Array.isArray(hBody.attempts) ? hBody.attempts : [],
      Array.isArray(hBody.awards) ? hBody.awards : [],
    );
    saveLocalStore(store, storage);
    const { assessmentAttempts, teacherAwards } = ensureLearnerCollections(store);
    return {
      ok: true,
      status: 200,
      data: {
        profile: merged,
        attempts: assessmentAttempts.filter((a) => a.learnerUid === merged.uid).slice(0, 30),
        awards: teacherAwards.filter((a) => a.learnerUid === merged.uid),
      },
    };
  }

  // POST /api/learners/assessment-submit (Verified Google Gmail REQUIRED, retry-capped)
  if (pathname === '/api/learners/assessment-submit' && method === 'POST') {
    const aBody = body as {
      idToken?: string;
      learnerName?: string;
      className?: string;
      schoolName?: string;
      gradeBand?: LearnerGradeBand;
      baseProfile?: LearnerProfile;
      mode?: AssessmentSessionMode;
      targetLevel?: AssessmentLevel;
      targetCompetencyId?: string;
      outcomes?: AssessmentExerciseOutcome[];
      maxCombo?: number;
    };

    if (!aBody.idToken) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Bắt buộc đăng nhập Gmail cá nhân (Google) để lưu kết quả tự đánh giá.' },
      };
    }

    const verified = await verifyGoogleIdTokenStatic(String(aBody.idToken));
    if (!verified?.uid || !verified.emailVerified) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Không thể xác thực tài khoản Google. Vui lòng đăng nhập lại.' },
      };
    }

    const store = loadLocalStore(storage);
    const { profile, attempt, dailyBonusXp, dailyCapApplied } = recordAssessmentAttemptInStore(store, {
      learnerUid: verified.uid,
      learnerName: aBody.learnerName,
      className: aBody.className,
      schoolName: aBody.schoolName,
      authType: 'google',
      email: verified.email,
      gradeBand: aBody.gradeBand,
      baseProfile:
        aBody.baseProfile && aBody.baseProfile.uid === verified.uid
          ? aBody.baseProfile
          : undefined,
      mode: aBody.mode || 'variety_sprint',
      targetLevel: aBody.targetLevel,
      targetCompetencyId: aBody.targetCompetencyId,
      outcomes: Array.isArray(aBody.outcomes) ? aBody.outcomes : [],
      maxCombo: Number(aBody.maxCombo || 0),
    });
    saveLocalStore(store, storage);
    const { teacherAwards } = ensureLearnerCollections(store);
    return {
      ok: true,
      status: 200,
      data: {
        profile,
        attempt,
        dailyBonusXp,
        dailyCapApplied,
        awards: teacherAwards.filter((a) => a.learnerUid === profile.uid),
      },
    };
  }

  // GET /api/learners/honor
  if (pathname === '/api/learners/honor' && method === 'GET') {
    const store = loadLocalStore(storage);
    const schoolName = parsedUrl.searchParams.get('schoolName') || undefined;
    const className = parsedUrl.searchParams.get('className') || undefined;
    return {
      ok: true,
      status: 200,
      data: { entries: getPublicHonorFromStore(store, { schoolName, className }) },
    };
  }

  // GET /api/teacher/learners
  if (pathname === '/api/teacher/learners' && method === 'GET') {
    const store = loadLocalStore(storage);
    if (!getLocalAuth(store)) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên Giáo viên / Admin đã hết hạn hoặc chưa xác thực.' },
      };
    }
    const { learnerProfiles, assessmentAttempts, teacherAwards } =
      ensureLearnerCollections(store);
    return {
      ok: true,
      status: 200,
      data: {
        learners: learnerProfiles,
        attempts: assessmentAttempts.slice(0, 200),
        awards: teacherAwards,
      },
    };
  }

  // POST /api/teacher/learners/merge-classes
  if (pathname === '/api/teacher/learners/merge-classes' && method === 'POST') {
    const store = loadLocalStore(storage);
    if (!getLocalAuth(store)) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên Giáo viên / Admin đã hết hạn hoặc chưa xác thực.' },
      };
    }
    const mBody = body as {
      sourceClassNames?: string[];
      targetClassName?: string;
      learnerSnapshots?: LearnerProfile[];
    };
    const sources = Array.isArray(mBody.sourceClassNames) ? mBody.sourceClassNames : [];
    const target = String(mBody.targetClassName || '').trim();
    if (sources.length === 0 || !target) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng chọn ít nhất 1 lớp cần gộp và nhập Tên lớp chuẩn.' },
      };
    }
    const result = mergeLearnerClassesInStore(store, {
      sourceClassNames: sources,
      targetClassName: target,
      learnerSnapshots: Array.isArray(mBody.learnerSnapshots) ? mBody.learnerSnapshots : undefined,
    });
    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: result,
    };
  }

  // GET /api/learners/directory — Public Admin-managed School & Class options
  if (pathname === '/api/learners/directory' && method === 'GET') {
    const store = loadLocalStore(storage);
    return {
      ok: true,
      status: 200,
      data: { directory: getLearnerDirectoryFromStore(store) },
    };
  }

  // PUT /api/teacher/learners/directory — Admin saves official Schools & Classes directory
  if (pathname === '/api/teacher/learners/directory' && method === 'PUT') {
    const store = loadLocalStore(storage);
    if (!getLocalAuth(store)) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên Giáo viên / Admin đã hết hạn hoặc chưa xác thực.' },
      };
    }
    const dBody = body as { schools?: LearnerDirectorySchool[] };
    const directory = saveLearnerDirectoryInStore(
      store,
      Array.isArray(dBody.schools) ? dBody.schools : [],
    );
    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: { directory },
    };
  }

  // POST /api/teacher/learners/assign-placement — Admin safely reassigns learners to official school/class
  if (pathname === '/api/teacher/learners/assign-placement' && method === 'POST') {
    const store = loadLocalStore(storage);
    if (!getLocalAuth(store)) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên Giáo viên / Admin đã hết hạn hoặc chưa xác thực.' },
      };
    }
    const pBody = body as {
      learnerUids?: string[];
      targetSchoolName?: string;
      targetClassName?: string;
      learnerSnapshots?: LearnerProfile[];
    };
    const learnerUids = Array.isArray(pBody.learnerUids) ? pBody.learnerUids : [];
    const targetSchoolName = pBody.targetSchoolName ? String(pBody.targetSchoolName).trim() : undefined;
    const targetClassName = pBody.targetClassName ? String(pBody.targetClassName).trim() : undefined;
    if (learnerUids.length === 0 || (!targetSchoolName && !targetClassName)) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng chọn ít nhất 1 học sinh và chọn Trường hoặc Lớp đích.' },
      };
    }
    const result = assignLearnersSchoolClassInStore(store, {
      learnerUids,
      targetSchoolName,
      targetClassName,
      learnerSnapshots: Array.isArray(pBody.learnerSnapshots) ? pBody.learnerSnapshots : undefined,
    });
    saveLocalStore(store, storage);
    return {
      ok: true,
      status: 200,
      data: result,
    };
  }

  // POST /api/teacher/awards
  if (pathname === '/api/teacher/awards' && method === 'POST') {
    const store = loadLocalStore(storage);
    const authSess = getLocalAuth(store);
    if (!authSess) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên Giáo viên / Admin đã hết hạn hoặc chưa xác thực.' },
      };
    }
    const awBody = body as {
      learnerUid?: string;
      learnerSnapshot?: LearnerProfile;
      badgeId?: string;
      badgeTitle?: string;
      message?: string;
      bonusXp?: number;
      awardedByName?: string;
    };
    if (!awBody.learnerUid || !awBody.badgeTitle?.trim()) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Vui lòng chọn học sinh và danh hiệu khen thưởng.' },
      };
    }
    const result = createTeacherAwardInStore(store, {
      learnerUid: awBody.learnerUid,
      learnerSnapshot: awBody.learnerSnapshot,
      badgeId: awBody.badgeId || 'custom',
      badgeTitle: awBody.badgeTitle.trim(),
      message: awBody.message || '',
      bonusXp: Number(awBody.bonusXp ?? 100),
      awardedByName:
        awBody.awardedByName?.trim() ||
        (authSess.email ? `GV (${authSess.email})` : 'Giáo viên'),
      awardedByEmail: authSess.email,
    });
    if (!result) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy hồ sơ học sinh.' } };
    }
    saveLocalStore(store, storage);
    return { ok: true, status: 201, data: result };
  }

  // DELETE /api/teacher/awards/:id
  if (pathname.startsWith('/api/teacher/awards/') && method === 'DELETE') {
    const store = loadLocalStore(storage);
    if (!getLocalAuth(store)) {
      return {
        ok: false,
        status: 401,
        data: { error: 'Phiên Giáo viên / Admin đã hết hạn hoặc chưa xác thực.' },
      };
    }
    const awardId = decodeURIComponent(pathname.slice('/api/teacher/awards/'.length));
    const ok = deleteTeacherAwardInStore(store, awardId);
    if (!ok) {
      return { ok: false, status: 404, data: { error: 'Không tìm thấy khen thưởng.' } };
    }
    saveLocalStore(store, storage);
    return { ok: true, status: 200, data: { ok: true } };
  }

  return { ok: false, status: 404, data: { error: 'Not found' } };
}
