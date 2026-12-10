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
 * that have NEVER been officially recorded before, converting them into permanent official
 * `AnswerSubmission` records for the Class Honor Board & Classroom Group Reward Wallet.
 *
 * Rules:
 * - If a tablet NEVER answered a question before (`!existingOfficial`), its live score IS
 *   permanently saved for the Honor Board and Avatar 3D gift wallet.
 * - If the teacher re-presents the lesson (`Phiên mới`), questions already officially answered
 *   earlier are NOT duplicated, while any question never answered before IS newly credited!
 */
export function selectMissingOfficialSubmissionsFromLive(
  liveSubmissions: AnswerSubmission[],
  existingOfficialSubmissions: AnswerSubmission[],
  targetClassId?: string,
  targetLessonId?: string,
): AnswerSubmission[] {
  const existingKeys = new Set<string>();
  for (const sub of existingOfficialSubmissions) {
    if (!sub?.classId || !sub?.lessonId || !sub?.questionId) continue;
    existingKeys.add(
      buildOfficialSlotQuestionKey(
        sub.classId,
        sub.tabletNumber,
        sub.groupId,
        sub.lessonId,
        sub.questionId,
      ),
    );
  }

  // Pick the best live submission per (class, tablet, lesson, question) if multiple exist
  const bestByKey = new Map<string, AnswerSubmission>();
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
    if (existingKeys.has(key)) continue;
    const prev = bestByKey.get(key);
    if (
      !prev ||
      (sub.totalPoints || 0) > (prev.totalPoints || 0) ||
      ((sub.totalPoints || 0) === (prev.totalPoints || 0) &&
        (sub.submittedAt || '') > (prev.submittedAt || ''))
    ) {
      bestByKey.set(key, sub);
    }
  }

  const officialList: AnswerSubmission[] = [];
  for (const sub of bestByKey.values()) {
    officialList.push({
      ...sub,
      id: buildOfficialLiveCreditId(sub.classId, sub.tabletNumber, sub.lessonId, sub.questionId),
    });
  }
  return officialList;
}
