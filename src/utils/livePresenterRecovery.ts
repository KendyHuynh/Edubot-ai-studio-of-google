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
