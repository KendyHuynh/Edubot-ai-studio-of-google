import { getTabletSlotKey, isSameClassId } from '../shared/scoring';
import { AnswerSubmission } from '../shared/types';
import { normalizeClassCode, toFirestoreDocId } from './firestoreHelpers';

/**
 * Builds a deterministic official submission ID for a live-earned question attempt
 * so committing on Finish + Close (or across devices) is 100% idempotent and never duplicates points.
 */
export function buildOfficialLiveCreditId(
  classId: string,
  tabletNumber: number,
  lessonId: string,
  questionId: string,
): string {
  const normClass = normalizeClassCode(classId) || 'CLASS';
  const padTab = String(Math.max(1, Math.min(10, Math.round(Number(tabletNumber) || 1)))).padStart(
    2,
    '0',
  );
  const raw = `sub-live-${normClass}-t${padTab}-${lessonId}-${questionId}`;
  return toFirestoreDocId(raw, 80);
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
