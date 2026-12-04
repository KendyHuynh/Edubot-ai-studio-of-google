import { Language, Lesson, Question } from './types';
import { StoreData } from './seedData';
import {
  buildGradingFeedback,
  calculatePoints,
  clampElapsedMs,
  evaluateAnswerMatch,
  formatGroupId,
} from './scoring';
import {
  buildTenGroupSubmissionId,
  getTabletResetVersion,
  getTenGroupArenaDocId,
  mergeTenGroupArenaSubmissions,
  TenGroupArenaPhase,
  TenGroupArenaRoundSubmission,
  TenGroupArenaState,
  TenGroupArenaStoreRecord,
} from './tenGroupArena';
import { normalizeClassCode } from '../utils/firestoreHelpers';
import { recoverMissingCorrectAnswers } from '../utils/answerRecovery';

export interface TenGroupArenaControlPayload {
  action: 'open' | 'update' | 'reset_tablet' | 'reset_arena' | 'close';
  classId: string;
  lessonId?: string;
  lessonTitle?: string;
  totalQuestions?: number;
  hostName?: string;
  workspaceId?: string;
  phase?: TenGroupArenaPhase;
  currentQuestionIndex?: number;
  stageSize?: 1 | 3 | 5;
  questionDurationSec?: number;
  questionStartedAt?: string;
  tabletNumber?: number;
  arenaId?: string;
}

export interface TenGroupArenaSubmitPayload {
  arenaId?: string;
  classId: string;
  tabletNumber: number;
  tabletResetVersion?: number;
  groupName: string;
  lessonId: string;
  questionId: string;
  userAnswer: string;
  elapsedMs: number;
  lang?: Language;
  submittedAt?: string;
}

export interface TenGroupArenaRevealedAnswer {
  questionId: string;
  correctAnswer: string;
  explanation: string;
}

export function ensureTenGroupArenasStore(
  store: StoreData,
): Record<string, TenGroupArenaStoreRecord> {
  if (!store.tenGroupArenas || typeof store.tenGroupArenas !== 'object') {
    store.tenGroupArenas = {};
  }
  return store.tenGroupArenas;
}

function findLessonReadOnly(
  store: StoreData,
  lessonId: string,
  classKey?: string,
): Lesson | null {
  const raw =
    (store.lessons ?? []).find((l) => l.id === lessonId) ??
    (classKey ? store.tenGroupArenas?.[classKey]?.embeddedLesson : undefined);
  if (!raw || raw.id !== lessonId) return null;
  const recovered = recoverMissingCorrectAnswers([raw]);
  return recovered[0] ?? raw;
}

/**
 * Applies teacher control commands strictly inside `store.tenGroupArenas[classKey]`.
 * NEVER mutates `store.submissions`, `store.activityLogs`, `store.classes`, `store.lessons`,
 * or `store.liveSessions`.
 */
export function applyTenGroupArenaControl(
  store: StoreData,
  payload: TenGroupArenaControlPayload,
): { ok: true; record: TenGroupArenaStoreRecord } | { ok: false; status: number; error: string } {
  const classKey = normalizeClassCode(String(payload?.classId ?? ''));
  if (!classKey) {
    return { ok: false, status: 400, error: 'Thiếu mã lớp học (classId).' };
  }

  const arenas = ensureTenGroupArenasStore(store);
  const existing = arenas[classKey];
  const nowIso = new Date().toISOString();
  const action = payload.action;

  if (action === 'close') {
    if (existing?.state) {
      existing.state = {
        ...existing.state,
        active: false,
        updatedAt: nowIso,
      };
      return { ok: true, record: existing };
    }
    const closedState: TenGroupArenaState = {
      arenaId: payload.arenaId || `arena10-${Date.now()}`,
      classId: classKey,
      lessonId: String(payload.lessonId ?? ''),
      lessonTitle: String(payload.lessonTitle ?? 'Đấu Trường 10 Nhóm'),
      hostName: String(payload.hostName ?? 'Giáo viên'),
      workspaceId: String(payload.workspaceId || getTenGroupArenaDocId(classKey)),
      phase: 'lobby',
      currentQuestionIndex: 0,
      totalQuestions: Math.max(1, Number(payload.totalQuestions) || 1),
      stageSize: 1,
      questionDurationSec: 25,
      questionStartedAt: nowIso,
      resetVersionByTablet: {},
      active: false,
      updatedAt: nowIso,
    };
    const rec: TenGroupArenaStoreRecord = { state: closedState, submissions: [] };
    arenas[classKey] = rec;
    return { ok: true, record: rec };
  }

  if (action === 'reset_tablet') {
    if (!existing?.state) {
      return { ok: false, status: 404, error: 'Chưa có phiên Đấu trường 10 Nhóm đang mở cho lớp này.' };
    }
    const tablet = Math.max(1, Math.min(10, Math.round(Number(payload.tabletNumber) || 0)));
    if (tablet < 1 || tablet > 10) {
      return { ok: false, status: 400, error: 'Số máy không hợp lệ (01–10).' };
    }
    const nextResetMap: Record<string, number> = {
      ...(existing.state.resetVersionByTablet ?? {}),
    };
    const prevVer = getTabletResetVersion(existing.state, tablet);
    nextResetMap[String(tablet)] = prevVer + 1;
    existing.state = {
      ...existing.state,
      resetVersionByTablet: nextResetMap,
      updatedAt: nowIso,
    };
    return { ok: true, record: existing };
  }

  if (action === 'reset_arena') {
    const lessonId = String(payload.lessonId || existing?.state?.lessonId || '');
    const lesson = lessonId ? findLessonReadOnly(store, lessonId) : null;
    const totalQuestions =
      lesson?.questions.length ??
      Math.max(1, Number(payload.totalQuestions ?? existing?.state?.totalQuestions ?? 1));
    const stageRaw = Number(payload.stageSize ?? existing?.state?.stageSize ?? 1);
    const stageSize: 1 | 3 | 5 = stageRaw === 3 ? 3 : stageRaw === 5 ? 5 : 1;
    const durationSec = Math.max(
      10,
      Math.min(180, Math.round(Number(payload.questionDurationSec ?? existing?.state?.questionDurationSec ?? 25))),
    );
    const freshState: TenGroupArenaState = {
      arenaId: `arena10-${Date.now()}`,
      classId: classKey,
      lessonId,
      lessonTitle: String(
        payload.lessonTitle || lesson?.title || existing?.state?.lessonTitle || 'Đấu Trường 10 Nhóm',
      ),
      hostName: String(payload.hostName || existing?.state?.hostName || 'Giáo viên'),
      workspaceId: String(
        payload.workspaceId || existing?.state?.workspaceId || getTenGroupArenaDocId(classKey),
      ),
      phase: 'lobby',
      currentQuestionIndex: 0,
      totalQuestions,
      stageSize,
      questionDurationSec: durationSec,
      questionStartedAt: nowIso,
      resetVersionByTablet: {},
      active: true,
      updatedAt: nowIso,
    };
    // Start a fresh isolated arena turn while leaving store.submissions & store.activityLogs 100% untouched
    const rec: TenGroupArenaStoreRecord = {
      state: freshState,
      submissions: [],
    };
    arenas[classKey] = rec;
    return { ok: true, record: rec };
  }

  // 'open' or 'update'
  const lessonId = String(payload.lessonId || existing?.state?.lessonId || '');
  const lesson = lessonId ? findLessonReadOnly(store, lessonId) : null;
  if (action === 'open' && !lessonId) {
    return { ok: false, status: 400, error: 'Cần chọn một bài học có sẵn của lớp để mở Đấu trường.' };
  }

  const totalQuestions = Math.max(
    1,
    lesson?.questions.length ??
      Number(payload.totalQuestions ?? existing?.state?.totalQuestions ?? 1),
  );
  const rawStage = Number(payload.stageSize ?? existing?.state?.stageSize ?? 1);
  const stageSize: 1 | 3 | 5 = rawStage === 3 ? 3 : rawStage === 5 ? 5 : 1;
  const durationSec = Math.max(
    10,
    Math.min(
      180,
      Math.round(Number(payload.questionDurationSec ?? existing?.state?.questionDurationSec ?? 25)),
    ),
  );
  const nextIndex = Math.max(
    0,
    Math.min(
      totalQuestions - 1,
      Math.round(Number(payload.currentQuestionIndex ?? existing?.state?.currentQuestionIndex ?? 0)),
    ),
  );
  const nextPhase: TenGroupArenaPhase =
    payload.phase ?? (action === 'open' ? 'lobby' : existing?.state?.phase ?? 'lobby');

  const isBrandNewArena =
    action === 'open' ||
    !existing?.state ||
    (payload.arenaId && payload.arenaId !== existing.state.arenaId);

  const nextState: TenGroupArenaState = {
    arenaId:
      (payload.arenaId && String(payload.arenaId).trim()) ||
      (isBrandNewArena ? `arena10-${Date.now()}` : existing.state.arenaId),
    classId: classKey,
    lessonId,
    lessonTitle: String(
      payload.lessonTitle || lesson?.title || existing?.state?.lessonTitle || 'Đấu Trường 10 Nhóm',
    ),
    hostName: String(payload.hostName || existing?.state?.hostName || 'Giáo viên'),
    workspaceId: String(
      payload.workspaceId || existing?.state?.workspaceId || getTenGroupArenaDocId(classKey),
    ),
    phase: nextPhase,
    currentQuestionIndex: nextIndex,
    totalQuestions,
    stageSize,
    questionDurationSec: durationSec,
    questionStartedAt: payload.questionStartedAt || existing?.state?.questionStartedAt || nowIso,
    resetVersionByTablet: isBrandNewArena
      ? {}
      : { ...(existing?.state?.resetVersionByTablet ?? {}) },
    active: true,
    updatedAt: nowIso,
  };

  const rec: TenGroupArenaStoreRecord = {
    state: nextState,
    submissions: isBrandNewArena ? [] : existing.submissions ?? [],
  };
  arenas[classKey] = rec;
  return { ok: true, record: rec };
}

/**
 * Grades a student tablet answer strictly inside `store.tenGroupArenas[classKey].submissions`.
 * Reads `store.lessons` READ-ONLY and NEVER writes to `store.submissions` or `store.activityLogs`.
 */
export function gradeAndStoreTenGroupArenaAnswer(
  store: StoreData,
  payload: TenGroupArenaSubmitPayload,
  syncedFromOffline = false,
):
  | { ok: true; submission: TenGroupArenaRoundSubmission; alreadySubmitted: boolean }
  | { ok: false; status: number; error: string } {
  const classKey = normalizeClassCode(String(payload?.classId ?? ''));
  const tabletNumber = Math.max(1, Math.min(10, Math.round(Number(payload?.tabletNumber) || 0)));
  const groupName = String(payload?.groupName ?? '').trim();
  const lessonId = String(payload?.lessonId ?? '').trim();
  const questionId = String(payload?.questionId ?? '').trim();
  const userAnswer = String(payload?.userAnswer ?? '').trim();
  const lang: Language = payload?.lang === 'en' ? 'en' : 'vi';

  if (!classKey || tabletNumber < 1 || tabletNumber > 10 || !groupName || !lessonId || !questionId || !userAnswer) {
    return {
      ok: false,
      status: 400,
      error:
        lang === 'en'
          ? 'Missing group identity, lesson, question, or answer.'
          : 'Thiếu thông tin lớp, số máy (01–10), tên nhóm hoặc đáp án.',
    };
  }

  const lesson = findLessonReadOnly(store, lessonId, classKey);
  if (!lesson) {
    return { ok: false, status: 404, error: 'Không tìm thấy bài học của phiên Đấu trường.' };
  }
  const question: Question | undefined = lesson.questions.find((q) => q.id === questionId);
  if (!question) {
    return { ok: false, status: 404, error: 'Không tìm thấy câu hỏi trong bài học.' };
  }

  const arenas = ensureTenGroupArenasStore(store);
  const existingRec = arenas[classKey];
  const arenaId =
    String(payload.arenaId || existingRec?.state?.arenaId || `arena10-${lessonId}`).trim();
  const tabletResetVersion =
    typeof payload.tabletResetVersion === 'number' && Number.isFinite(payload.tabletResetVersion)
      ? Math.max(0, Math.round(payload.tabletResetVersion))
      : getTabletResetVersion(existingRec?.state, tabletNumber);

  const subId = buildTenGroupSubmissionId(arenaId, tabletNumber, tabletResetVersion, questionId);

  if (existingRec?.submissions) {
    const duplicate = existingRec.submissions.find((s) => s.id === subId);
    if (duplicate) {
      return { ok: true, submission: duplicate, alreadySubmitted: true };
    }
  }

  const safeElapsedMs = clampElapsedMs(Number(payload.elapsedMs) || 15000, question.type);
  const evaluation = evaluateAnswerMatch(
    userAnswer,
    question.correctAnswer ?? '',
    question.type,
    question.options,
  );
  const breakdown = calculatePoints(
    evaluation.isCorrect,
    safeElapsedMs,
    question.type,
    evaluation.creditFactor,
  );
  const feedbackText = buildGradingFeedback(groupName, evaluation, breakdown, lang);
  const groupId = formatGroupId(tabletNumber, groupName);

  const submission: TenGroupArenaRoundSubmission = {
    id: subId,
    arenaId,
    classId: classKey,
    tabletNumber,
    tabletResetVersion,
    groupId,
    groupName,
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    questionId: question.id,
    competencyId: question.competencyId,
    competencyIds: question.competencyIds,
    userAnswer,
    isCorrect: evaluation.isCorrect,
    creditFactor: evaluation.creditFactor,
    basePoints: breakdown.basePoints,
    speedBonus: breakdown.speedBonus,
    totalPoints: breakdown.totalPoints,
    elapsedMs: safeElapsedMs,
    submittedAt: payload.submittedAt || new Date().toISOString(),
    feedbackText,
    explanation: question.explanation,
    syncedFromOffline,
  };

  if (!arenas[classKey]) {
    arenas[classKey] = {
      state: {
        arenaId,
        classId: classKey,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        hostName: 'Giáo viên',
        workspaceId: getTenGroupArenaDocId(classKey),
        phase: 'playing',
        currentQuestionIndex: Math.max(0, lesson.questions.findIndex((q) => q.id === question.id)),
        totalQuestions: lesson.questions.length,
        stageSize: 1,
        questionDurationSec: 25,
        questionStartedAt: new Date().toISOString(),
        resetVersionByTablet: tabletResetVersion > 0 ? { [String(tabletNumber)]: tabletResetVersion } : {},
        active: true,
        updatedAt: new Date().toISOString(),
      },
      submissions: [submission],
      embeddedLesson: lesson,
    };
  } else {
    arenas[classKey].submissions = mergeTenGroupArenaSubmissions(
      arenas[classKey].submissions ?? [],
      [submission],
    );
    if (!arenas[classKey].embeddedLesson) {
      arenas[classKey].embeddedLesson = lesson;
    }
  }

  return { ok: true, submission, alreadySubmitted: false };
}

function stripAnswersForStudent(lesson: Lesson | null): Lesson | null {
  if (!lesson) return null;
  return {
    ...lesson,
    questions: lesson.questions.map((q) => ({
      ...q,
      correctAnswer: undefined,
    })),
  };
}

/**
 * Reconciles local store arena state with remote Firestore state & submissions,
 * strictly withholding `revealedAnswer` until the teacher moves out of `lobby`/`playing`.
 */
export function buildTenGroupArenaPublicResponse(
  store: StoreData,
  classId: string,
  remoteArena?: TenGroupArenaState | null,
  remoteSubmissions: TenGroupArenaRoundSubmission[] = [],
  remoteEmbeddedLesson?: Lesson | null,
): {
  arena: TenGroupArenaState | null;
  submissions: TenGroupArenaRoundSubmission[];
  revealedAnswer: TenGroupArenaRevealedAnswer | null;
  lesson: Lesson | null;
} {
  const classKey = normalizeClassCode(classId);
  if (!classKey) {
    return { arena: null, submissions: [], revealedAnswer: null, lesson: null };
  }

  const arenas = ensureTenGroupArenasStore(store);
  const localRec = arenas[classKey];
  const localArena = localRec?.state ?? null;

  let arena: TenGroupArenaState | null = localArena;
  if (remoteArena) {
    const localTs = localArena ? Date.parse(localArena.updatedAt || '') || 0 : 0;
    const remoteTs = Date.parse(remoteArena.updatedAt || '') || 0;
    if (!localArena || remoteTs >= localTs) {
      arena = remoteArena;
      arenas[classKey] = {
        state: remoteArena,
        submissions: mergeTenGroupArenaSubmissions(localRec?.submissions ?? [], remoteSubmissions),
        embeddedLesson: remoteEmbeddedLesson ?? localRec?.embeddedLesson,
      };
    } else if (remoteEmbeddedLesson && arenas[classKey]) {
      arenas[classKey].embeddedLesson = remoteEmbeddedLesson;
    }
  } else if (remoteEmbeddedLesson && arenas[classKey]) {
    arenas[classKey].embeddedLesson = remoteEmbeddedLesson;
  }

  const mergedSubmissions = mergeTenGroupArenaSubmissions(
    arenas[classKey]?.submissions ?? [],
    remoteSubmissions,
  );
  if (arenas[classKey]) {
    arenas[classKey].submissions = mergedSubmissions;
  }

  const resolvedLesson = arena
    ? findLessonReadOnly(store, arena.lessonId, classKey) ?? remoteEmbeddedLesson ?? null
    : null;

  let revealedAnswer: TenGroupArenaRevealedAnswer | null = null;
  if (
    arena &&
    arena.active &&
    (arena.phase === 'round_reveal' ||
      arena.phase === 'round_leaderboard' ||
      arena.phase === 'podium')
  ) {
    const currentQ = resolvedLesson?.questions[arena.currentQuestionIndex];
    if (currentQ) {
      revealedAnswer = {
        questionId: currentQ.id,
        correctAnswer: currentQ.correctAnswer ?? '',
        explanation: currentQ.explanation ?? '',
      };
    }
  }

  return {
    arena,
    submissions: mergedSubmissions,
    revealedAnswer,
    lesson: stripAnswersForStudent(resolvedLesson),
  };
}
