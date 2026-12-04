import {
  Lesson,
  Question,
} from './types';
import { evaluateAnswerMatch, normalizeAnswer } from './scoring';

export type TenGroupArenaPhase =
  | 'lobby'
  | 'playing'
  | 'round_reveal'
  | 'round_leaderboard'
  | 'podium';

export interface TenGroupArenaState {
  arenaId: string;
  classId: string;
  lessonId: string;
  lessonTitle: string;
  hostName: string;
  workspaceId: string;
  phase: TenGroupArenaPhase;
  currentQuestionIndex: number; // 0 .. totalQuestions - 1
  totalQuestions: number;
  stageSize: 1 | 3 | 5; // Chặng ngắn: 1, 3, hoặc 5 câu
  questionDurationSec: number; // 15 | 20 | 30 | 45 | 60
  questionStartedAt: string; // ISO timestamp for synchronized countdown
  resetVersionByTablet: Record<string, number>; // tabletNumber ("1".."10") -> reset counter
  active: boolean;
  updatedAt: string;
}

export interface TenGroupArenaRoundSubmission {
  id: string;
  arenaId: string;
  classId: string;
  tabletNumber: number; // 1..10
  tabletResetVersion: number;
  groupId: string;
  groupName: string;
  lessonId: string;
  lessonTitle: string;
  questionId: string;
  competencyId: string;
  competencyIds?: string[];
  userAnswer: string;
  isCorrect: boolean;
  creditFactor?: number;
  basePoints: number;
  speedBonus: number;
  totalPoints: number;
  elapsedMs: number;
  submittedAt: string;
  feedbackText: string;
  explanation: string;
  syncedFromOffline?: boolean;
}

export interface TenGroupArenaOfflineItem {
  localId: string;
  arenaId: string;
  classId: string;
  tabletNumber: number;
  tabletResetVersion: number;
  groupId: string;
  groupName: string;
  lessonId: string;
  lessonTitle: string;
  questionId: string;
  competencyId: string;
  competencyIds?: string[];
  userAnswer: string;
  elapsedMs: number;
  submittedAt: string;
}

export interface TenGroupArenaStoreRecord {
  state: TenGroupArenaState;
  submissions: TenGroupArenaRoundSubmission[];
  embeddedLesson?: Lesson;
}

const VALID_PHASES = new Set<TenGroupArenaPhase>([
  'lobby',
  'playing',
  'round_reveal',
  'round_leaderboard',
  'podium',
]);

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

/**
 * Generates an isolated Firestore publicWorkspaces doc ID (`ARENA10-{CLASS}`)
 * strictly separated from `default`, `WS-*`, and `LIVE-{CLASS}`.
 */
export function getTenGroupArenaDocId(classId: string): string {
  const safeClass = (normClass(classId) || 'CLASS').slice(0, 55);
  return `ARENA10-${safeClass}`;
}

export function getTabletResetVersion(
  arena: Pick<TenGroupArenaState, 'resetVersionByTablet'> | null | undefined,
  tabletNumber: number,
): number {
  const key = String(Math.max(1, Math.min(10, Math.round(tabletNumber || 1))));
  const val = arena?.resetVersionByTablet?.[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
}

/**
 * Deterministic submission document ID encoding arenaId, tabletNumber, resetVersion, and questionId
 * so resetting a single tablet creates a clean new version without deleting any historical records.
 */
export function buildTenGroupSubmissionId(
  arenaId: string,
  tabletNumber: number,
  tabletResetVersion: number,
  questionId: string,
): string {
  const cleanArena = String(arenaId || 'arena').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 28);
  const cleanQ = String(questionId || 'q').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 36);
  const t = String(Math.max(1, Math.min(10, Math.round(tabletNumber || 1)))).padStart(2, '0');
  const v = Math.max(0, Math.round(tabletResetVersion || 0));
  return `a10-${cleanArena}-t${t}-v${v}-${cleanQ}`.slice(0, 120);
}

/**
 * Parses `arenaId` and `tabletResetVersion` back from a submission ID stored in Firestore subcollection.
 */
export function parseTenGroupSubmissionMetaFromId(
  id: string,
): { arenaPrefix: string; tabletNumber: number; tabletResetVersion: number } | null {
  const m = String(id || '').match(/^a10-([A-Za-z0-9_-]+)-t(\d{2})-v(\d+)-/);
  if (!m) return null;
  return {
    arenaPrefix: m[1],
    tabletNumber: Number(m[2]),
    tabletResetVersion: Number(m[3]),
  };
}

/**
 * Computes which student member in a group should operate the tablet on this question
 * to encourage fair rotation across teammates on shared tablets.
 */
export function getRotationMemberIndex(questionIndex: number, membersPerGroup = 4): number {
  const safeQ = Math.max(0, Math.floor(questionIndex));
  const safeSize = Math.max(2, Math.min(6, membersPerGroup));
  return (safeQ % safeSize) + 1;
}

export function getStageInfo(
  questionIndex: number,
  totalQuestions: number,
  stageSize: 1 | 3 | 5,
): {
  stageNumber: number;
  totalStages: number;
  questionInStage: number;
  stageQuestionCount: number;
  isEndOfStage: boolean;
} {
  const safeTotal = Math.max(1, totalQuestions);
  const safeIdx = Math.max(0, Math.min(safeTotal - 1, questionIndex));
  const safeSize = stageSize === 3 || stageSize === 5 ? stageSize : 1;
  const stageNumber = Math.floor(safeIdx / safeSize) + 1;
  const totalStages = Math.ceil(safeTotal / safeSize);
  const stageStart = (stageNumber - 1) * safeSize;
  const stageEnd = Math.min(safeTotal - 1, stageStart + safeSize - 1);
  return {
    stageNumber,
    totalStages,
    questionInStage: safeIdx - stageStart + 1,
    stageQuestionCount: stageEnd - stageStart + 1,
    isEndOfStage: safeIdx === stageEnd,
  };
}

export function encodeTenGroupArenaForPublicDoc(
  state: TenGroupArenaState,
): Record<string, unknown> {
  const cleanResets: Record<string, number> = {};
  for (let t = 1; t <= 10; t++) {
    const v = getTabletResetVersion(state, t);
    if (v > 0) cleanResets[String(t)] = v;
  }
  return {
    id: String(state.arenaId || `arena10-${Date.now()}`).slice(0, 80),
    arenaId: String(state.arenaId || `arena10-${Date.now()}`).slice(0, 80),
    classId: normClass(state.classId).slice(0, 64),
    lessonId: String(state.lessonId || '').slice(0, 80),
    lessonTitle: String(state.lessonTitle || 'Đấu Trường 10 Nhóm').slice(0, 240),
    hostName: String(state.hostName || 'Giáo viên').slice(0, 120),
    workspaceId: String(state.workspaceId || getTenGroupArenaDocId(state.classId)).slice(0, 64),
    phase: VALID_PHASES.has(state.phase) ? state.phase : 'lobby',
    currentQuestionIndex: Math.max(0, Math.round(Number(state.currentQuestionIndex) || 0)),
    totalQuestions: Math.max(1, Math.round(Number(state.totalQuestions) || 1)),
    stageSize: state.stageSize === 3 || state.stageSize === 5 ? state.stageSize : 1,
    questionDurationSec: Math.max(
      10,
      Math.min(180, Math.round(Number(state.questionDurationSec) || 25)),
    ),
    questionStartedAt: String(state.questionStartedAt || new Date().toISOString()).slice(0, 64),
    resetVersionJson: JSON.stringify(cleanResets),
    active: Boolean(state.active),
    updatedAt: String(state.updatedAt || new Date().toISOString()).slice(0, 64),
  };
}

export function decodeTenGroupArenaFromPublicDoc(
  rawDoc: Record<string, unknown> | null | undefined,
): TenGroupArenaState | null {
  if (!rawDoc) return null;
  const classesArr = Array.isArray(rawDoc.classes) ? rawDoc.classes : [];
  const entry = (classesArr[0] ?? rawDoc) as Record<string, unknown> | undefined;
  if (!entry || !entry.arenaId || !entry.classId || !entry.lessonId) {
    return null;
  }
  const rawPhase = String(entry.phase || 'lobby') as TenGroupArenaPhase;
  const phase: TenGroupArenaPhase = VALID_PHASES.has(rawPhase) ? rawPhase : 'lobby';
  let resetVersionByTablet: Record<string, number> = {};
  if (typeof entry.resetVersionJson === 'string' && entry.resetVersionJson.trim()) {
    try {
      const parsed = JSON.parse(entry.resetVersionJson) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0) {
          resetVersionByTablet[String(k)] = Math.round(n);
        }
      }
    } catch {
      resetVersionByTablet = {};
    }
  } else if (entry.resetVersionByTablet && typeof entry.resetVersionByTablet === 'object') {
    for (const [k, v] of Object.entries(entry.resetVersionByTablet as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        resetVersionByTablet[String(k)] = Math.round(n);
      }
    }
  }
  const rawStage = Number(entry.stageSize);
  const stageSize: 1 | 3 | 5 = rawStage === 3 ? 3 : rawStage === 5 ? 5 : 1;

  return {
    arenaId: String(entry.arenaId),
    classId: normClass(String(entry.classId)),
    lessonId: String(entry.lessonId),
    lessonTitle: String(entry.lessonTitle || 'Đấu Trường 10 Nhóm'),
    hostName: String(entry.hostName || 'Giáo viên'),
    workspaceId: String(entry.workspaceId || getTenGroupArenaDocId(String(entry.classId))),
    phase,
    currentQuestionIndex: Math.max(0, Math.round(Number(entry.currentQuestionIndex) || 0)),
    totalQuestions: Math.max(1, Math.round(Number(entry.totalQuestions) || 1)),
    stageSize,
    questionDurationSec: Math.max(
      10,
      Math.min(180, Math.round(Number(entry.questionDurationSec) || 25)),
    ),
    questionStartedAt: String(entry.questionStartedAt || new Date().toISOString()),
    resetVersionByTablet,
    active: Boolean(entry.active),
    updatedAt: String(entry.updatedAt || rawDoc.updatedAt || new Date().toISOString()),
  };
}

/**
 * Checks whether a TenGroupArenaRoundSubmission belongs to the current arena AND matches
 * the tablet's active reset version (so resetting a single tablet cleanly ignores its older turns).
 */
export function isSubmissionActiveForArena(
  sub: TenGroupArenaRoundSubmission,
  arena: TenGroupArenaState,
): boolean {
  if (!sub || !arena) return false;
  if (normClass(sub.classId) !== normClass(arena.classId)) return false;
  if (sub.lessonId !== arena.lessonId) return false;
  const cleanArenaPrefix = String(arena.arenaId || '').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 28);
  const subArenaPrefix = String(sub.arenaId || '').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 28);
  if (subArenaPrefix && cleanArenaPrefix && subArenaPrefix !== cleanArenaPrefix) {
    return false;
  }
  const expectedVer = getTabletResetVersion(arena, sub.tabletNumber);
  return (sub.tabletResetVersion ?? 0) === expectedVer;
}

export function mergeTenGroupArenaSubmissions(
  existing: TenGroupArenaRoundSubmission[],
  incoming: TenGroupArenaRoundSubmission[],
): TenGroupArenaRoundSubmission[] {
  const byId = new Map<string, TenGroupArenaRoundSubmission>();
  for (const s of [...existing, ...incoming]) {
    if (!s?.id) continue;
    const prev = byId.get(s.id);
    if (!prev || Date.parse(s.submittedAt || '') >= Date.parse(prev.submittedAt || '')) {
      byId.set(s.id, s);
    }
  }
  return Array.from(byId.values());
}

export interface TenGroupTabletSlotStatus {
  tabletNumber: number; // 1..10
  groupId: string | null;
  groupName: string | null;
  answered: boolean;
  isCorrect: boolean | null;
  totalPoints: number;
  speedBonus: number;
  elapsedMs: number;
  userAnswer: string;
}

export interface TenGroupOptionDistribution {
  label: string;
  optionText: string;
  count: number;
  percent: number;
  isCorrectOption: boolean;
}

export interface TenGroupQuestionBreakdown {
  totalAnswered: number;
  correctCount: number;
  wrongCount: number;
  accuracyPercent: number;
  tabletSlots: TenGroupTabletSlotStatus[];
  optionStats: TenGroupOptionDistribution[];
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function buildTenGroupQuestionBreakdown(
  question: Question | null | undefined,
  arena: TenGroupArenaState,
  submissions: TenGroupArenaRoundSubmission[],
): TenGroupQuestionBreakdown {
  const activeSubs = submissions.filter(
    (s) =>
      question &&
      s.questionId === question.id &&
      isSubmissionActiveForArena(s, arena),
  );

  // Deduplicate by tabletNumber keeping first official submission for that tabletResetVersion
  const byTablet = new Map<number, TenGroupArenaRoundSubmission>();
  for (const sub of activeSubs) {
    const t = Math.max(1, Math.min(10, Math.round(sub.tabletNumber || 1)));
    const prev = byTablet.get(t);
    if (!prev || Date.parse(sub.submittedAt || '') < Date.parse(prev.submittedAt || '')) {
      byTablet.set(t, sub);
    }
  }

  // Also remember known group names per tablet across earlier questions in the same arena
  const knownGroupByTablet = new Map<number, { groupId: string; groupName: string }>();
  for (const sub of submissions) {
    if (!isSubmissionActiveForArena(sub, arena)) continue;
    const t = Math.max(1, Math.min(10, Math.round(sub.tabletNumber || 1)));
    knownGroupByTablet.set(t, { groupId: sub.groupId, groupName: sub.groupName });
  }

  const tabletSlots: TenGroupTabletSlotStatus[] = [];
  for (let t = 1; t <= 10; t++) {
    const sub = byTablet.get(t);
    const known = knownGroupByTablet.get(t);
    tabletSlots.push({
      tabletNumber: t,
      groupId: sub?.groupId ?? known?.groupId ?? null,
      groupName: sub?.groupName ?? known?.groupName ?? null,
      answered: Boolean(sub),
      isCorrect: sub ? sub.isCorrect : null,
      totalPoints: sub?.totalPoints ?? 0,
      speedBonus: sub?.speedBonus ?? 0,
      elapsedMs: sub?.elapsedMs ?? 0,
      userAnswer: sub?.userAnswer ?? '',
    });
  }

  const answeredList = Array.from(byTablet.values());
  const totalAnswered = answeredList.length;
  const correctCount = answeredList.filter((s) => s.isCorrect).length;
  const wrongCount = totalAnswered - correctCount;
  const accuracyPercent =
    totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

  let optionStats: TenGroupOptionDistribution[] = [];
  if (question && (question.type === 'multiple_choice' || question.type === 'true_false')) {
    const opts =
      question.type === 'true_false'
        ? question.options && question.options.length >= 2
          ? question.options
          : ['Đúng', 'Sai']
        : question.options ?? [];
    optionStats = opts.map((opt, idx) => {
      const normOpt = normalizeAnswer(opt);
      const count = answeredList.filter((s) => {
        const normAns = normalizeAnswer(s.userAnswer);
        return normAns === normOpt || normAns === OPTION_LETTERS[idx]?.toLowerCase();
      }).length;
      const isCorrectOption = Boolean(
        question.correctAnswer &&
          evaluateAnswerMatch(opt, question.correctAnswer, question.type, opts).isCorrect,
      );
      return {
        label:
          question.type === 'true_false'
            ? idx === 0
              ? 'Đ'
              : 'S'
            : OPTION_LETTERS[idx] ?? String(idx + 1),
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
    tabletSlots,
    optionStats,
  };
}

export interface TenGroupStandingRow {
  rank: number;
  prevRank: number | null;
  rankDelta: number; // >0 climbed, <0 dropped
  tabletNumber: number;
  groupId: string;
  groupName: string;
  totalScore: number;
  speedBonusTotal: number;
  lastQuestionPoints: number;
  lastQuestionSpeedBonus: number;
  lastQuestionCorrect: boolean | null;
  correctCount: number;
  answeredCount: number;
  accuracyPercent: number;
  avgElapsedMs: number;
}

export function buildTenGroupStandings(
  arena: TenGroupArenaState,
  lesson: Lesson | null | undefined,
  submissions: TenGroupArenaRoundSubmission[],
  upToQuestionIndex: number,
): TenGroupStandingRow[] {
  if (!lesson || !Array.isArray(lesson.questions) || lesson.questions.length === 0) {
    return [];
  }
  const clampedIdx = Math.max(0, Math.min(lesson.questions.length - 1, upToQuestionIndex));
  const includedIds = new Set(lesson.questions.slice(0, clampedIdx + 1).map((q) => q.id));
  const prevIds = new Set(lesson.questions.slice(0, clampedIdx).map((q) => q.id));
  const currentQId = lesson.questions[clampedIdx]?.id;

  const validSubs = submissions.filter(
    (s) => includedIds.has(s.questionId) && isSubmissionActiveForArena(s, arena),
  );
  if (validSubs.length === 0) return [];

  // Keep 1 canonical submission per tablet + question
  const deduped = new Map<string, TenGroupArenaRoundSubmission>();
  for (const s of validSubs) {
    const t = Math.max(1, Math.min(10, Math.round(s.tabletNumber || 1)));
    const key = `${t}::${s.questionId}`;
    const prev = deduped.get(key);
    if (!prev || Date.parse(s.submittedAt || '') < Date.parse(prev.submittedAt || '')) {
      deduped.set(key, s);
    }
  }

  interface Agg {
    tabletNumber: number;
    groupId: string;
    groupName: string;
    totalScore: number;
    speedBonusTotal: number;
    prevScore: number;
    prevCorrect: number;
    prevElapsedSum: number;
    prevCount: number;
    lastQuestionPoints: number;
    lastQuestionSpeedBonus: number;
    lastQuestionCorrect: boolean | null;
    correctCount: number;
    answeredCount: number;
    elapsedSum: number;
  }

  const byTablet = new Map<number, Agg>();
  for (const sub of deduped.values()) {
    const t = Math.max(1, Math.min(10, Math.round(sub.tabletNumber || 1)));
    const cur: Agg = byTablet.get(t) ?? {
      tabletNumber: t,
      groupId: sub.groupId,
      groupName: sub.groupName,
      totalScore: 0,
      speedBonusTotal: 0,
      prevScore: 0,
      prevCorrect: 0,
      prevElapsedSum: 0,
      prevCount: 0,
      lastQuestionPoints: 0,
      lastQuestionSpeedBonus: 0,
      lastQuestionCorrect: null,
      correctCount: 0,
      answeredCount: 0,
      elapsedSum: 0,
    };

    cur.groupId = sub.groupId || cur.groupId;
    cur.groupName = sub.groupName || cur.groupName;
    cur.totalScore += sub.totalPoints;
    cur.speedBonusTotal += sub.speedBonus;
    cur.answeredCount += 1;
    if (sub.isCorrect) cur.correctCount += 1;
    cur.elapsedSum += sub.elapsedMs;

    if (prevIds.has(sub.questionId)) {
      cur.prevScore += sub.totalPoints;
      cur.prevCount += 1;
      if (sub.isCorrect) cur.prevCorrect += 1;
      cur.prevElapsedSum += sub.elapsedMs;
    }

    if (sub.questionId === currentQId) {
      cur.lastQuestionPoints = sub.totalPoints;
      cur.lastQuestionSpeedBonus = sub.speedBonus;
      cur.lastQuestionCorrect = sub.isCorrect;
    }

    byTablet.set(t, cur);
  }

  const list = Array.from(byTablet.values());
  const prevRankMap = new Map<number, number>();
  if (clampedIdx > 0) {
    const prevSorted = list
      .filter((g) => g.prevCount > 0)
      .sort((a, b) => {
        if (b.prevScore !== a.prevScore) return b.prevScore - a.prevScore;
        if (b.prevCorrect !== a.prevCorrect) return b.prevCorrect - a.prevCorrect;
        return (
          a.prevElapsedSum / Math.max(1, a.prevCount) -
          b.prevElapsedSum / Math.max(1, b.prevCount)
        );
      });
    prevSorted.forEach((g, idx) => prevRankMap.set(g.tabletNumber, idx + 1));
  }

  const sorted = [...list].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return (
      a.elapsedSum / Math.max(1, a.answeredCount) -
      b.elapsedSum / Math.max(1, b.answeredCount)
    );
  });

  return sorted.map((g, idx) => {
    const rank = idx + 1;
    const prevRank = prevRankMap.get(g.tabletNumber) ?? null;
    return {
      rank,
      prevRank,
      rankDelta: prevRank !== null ? prevRank - rank : 0,
      tabletNumber: g.tabletNumber,
      groupId: g.groupId,
      groupName: g.groupName,
      totalScore: g.totalScore,
      speedBonusTotal: g.speedBonusTotal,
      lastQuestionPoints: g.lastQuestionPoints,
      lastQuestionSpeedBonus: g.lastQuestionSpeedBonus,
      lastQuestionCorrect: g.lastQuestionCorrect,
      correctCount: g.correctCount,
      answeredCount: g.answeredCount,
      accuracyPercent:
        g.answeredCount > 0 ? Math.round((g.correctCount / g.answeredCount) * 100) : 0,
      avgElapsedMs: Math.round(g.elapsedSum / Math.max(1, g.answeredCount)),
    };
  });
}
