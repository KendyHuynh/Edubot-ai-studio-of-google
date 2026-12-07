import { AnswerSubmission, LiveQuizPhase } from '../shared/types';
import { normalizeClassCode } from './firestoreHelpers';

export const LIVE_PRESENTER_RECOVERY_KEY = 'edubot_live_presenter_recovery_v1';
export const LIVE_PRESENTER_MAX_RECOVERY_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

export interface LivePresenterRecoverySnapshot {
  sessionId: string;
  classId: string;
  lessonId: string;
  lessonTitle: string;
  phase: LiveQuizPhase;
  questionIndex: number;
  durationSec: number;
  questionStartedAt: string;
  submissions: AnswerSubmission[];
  updatedAt: string;
}

export interface RecoveryStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveDefaultStorage(): RecoveryStorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function saveLivePresenterRecovery(
  snapshot: LivePresenterRecoverySnapshot,
  storage: RecoveryStorageLike | null = resolveDefaultStorage(),
): void {
  if (!storage || !snapshot?.sessionId || !snapshot?.classId || !snapshot?.lessonId) return;
  try {
    const compact: LivePresenterRecoverySnapshot = {
      ...snapshot,
      classId: normalizeClassCode(snapshot.classId),
      submissions: Array.isArray(snapshot.submissions) ? snapshot.submissions.slice(-300) : [],
      updatedAt: snapshot.updatedAt || new Date().toISOString(),
    };
    storage.setItem(LIVE_PRESENTER_RECOVERY_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLivePresenterRecovery(
  storage: RecoveryStorageLike | null = resolveDefaultStorage(),
  nowMs = Date.now(),
): LivePresenterRecoverySnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LIVE_PRESENTER_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LivePresenterRecoverySnapshot> | null;
    if (
      !parsed ||
      typeof parsed.sessionId !== 'string' ||
      !parsed.sessionId.trim() ||
      typeof parsed.classId !== 'string' ||
      !parsed.classId.trim() ||
      typeof parsed.lessonId !== 'string' ||
      !parsed.lessonId.trim()
    ) {
      return null;
    }
    const updatedMs = Date.parse(parsed.updatedAt || '');
    if (Number.isFinite(updatedMs) && nowMs - updatedMs > LIVE_PRESENTER_MAX_RECOVERY_AGE_MS) {
      storage.removeItem(LIVE_PRESENTER_RECOVERY_KEY);
      return null;
    }
    const validPhases: LiveQuizPhase[] = ['lobby', 'question', 'reveal', 'leaderboard', 'finished'];
    const phase: LiveQuizPhase = validPhases.includes(parsed.phase as LiveQuizPhase)
      ? (parsed.phase as LiveQuizPhase)
      : 'lobby';

    return {
      sessionId: parsed.sessionId,
      classId: normalizeClassCode(parsed.classId),
      lessonId: parsed.lessonId,
      lessonTitle: String(parsed.lessonTitle || ''),
      phase,
      questionIndex: Math.max(0, Math.round(Number(parsed.questionIndex) || 0)),
      durationSec: Math.max(10, Math.min(180, Math.round(Number(parsed.durationSec) || 30))),
      questionStartedAt:
        typeof parsed.questionStartedAt === 'string' && parsed.questionStartedAt
          ? parsed.questionStartedAt
          : new Date(nowMs).toISOString(),
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      updatedAt:
        typeof parsed.updatedAt === 'string' && parsed.updatedAt
          ? parsed.updatedAt
          : new Date(nowMs).toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearLivePresenterRecovery(
  storage: RecoveryStorageLike | null = resolveDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(LIVE_PRESENTER_RECOVERY_KEY);
  } catch {
    // Non-fatal
  }
}

export function matchesLivePresenterRecovery(
  snapshot: LivePresenterRecoverySnapshot | null,
  lessonId: string,
  classId: string,
): snapshot is LivePresenterRecoverySnapshot {
  if (!snapshot) return false;
  return (
    snapshot.lessonId === lessonId &&
    normalizeClassCode(snapshot.classId) === normalizeClassCode(classId)
  );
}

const STUDENT_TIMER_ANCHORS_KEY = 'edubot_student_timer_anchors_v1';
const MAX_CLOCK_FUTURE_SKEW_MS = 5000;
const MAX_QUESTION_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

/**
 * Resolves the authoritative start timestamp (ms) for a live/arena question on a student device
 * AND persists it in localStorage by `arrivalKey` so pressing F5 / reloading NEVER resets
 * a running or expired countdown timer!
 *
 * Rules:
 * 1. If an anchor was already stored locally for this exact `arrivalKey`, always reuse it
 *    (even after F5 or reload when the timer already hit 0s!).
 * 2. Otherwise, if `questionStartedAt` is in the past (within 2 hours) or <= 5s ahead,
 *    trust `questionStartedAt` directly so late joiners / incognito F5 reloads immediately
 *    see the real remaining time (or 0s locked if expired!).
 * 3. Only fall back to `nowMs` when `questionStartedAt` is invalid or skewed >5s in the future.
 */
export function resolveAntiCheatQuestionStartMs(
  arrivalKey: string,
  questionStartedAt: string | undefined,
  storage: RecoveryStorageLike | null = resolveDefaultStorage(),
  nowMs = Date.now(),
): number {
  const cleanKey = String(arrivalKey || '').trim();
  const parsedStart = Date.parse(questionStartedAt || '');
  const hasTrustedServerStart =
    Number.isFinite(parsedStart) &&
    parsedStart <= nowMs + MAX_CLOCK_FUTURE_SKEW_MS &&
    nowMs - parsedStart <= MAX_QUESTION_AGE_MS;

  let map: Record<string, number> = {};
  if (storage && cleanKey) {
    try {
      const raw = storage.getItem(STUDENT_TIMER_ANCHORS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
              map[k] = v;
            }
          }
        }
      }
    } catch {
      map = {};
    }

    if (typeof map[cleanKey] === 'number' && Number.isFinite(map[cleanKey])) {
      // If teacher's timestamp is even earlier (valid past), prefer the earlier anchor so timer never jumps backwards
      return hasTrustedServerStart ? Math.min(map[cleanKey], parsedStart) : map[cleanKey];
    }
  }

  const resolvedStart = hasTrustedServerStart ? parsedStart : nowMs;

  if (storage && cleanKey) {
    try {
      map[cleanKey] = resolvedStart;
      // Keep only the 20 most recent question anchors to keep localStorage tiny
      const entries = Object.entries(map)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20);
      storage.setItem(STUDENT_TIMER_ANCHORS_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Non-fatal
    }
  }

  return resolvedStart;
}

