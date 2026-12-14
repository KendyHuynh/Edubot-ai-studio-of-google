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

  it('on Live Presentation or re-presentation, refreshes earlier Self-Paced scores without locking and deduplicates cleanly in reward wallet', () => {
    const existingOfficial = [
      makeSub({
        id: 'sub-old-t01-q1',
        tabletNumber: 1,
        questionId: 'q1',
        totalPoints: 120,
        submittedAt: '2026-12-10T05:00:00.000Z',
      }),
    ];

    // Teacher presents the lesson live: Tablet 01 refreshes Q1 (120đ -> 150đ) AND answers Q2 (145đ)
    const replayLiveSubs = [
      makeSub({
        id: 'live-s2-t01-q1',
        tabletNumber: 1,
        questionId: 'q1',
        totalPoints: 150,
        submittedAt: '2026-12-10T06:00:00.000Z',
      }),
      makeSub({
        id: 'live-s2-t01-q2',
        tabletNumber: 1,
        questionId: 'q2',
        totalPoints: 145,
        submittedAt: '2026-12-10T06:01:00.000Z',
      }),
    ];

    const refreshed = selectMissingOfficialSubmissionsFromLive(
      replayLiveSubs,
      existingOfficial,
      'LOP-7C',
      'les-72',
    );

    // BOTH Q1 (refreshed from old Self-Paced 120đ -> 150đ) and Q2 (145đ) are committed as official live credits!
    assert.equal(refreshed.length, 2);
    assert.equal(refreshed.find((r) => r.questionId === 'q1')?.totalPoints, 150);
    assert.equal(refreshed.find((r) => r.questionId === 'q2')?.totalPoints, 145);

    const allOfficial = [...existingOfficial, ...refreshed];
    const walletTotals = syncClassroomGroupWalletsFromSubmissions(allOfficial, null);
    // Live Q1 (150đ, superseding old Self-Paced 120đ without double-counting!) + Q2 (145đ) = 295đ!
    assert.equal(walletTotals['LOP-7C::T01'], 295);
  });
});
