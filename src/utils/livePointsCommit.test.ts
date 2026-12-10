import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AnswerSubmission } from '../shared/types';
import {
  buildOfficialLiveCreditId,
  selectMissingOfficialSubmissionsFromLive,
} from './livePointsCommit';
import { syncClassroomGroupWalletsFromSubmissions } from '../shared/classroomAvatar';

function makeSub(overrides: Partial<AnswerSubmission> = {}): AnswerSubmission {
  return {
    id: 'live-123-t01-q1',
    classId: 'LOP-7C',
    groupId: 'Máy-01 · Sao Xanh',
    tabletNumber: 1,
    groupName: 'Sao Xanh',
    lessonId: 'les-72',
    lessonTitle: '7.2 Giao tiếp hiệu quả',
    questionId: 'q1',
    competencyId: '2.1',
    userAnswer: 'A',
    isCorrect: true,
    basePoints: 100,
    speedBonus: 50,
    totalPoints: 150,
    elapsedMs: 3200,
    submittedAt: '2026-12-10T06:00:00.000Z',
    feedbackText: 'Chính xác!',
    explanation: 'Giải thích',
    ...overrides,
  };
}

describe('livePointsCommit', () => {
  it('commits all brand-new live presentation questions into permanent official submissions with deterministic IDs', () => {
    const liveSubs = [
      makeSub({ id: 'live-s1-t01-q1', tabletNumber: 1, questionId: 'q1', totalPoints: 150 }),
      makeSub({ id: 'live-s1-t01-q2', tabletNumber: 1, questionId: 'q2', totalPoints: 140 }),
      makeSub({
        id: 'live-s1-t05-q1',
        tabletNumber: 5,
        groupId: 'Máy-05 · Nhóm 5',
        groupName: 'Nhóm 5',
        questionId: 'q1',
        totalPoints: 148,
      }),
    ];

    const committed = selectMissingOfficialSubmissionsFromLive(liveSubs, [], 'LOP-7C', 'les-72');
    assert.equal(committed.length, 3);
    assert.equal(committed[0].id, buildOfficialLiveCreditId('LOP-7C', 1, 'les-72', 'q1'));
    assert.equal(committed[0].totalPoints, 150);

    // Calling again after those official submissions are stored returns 0 (100% idempotent!)
    const secondPass = selectMissingOfficialSubmissionsFromLive(
      liveSubs,
      committed,
      'LOP-7C',
      'les-72',
    );
    assert.equal(secondPass.length, 0);
  });

  it('on re-presentation, skips already-completed questions and credits ONLY never-before-done questions to reward wallet', () => {
    const existingOfficial = [
      makeSub({
        id: 'sub-old-t01-q1',
        tabletNumber: 1,
        questionId: 'q1',
        totalPoints: 120,
      }),
    ];

    // Teacher re-presents the same lesson: Tablet 01 replays Q1 (150đ) AND answers Q2 (145đ, never done before!)
    const replayLiveSubs = [
      makeSub({ id: 'live-s2-t01-q1', tabletNumber: 1, questionId: 'q1', totalPoints: 150 }),
      makeSub({ id: 'live-s2-t01-q2', tabletNumber: 1, questionId: 'q2', totalPoints: 145 }),
    ];

    const newlyCredited = selectMissingOfficialSubmissionsFromLive(
      replayLiveSubs,
      existingOfficial,
      'LOP-7C',
      'les-72',
    );

    // Q1 is NOT duplicated; Q2 (never done before) IS permanently credited!
    assert.equal(newlyCredited.length, 1);
    assert.equal(newlyCredited[0].questionId, 'q2');
    assert.equal(newlyCredited[0].totalPoints, 145);

    const allOfficial = [...existingOfficial, ...newlyCredited];
    const walletTotals = syncClassroomGroupWalletsFromSubmissions(allOfficial, null);
    // 120 (original Q1) + 145 (newly completed Q2) = 265đ permanently stored for Avatar 3D gifts!
    assert.equal(walletTotals['LOP-7C::T01'], 265);
  });
});
