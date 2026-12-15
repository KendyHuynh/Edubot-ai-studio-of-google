import { getTabletSlotKey, isSameClassId } from '../shared/scoring';
import { AnswerSubmission } from '../shared/types';
import { normalizeClassCode, toFirestoreDocId } from './firestoreHelpers';

/**
 * Builds an official submission ID (`sub-live-...`) for a live-earned question attempt.
 * - When `sessionSalt` is provided (from a student tablet submitting during a live session),
 *   includes a reverse-ordered timestamp/session token so:
 *     1) Replaying on `Phiên mới` is ALWAYS a brand-new Firestore `create` (never rejected by `allow update: if isAdmin()`)!
 *     2) Newest official credits ALWAYS sort FIRST inside Firestore `limit(300)` queries (`'0'` < `'L'`)!
 *     3) `questionId` is preserved intact within the 80-char Firestore ID limit.
 * - When `sessionSalt` is omitted (teacher idempotent commit), stays deterministic per `(class, tablet, lesson, question)`.
 */
export function buildOfficialLiveCreditId(
  classId: string,
  tabletNumber: number,
  lessonId: string,
  questionId: string,
  sessionSalt?: string,
): string {
  const normClass = normalizeClassCode(classId) || 'CLASS';
  const padTab = String(Math.max(1, Math.min(10, Math.round(Number(tabletNumber) || 1)))).padStart(
    2,
    '0',
  );
  const cleanSalt = String(sessionSalt ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '')
    .slice(0, 14);
  if (cleanSalt) {
    const revPrefix = cleanSalt.startsWith('0')
      ? cleanSalt
      : `0${String(Math.max(0, 9_999_999_999 - Math.floor(Date.now() / 1000))).padStart(10, '0')}`;
    const safeClass = normClass.slice(0, 14);
    const safeLesson = toFirestoreDocId(lessonId, 20);
    const safeQ = toFirestoreDocId(questionId, 14);
    const raw = `sub-live-${revPrefix}-${safeClass}-t${padTab}-${safeLesson}-${safeQ}`;
    return toFirestoreDocId(raw, 80);
  }
  const raw = `sub-live-${normClass}-t${padTab}-${lessonId}-${questionId}`;
  return toFirestoreDocId(raw, 80);
}

/**
 * Generates a reverse-ordered Self-Paced submission ID (`sub-0<reversedMs>-<rand>`)
 * so newest Self-Paced submissions also sort FIRST inside Firestore `limit(300)` queries!
 */
export function createReverseOrderedSelfPacedSubId(nowMs = Date.now()): string {
  const safeNow = Math.max(0, Math.min(9_999_999_999_999, Math.round(nowMs)));
  const reversed = String(9_999_999_999_999 - safeNow).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 7);
  return `sub-0${reversed}-${rand}`;
}

function buildOfficialSlotQuestionKey(
  classId: string,
  tabletNumber: number,
  groupId: string,
  lessonId: string,
  questionId: string,
): string {
  const normClass = normalizeClassCode(classId);
  const slot = getTabletSlotKey(tabletNumber, groupId);
  return `${normClass}::${slot}::${lessonId}::${questionId}`;
}

/**
 * Selects live presentation submissions for `(classId, tabletNumber, lessonId, questionId)`
 * and converts them into permanent official `AnswerSubmission` records (`sub-live-...`)
 * for Self-Paced progress inheritance, the Class Honor Board, and the Avatar 3D Reward Wallet.
 *
 * One-way priority rules:
 * - During Live Presentation (including `Phiên mới`), students get completely fresh scores and are
 *   NEVER locked by earlier Self-Paced attempts — Live Presentation scores ALWAYS refresh/override
 *   the official record for that `(classId, tabletSlot, lessonId, questionId)`.
 * - Conversely, Self-Paced inherits the official Live Presentation record so students seamlessly
 *   continue only the remaining unanswered questions after Live Presentation ends!
 * - Calling again with the exact same committed live submissions is 100% idempotent (0 extra writes).
 */
export function selectMissingOfficialSubmissionsFromLive(
  liveSubmissions: AnswerSubmission[],
  existingOfficialSubmissions: AnswerSubmission[],
  targetClassId?: string,
  targetLessonId?: string,
): AnswerSubmission[] {
  const existingOfficialById = new Map<string, AnswerSubmission>();
  for (const sub of existingOfficialSubmissions) {
    if (!sub?.id) continue;
    existingOfficialById.set(sub.id, sub);
  }

  // Pick the latest (or highest-scoring on tie) live submission per (class, tablet, lesson, question)
  const latestByKey = new Map<string, AnswerSubmission>();
  for (const sub of liveSubmissions) {
    if (!sub?.classId || !sub?.lessonId || !sub?.questionId) continue;
    if (targetClassId && !isSameClassId(sub.classId, targetClassId)) continue;
    if (targetLessonId && sub.lessonId !== targetLessonId) continue;
    const key = buildOfficialSlotQuestionKey(
      sub.classId,
      sub.tabletNumber,
      sub.groupId,
      sub.lessonId,
      sub.questionId,
    );
    const prev = latestByKey.get(key);
    const prevMs = Date.parse(prev?.submittedAt || '') || 0;
    const nextMs = Date.parse(sub.submittedAt || '') || 0;
    if (
      !prev ||
      nextMs > prevMs ||
      (nextMs === prevMs && (sub.totalPoints || 0) >= (prev.totalPoints || 0))
    ) {
      latestByKey.set(key, sub);
    }
  }

  const officialList: AnswerSubmission[] = [];
  for (const sub of latestByKey.values()) {
    const officialId = buildOfficialLiveCreditId(
      sub.classId,
      sub.tabletNumber,
      sub.lessonId,
      sub.questionId,
    );
    const existingSameId = existingOfficialById.get(officialId);
    // Skip only if this EXACT live credit is already persisted (100% idempotent on Finish + Close)
    if (
      existingSameId &&
      existingSameId.totalPoints === sub.totalPoints &&
      existingSameId.isCorrect === sub.isCorrect &&
      existingSameId.userAnswer === sub.userAnswer &&
      existingSameId.submittedAt === sub.submittedAt
    ) {
      continue;
    }
    officialList.push({
      ...sub,
      id: officialId,
    });
  }
  return officialList;
}
