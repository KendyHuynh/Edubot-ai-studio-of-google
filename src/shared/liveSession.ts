import {
  AnswerSubmission,
  Lesson,
  LiveQuizPhase,
  LiveQuizSession,
  Question,
} from './types';
import { evaluateAnswerMatch, getTabletSlotKey, normalizeAnswer } from './scoring';

const LIVE_PHASES = new Set<LiveQuizPhase>([
  'lobby',
  'question',
  'reveal',
  'leaderboard',
  'finished',
]);

/**
 * Converts a class code (e.g., "LOP-9-5" or "Lớp 9-5") into the canonical Firestore
 * `publicWorkspaces` document ID used for real-time teacher-paced live sessions (`LIVE-LOP-9-5`).
 * Guaranteed to match firestore.rules `^[A-Za-z0-9_\-]+$` (<= 64 chars).
 */
export function getLiveSessionDocId(classId: string): string {
  const cleaned = String(classId || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const safeClass = (cleaned || 'CLASS').slice(0, 58);
  return `LIVE-${safeClass}`;
}

export const LIVE_SESSION_SUB_PREFIX = 'live--';

/**
 * Creates a lexicographically DESCENDING live session ID (`0<9999999999999 - nowMs>`).
 * Because Firestore `limit(300)` queries without `orderBy` return documents sorted by `__name__ ASC`:
 * - ASCII `'0'` (48) sorts BEFORE legacy `'live-...'` (`'l'` = 108)
 * - Newer timestamps produce SMALLER reversed numbers, so today's active session ALWAYS occupies
 *   slots #1..#250 and NEVER gets truncated past #300 by older sessions or earlier lessons!
 */
export function createReverseOrderedLiveSessionId(nowMs = Date.now()): string {
  const safeNow = Math.max(0, Math.min(9_999_999_999_999, Math.round(nowMs)));
  const reversed = String(9_999_999_999_999 - safeNow).padStart(13, '0');
  return `0${reversed}`;
}

function cleanLiveToken(raw: string, maxLen: number): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'x').slice(0, maxLen);
}

/**
 * Builds a deterministic, Firestore-safe submission ID scoped strictly to one Live Presentation
 * `sessionId` so students who completed the lesson earlier in Self-Paced mode are NEVER locked out
 * during a Live Presentation, and live standings reflect ONLY the active Live Presentation!
 */
export function buildLiveSessionSubmissionId(
  sessionId: string,
  tabletNumber: number,
  questionId: string,
): string {
  const cleanSess = cleanLiveToken(sessionId, 44);
  const padTab = String(Math.max(1, Math.min(10, Math.round(Number(tabletNumber) || 1)))).padStart(
    2,
    '0',
  );
  const cleanQ = cleanLiveToken(questionId, 48);
  return `${LIVE_SESSION_SUB_PREFIX}${cleanSess}--t${padTab}--${cleanQ}`.slice(0, 128);
}

export function isLiveSessionScopedSubmission(
  sub: Pick<AnswerSubmission, 'id'> | null | undefined,
): boolean {
  return Boolean(sub?.id && String(sub.id).startsWith(LIVE_SESSION_SUB_PREFIX));
}

export function isSubmissionForLiveSession(
  sub: Pick<AnswerSubmission, 'id'> | null | undefined,
  sessionId: string | null | undefined,
): boolean {
  if (!sub?.id || !sessionId) return false;
  const prefix = `${LIVE_SESSION_SUB_PREFIX}${cleanLiveToken(sessionId, 44)}--`;
  return String(sub.id).startsWith(prefix);
}

/**
 * Filters a list of submissions down to ONLY those recorded inside the specified Live Presentation
 * sessionId — completely isolating Live Presentation from earlier Self-Paced or older live rounds.
 */
export function filterSubmissionsForLiveSession(
  submissions: AnswerSubmission[],
  sessionId: string | null | undefined,
): AnswerSubmission[] {
  if (!sessionId) return [];
  return submissions.filter((s) => isSubmissionForLiveSession(s, sessionId));
}

/**
 * Normalizes a class code for case/accent-insensitive comparison.
 */
function normClass(raw: string | undefined | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeStandingsSummary(
  raw: unknown,
): LiveQuizSession['standingsSummary'] {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned = raw
    .slice(0, 10)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      rank: Math.max(1, Math.min(10, Math.round(Number(item.rank) || idx + 1))),
      tabletNumber: Math.max(1, Math.min(10, Math.round(Number(item.tabletNumber) || 1))),
      groupId: String(item.groupId || '').slice(0, 100),
      groupName: String(item.groupName || '').slice(0, 80),
      totalScore: Math.max(0, Math.round(Number(item.totalScore) || 0)),
      correctCount: Math.max(0, Math.round(Number(item.correctCount) || 0)),
      answeredCount: Math.max(0, Math.round(Number(item.answeredCount) || 0)),
      lastQuestionPoints: Math.max(0, Math.round(Number(item.lastQuestionPoints) || 0)),
      lastQuestionCorrect:
        typeof item.lastQuestionCorrect === 'boolean' ? item.lastQuestionCorrect : null,
      rankDelta: Math.round(Number(item.rankDelta) || 0),
    }))
    .filter((row) => row.groupId.length > 0);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Encodes a LiveQuizSession into the 1-item `classes` map array stored inside
 * `/publicWorkspaces/LIVE-{classId}`, matching existing firestore.rules `isValidPublicWorkspace` 100%.
 */
export function encodeLiveSessionForPublicDoc(
  session: LiveQuizSession,
): Record<string, unknown> {
  const standingsSummary = sanitizeStandingsSummary(session.standingsSummary);
  return {
    id: String(session.sessionId || `live-${Date.now()}`).slice(0, 80),
    sessionId: String(session.sessionId || `live-${Date.now()}`).slice(0, 80),
    classId: normClass(session.classId).slice(0, 64),
    lessonId: String(session.lessonId || '').slice(0, 80),
    lessonTitle: String(session.lessonTitle || 'Bài học trực tiếp').slice(0, 240),
    hostName: String(session.hostName || 'Giáo viên').slice(0, 120),
    workspaceId: String(session.workspaceId || 'default').slice(0, 64),
    phase: LIVE_PHASES.has(session.phase) ? session.phase : 'lobby',
    currentQuestionIndex: Math.max(0, Math.round(Number(session.currentQuestionIndex) || 0)),
    totalQuestions: Math.max(1, Math.round(Number(session.totalQuestions) || 1)),
    questionDurationSec: Math.max(
      1,
      Math.min(180, Math.round(Number(session.questionDurationSec) || 30)),
    ),
    questionStartedAt: String(session.questionStartedAt || new Date().toISOString()).slice(0, 64),
    active: Boolean(session.active),
    updatedAt: String(session.updatedAt || new Date().toISOString()).slice(0, 64),
    ...(standingsSummary ? { standingsSummary } : {}),
  };
}

/**
 * Decodes a LiveQuizSession from a raw Firestore document payload (from SDK or REST).
 */
export function decodeLiveSessionFromPublicDoc(
  rawDoc: Record<string, unknown> | null | undefined,
): LiveQuizSession | null {
  if (!rawDoc) return null;
  const classesArr = Array.isArray(rawDoc.classes) ? rawDoc.classes : [];
  const entry = (classesArr[0] ?? rawDoc) as Record<string, unknown> | undefined;
  if (!entry || !entry.sessionId || !entry.classId || !entry.lessonId) {
    return null;
  }
  const rawPhase = String(entry.phase || 'lobby') as LiveQuizPhase;
  const phase: LiveQuizPhase = LIVE_PHASES.has(rawPhase) ? rawPhase : 'lobby';
  const standingsSummary = sanitizeStandingsSummary(entry.standingsSummary);
  return {
    sessionId: String(entry.sessionId),
    classId: normClass(String(entry.classId)),
    lessonId: String(entry.lessonId),
    lessonTitle: String(entry.lessonTitle || 'Bài học trực tiếp'),
    hostName: String(entry.hostName || 'Giáo viên'),
    workspaceId: String(entry.workspaceId || 'default'),
    phase,
    currentQuestionIndex: Math.max(0, Math.round(Number(entry.currentQuestionIndex) || 0)),
    totalQuestions: Math.max(1, Math.round(Number(entry.totalQuestions) || 1)),
    questionDurationSec: Math.max(
      1,
      Math.min(180, Math.round(Number(entry.questionDurationSec) || 30)),
    ),
    questionStartedAt: String(entry.questionStartedAt || new Date().toISOString()),
    active: Boolean(entry.active),
    updatedAt: String(entry.updatedAt || rawDoc.updatedAt || new Date().toISOString()),
    ...(standingsSummary ? { standingsSummary } : {}),
  };
}

export interface LiveQuestionOptionStat {
  label: string;
  optionText: string;
  count: number;
  percent: number;
  isCorrectOption: boolean;
}

export interface LiveQuestionTeamStatus {
  groupId: string;
  tabletNumber: number;
  groupName: string;
  userAnswer: string;
  isCorrect: boolean;
  totalPoints: number;
  elapsedMs: number;
  submittedAt: string;
}

export interface LiveQuestionStats {
  totalAnswered: number;
  correctCount: number;
  wrongCount: number;
  accuracyPercent: number;
  optionStats: LiveQuestionOptionStat[];
  teams: LiveQuestionTeamStatus[];
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/**
 * Deduplicates submissions for a class + lesson keeping the latest/canonical record per group + question.
 */
function dedupeClassLessonSubmissions(
  submissions: AnswerSubmission[],
  classId: string,
  lessonId: string,
): AnswerSubmission[] {
  const targetClass = normClass(classId);
  const byKey = new Map<string, AnswerSubmission>();
  for (const sub of submissions) {
    if (!sub?.groupId || !sub?.questionId) continue;
    if (normClass(sub.classId) !== targetClass) continue;
    if (sub.lessonId !== lessonId) continue;
    const slotKey = getTabletSlotKey(sub.tabletNumber, sub.groupId);
    const key = `${slotKey}::${sub.questionId}`;
    const existing = byKey.get(key);
    if (!existing || existing.id === sub.id) {
      byKey.set(key, sub);
    } else if (Date.parse(sub.submittedAt || '') < Date.parse(existing.submittedAt || '')) {
      byKey.set(key, sub);
    }
  }
  return Array.from(byKey.values());
}

/**
 * Builds live per-question answer statistics and option distribution bars for the Teacher Projector.
 */
export function buildLiveQuestionStats(
  question: Question | null | undefined,
  submissions: AnswerSubmission[],
  classId: string,
  lessonId: string,
): LiveQuestionStats {
  if (!question) {
    return {
      totalAnswered: 0,
      correctCount: 0,
      wrongCount: 0,
      accuracyPercent: 0,
      optionStats: [],
      teams: [],
    };
  }

  const deduped = dedupeClassLessonSubmissions(submissions, classId, lessonId).filter(
    (s) => s.questionId === question.id,
  );

  const teams: LiveQuestionTeamStatus[] = deduped
    .map((s) => ({
      groupId: s.groupId,
      tabletNumber: s.tabletNumber,
      groupName: s.groupName,
      userAnswer: s.userAnswer,
      isCorrect: s.isCorrect,
      totalPoints: s.totalPoints,
      elapsedMs: s.elapsedMs,
      submittedAt: s.submittedAt,
    }))
    .sort((a, b) => a.elapsedMs - b.elapsedMs);

  const totalAnswered = teams.length;
  const correctCount = teams.filter((t) => t.isCorrect).length;
  const wrongCount = totalAnswered - correctCount;
  const accuracyPercent =
    totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

  let optionStats: LiveQuestionOptionStat[] = [];
  if (question.type === 'multiple_choice' || question.type === 'true_false') {
    const opts =
      question.type === 'true_false'
        ? question.options && question.options.length >= 2
          ? question.options
          : ['Đúng', 'Sai']
        : question.options ?? [];

    optionStats = opts.map((opt, idx) => {
      const normOpt = normalizeAnswer(opt);
      const count = teams.filter((t) => {
        const normAns = normalizeAnswer(t.userAnswer);
        if (normAns === normOpt) return true;
        if (normAns === OPTION_LETTERS[idx]?.toLowerCase()) return true;
        return false;
      }).length;

      const isCorrectOption = Boolean(
        question.correctAnswer &&
          evaluateAnswerMatch(opt, question.correctAnswer, question.type, opts).isCorrect,
      );

      return {
        label: question.type === 'true_false' ? (idx === 0 ? 'Đ' : 'S') : OPTION_LETTERS[idx] ?? String(idx + 1),
        optionText: opt,
        count,
        percent: totalAnswered > 0 ? Math.round((count / totalAnswered) * 100) : 0,
        isCorrectOption,
      };
    });
  }

  return {
    totalAnswered,
    correctCount,
    wrongCount,
    accuracyPercent,
    optionStats,
    teams,
  };
}

export interface LiveStandingEntry {
  rank: number;
  prevRank: number | null;
  rankDelta: number; // >0 climbed up, <0 dropped down, 0 unchanged
  groupId: string;
  tabletNumber: number;
  groupName: string;
  totalScore: number;
  lastQuestionPoints: number;
  lastQuestionCorrect: boolean | null;
  correctCount: number;
  answeredCount: number;
  accuracyPercent: number;
  avgElapsedMs: number;
}

/**
 * Computes cumulative team rankings across questions 0..upToQuestionIndex of the active lesson,
 * along with per-question point gains and rank movement arrows (▲/▼) compared to the previous question!
 */
export function buildLiveCumulativeStandings(
  lesson: Lesson | null | undefined,
  submissions: AnswerSubmission[],
  classId: string,
  upToQuestionIndex: number,
): LiveStandingEntry[] {
  if (!lesson || !Array.isArray(lesson.questions) || lesson.questions.length === 0) {
    return [];
  }
  const clampedIdx = Math.max(0, Math.min(lesson.questions.length - 1, upToQuestionIndex));
  const includedQuestionIds = new Set(
    lesson.questions.slice(0, clampedIdx + 1).map((q) => q.id),
  );
  const prevQuestionIds = new Set(lesson.questions.slice(0, clampedIdx).map((q) => q.id));
  const currentQuestionId = lesson.questions[clampedIdx]?.id;

  const deduped = dedupeClassLessonSubmissions(submissions, classId, lesson.id).filter((s) =>
    includedQuestionIds.has(s.questionId),
  );
  if (deduped.length === 0) return [];

  interface Agg {
    slotKey: string;
    groupId: string;
    tabletNumber: number;
    groupName: string;
    totalScore: number;
    prevScore: number;
    prevCorrect: number;
    prevElapsedSum: number;
    prevCount: number;
    lastQuestionPoints: number;
    lastQuestionCorrect: boolean | null;
    correctCount: number;
    answeredCount: number;
    elapsedSum: number;
  }

  const byGroup = new Map<string, Agg>();
  for (const sub of deduped) {
    const slotKey = getTabletSlotKey(sub.tabletNumber, sub.groupId);
    const existing: Agg = byGroup.get(slotKey) ?? {
      slotKey,
      groupId: sub.groupId,
      tabletNumber: sub.tabletNumber,
      groupName: sub.groupName,
      totalScore: 0,
      prevScore: 0,
      prevCorrect: 0,
      prevElapsedSum: 0,
      prevCount: 0,
      lastQuestionPoints: 0,
      lastQuestionCorrect: null,
      correctCount: 0,
      answeredCount: 0,
      elapsedSum: 0,
    };

    existing.totalScore += sub.totalPoints;
    existing.answeredCount += 1;
    if (sub.isCorrect) existing.correctCount += 1;
    existing.elapsedSum += sub.elapsedMs;

    if (prevQuestionIds.has(sub.questionId)) {
      existing.prevScore += sub.totalPoints;
      existing.prevCount += 1;
      if (sub.isCorrect) existing.prevCorrect += 1;
      existing.prevElapsedSum += sub.elapsedMs;
    }

    if (sub.questionId === currentQuestionId) {
      existing.lastQuestionPoints = sub.totalPoints;
      existing.lastQuestionCorrect = sub.isCorrect;
    }

    byGroup.set(slotKey, existing);
  }

  const list = Array.from(byGroup.values());

  // Compute previous rank map (only for groups that had answered at least 1 earlier question)
  const prevRankMap = new Map<string, number>();
  if (clampedIdx > 0) {
    const prevSorted = list
      .filter((g) => g.prevCount > 0)
      .sort((a, b) => {
        if (b.prevScore !== a.prevScore) return b.prevScore - a.prevScore;
        if (b.prevCorrect !== a.prevCorrect) return b.prevCorrect - a.prevCorrect;
        const avgA = a.prevElapsedSum / Math.max(1, a.prevCount);
        const avgB = b.prevElapsedSum / Math.max(1, b.prevCount);
        return avgA - avgB;
      });
    prevSorted.forEach((g, idx) => prevRankMap.set(g.slotKey, idx + 1));
  }

  // Sort current cumulative standings
  const sorted = [...list].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    const avgA = a.elapsedSum / Math.max(1, a.answeredCount);
    const avgB = b.elapsedSum / Math.max(1, b.answeredCount);
    return avgA - avgB;
  });

  return sorted.map((g, idx) => {
    const rank = idx + 1;
    const prevRank = prevRankMap.get(g.slotKey) ?? null;
    const rankDelta = prevRank !== null ? prevRank - rank : 0;
    return {
      rank,
      prevRank,
      rankDelta,
      groupId: g.groupId,
      tabletNumber: g.tabletNumber,
      groupName: g.groupName,
      totalScore: g.totalScore,
      lastQuestionPoints: g.lastQuestionPoints,
      lastQuestionCorrect: g.lastQuestionCorrect,
      correctCount: g.correctCount,
      answeredCount: g.answeredCount,
      accuracyPercent:
        g.answeredCount > 0 ? Math.round((g.correctCount / g.answeredCount) * 100) : 0,
      avgElapsedMs: Math.round(g.elapsedSum / Math.max(1, g.answeredCount)),
    };
  });
}
