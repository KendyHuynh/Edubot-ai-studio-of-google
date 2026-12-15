import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLiveCumulativeStandings,
  buildLiveQuestionStats,
  decodeLiveSessionFromPublicDoc,
  encodeLiveSessionForPublicDoc,
  getLiveSessionDocId,
} from './liveSession';
import { AnswerSubmission, Lesson, LiveQuizSession } from './types';

const sampleLesson: Lesson = {
  id: 'lesson-live-95',
  title: 'Tìm kiếm & Đánh giá thông tin nâng cao',
  topic: 'Công dân số 9',
  sourceFileName: 'bai9.txt',
  summary: 'Bài học trình chiếu trực tiếp',
  assignedClassIds: ['LOP-9-5'],
  createdAt: '2026-12-01T00:00:00.000Z',
  questions: [
    {
      id: 'q1',
      type: 'multiple_choice',
      questionText: 'Cách tìm kiếm chính xác cụm từ trên Google?',
      options: ['Đặt trong dấu ngoặc kép "..."', 'Viết hoa toàn bộ', 'Thêm dấu chấm hỏi'],
      aiSearchKeywordHint: 'ngoặc kép',
      correctAnswer: 'Đặt trong dấu ngoặc kép "..."',
      competencyId: '1.1',
      explanation: 'Dấu ngoặc kép tìm chính xác cụm từ.',
    },
    {
      id: 'q2',
      type: 'true_false',
      questionText: 'Mọi câu trả lời của AI đều luôn chính xác 100%.',
      options: ['Đúng', 'Sai'],
      aiSearchKeywordHint: 'ảo giác AI',
      correctAnswer: 'Sai',
      competencyId: '1.2',
      explanation: 'AI có thể bị ảo giác thông tin nên cần kiểm chứng.',
    },
  ],
};

function makeSub(
  overrides: Partial<AnswerSubmission> & Pick<AnswerSubmission, 'groupId' | 'tabletNumber' | 'groupName' | 'questionId' | 'userAnswer' | 'isCorrect' | 'totalPoints'>,
): AnswerSubmission {
  return {
    id: `sub-${overrides.groupId}-${overrides.questionId}`,
    classId: 'LOP-9-5',
    lessonId: 'lesson-live-95',
    lessonTitle: sampleLesson.title,
    competencyId: '1.1',
    basePoints: overrides.isCorrect ? 100 : 0,
    speedBonus: Math.max(0, overrides.totalPoints - (overrides.isCorrect ? 100 : 0)),
    elapsedMs: 5000,
    submittedAt: '2026-12-02T01:00:00.000Z',
    feedbackText: '',
    explanation: '',
    ...overrides,
  };
}

test('getLiveSessionDocId produces Firestore-safe LIVE-<CLASS> IDs', () => {
  assert.equal(getLiveSessionDocId('LOP-9-5'), 'LIVE-LOP-9-5');
  assert.equal(getLiveSessionDocId('Lớp 9/5'), 'LIVE-LOP-9-5');
  assert.match(getLiveSessionDocId('Lớp 7A_AI'), /^[A-Za-z0-9_-]{1,64}$/);
});

test('encodeLiveSessionForPublicDoc and decodeLiveSessionFromPublicDoc round-trip cleanly', () => {
  const session: LiveQuizSession = {
    sessionId: 'live-12345',
    classId: 'LOP-9-5',
    lessonId: 'lesson-live-95',
    lessonTitle: sampleLesson.title,
    hostName: 'Cô Huỳnh Như Ý',
    workspaceId: 'default',
    phase: 'question',
    currentQuestionIndex: 3,
    totalQuestions: 15,
    questionDurationSec: 30,
    questionStartedAt: '2026-12-02T02:00:00.000Z',
    active: true,
    updatedAt: '2026-12-02T02:00:01.000Z',
  };
  const encoded = encodeLiveSessionForPublicDoc(session);
  const decoded = decodeLiveSessionFromPublicDoc({
    id: 'LIVE-LOP-9-5',
    classes: [encoded],
    lessons: [],
  });
  assert.deepEqual(decoded, session);
});

test('buildLiveQuestionStats calculates option breakdown and accuracy accurately', () => {
  const subs: AnswerSubmission[] = [
    makeSub({
      groupId: 'May-01 · Sao Xanh',
      tabletNumber: 1,
      groupName: 'Sao Xanh',
      questionId: 'q1',
      userAnswer: 'Đặt trong dấu ngoặc kép "..."',
      isCorrect: true,
      totalPoints: 145,
      elapsedMs: 3200,
    }),
    makeSub({
      groupId: 'May-02 · Tia Chớp',
      tabletNumber: 2,
      groupName: 'Tia Chớp',
      questionId: 'q1',
      userAnswer: 'Viết hoa toàn bộ',
      isCorrect: false,
      totalPoints: 0,
      elapsedMs: 6100,
    }),
    makeSub({
      groupId: 'May-03 · Hải Âu',
      tabletNumber: 3,
      groupName: 'Hải Âu',
      questionId: 'q1',
      userAnswer: 'Đặt trong dấu ngoặc kép "..."',
      isCorrect: true,
      totalPoints: 130,
      elapsedMs: 5500,
    }),
  ];

  const stats = buildLiveQuestionStats(sampleLesson.questions[0], subs, 'LOP-9-5', 'lesson-live-95');
  assert.equal(stats.totalAnswered, 3);
  assert.equal(stats.correctCount, 2);
  assert.equal(stats.wrongCount, 1);
  assert.equal(stats.accuracyPercent, 67);
  assert.equal(stats.optionStats[0].count, 2);
  assert.equal(stats.optionStats[0].isCorrectOption, true);
  assert.equal(stats.optionStats[1].count, 1);
  assert.equal(stats.optionStats[1].isCorrectOption, false);
  assert.equal(stats.teams[0].groupName, 'Sao Xanh'); // fastest first
});

test('buildLiveCumulativeStandings ranks teams after each question and tracks rank movement deltas', () => {
  const subs: AnswerSubmission[] = [
    // Q1: Sao Xanh #1 (145), Hải Âu #2 (120), Tia Chớp #3 (0)
    makeSub({
      groupId: 'May-01 · Sao Xanh',
      tabletNumber: 1,
      groupName: 'Sao Xanh',
      questionId: 'q1',
      userAnswer: 'Đặt trong dấu ngoặc kép "..."',
      isCorrect: true,
      totalPoints: 145,
    }),
    makeSub({
      groupId: 'May-03 · Hải Âu',
      tabletNumber: 3,
      groupName: 'Hải Âu',
      questionId: 'q1',
      userAnswer: 'Đặt trong dấu ngoặc kép "..."',
      isCorrect: true,
      totalPoints: 120,
    }),
    makeSub({
      groupId: 'May-02 · Tia Chớp',
      tabletNumber: 2,
      groupName: 'Tia Chớp',
      questionId: 'q1',
      userAnswer: 'Viết hoa toàn bộ',
      isCorrect: false,
      totalPoints: 0,
    }),
    // Q2: Hải Âu gets 140 -> total 260 (#1, climbed +1!); Tia Chớp gets 150 -> total 150 (#2, climbed +1!); Sao Xanh misses -> 145 (#3, dropped -2!)
    makeSub({
      groupId: 'May-01 · Sao Xanh',
      tabletNumber: 1,
      groupName: 'Sao Xanh',
      questionId: 'q2',
      userAnswer: 'Đúng',
      isCorrect: false,
      totalPoints: 0,
    }),
    makeSub({
      groupId: 'May-03 · Hải Âu',
      tabletNumber: 3,
      groupName: 'Hải Âu',
      questionId: 'q2',
      userAnswer: 'Sai',
      isCorrect: true,
      totalPoints: 140,
    }),
    makeSub({
      groupId: 'May-02 · Tia Chớp',
      tabletNumber: 2,
      groupName: 'Tia Chớp',
      questionId: 'q2',
      userAnswer: 'Sai',
      isCorrect: true,
      totalPoints: 150,
    }),
  ];

  // After Q1 (index 0)
  const afterQ1 = buildLiveCumulativeStandings(sampleLesson, subs, 'LOP-9-5', 0);
  assert.deepEqual(
    afterQ1.map((r) => [r.rank, r.groupName, r.totalScore]),
    [
      [1, 'Sao Xanh', 145],
      [2, 'Hải Âu', 120],
      [3, 'Tia Chớp', 0],
    ],
  );

  // After Q2 (index 1)
  const afterQ2 = buildLiveCumulativeStandings(sampleLesson, subs, 'LOP-9-5', 1);
  assert.deepEqual(
    afterQ2.map((r) => [r.rank, r.groupName, r.totalScore, r.lastQuestionPoints, r.rankDelta]),
    [
      [1, 'Hải Âu', 260, 140, 1],
      [2, 'Tia Chớp', 150, 150, 1],
      [3, 'Sao Xanh', 145, 0, -2],
    ],
  );
});

test('encodeLiveSessionForPublicDoc & decodeLiveSessionFromPublicDoc preserve -10s reductions (down to 1s/5s) and +10s bonuses identically for student tablets', () => {
  for (const dur of [1, 5, 20, 40, 180]) {
    const encoded = encodeLiveSessionForPublicDoc({
      sessionId: 'live-sync-test',
      classId: 'LOP-9-5',
      lessonId: 'lesson-live-1',
      lessonTitle: 'Bài test đồng bộ giờ',
      hostName: 'GV',
      workspaceId: 'default',
      phase: 'question',
      currentQuestionIndex: 0,
      totalQuestions: 2,
      questionDurationSec: dur,
      questionStartedAt: '2026-12-07T08:00:00.000Z',
      active: true,
      updatedAt: '2026-12-07T08:00:05.000Z',
    });
    const decoded = decodeLiveSessionFromPublicDoc({ classes: [encoded] });
    assert.ok(decoded);
    assert.equal(decoded.questionDurationSec, dur);
  }
});

test('encodeLiveSessionForPublicDoc & decodeLiveSessionFromPublicDoc preserve compact Top-10 standingsSummary for zero-read student leaderboards', () => {
  const standingsSummary = Array.from({ length: 12 }, (_, idx) => ({
    groupId: `May-${String(idx + 1).padStart(2, '0')} · Nhóm ${idx + 1}`,
    groupName: `Nhóm ${idx + 1}`,
    tabletNumber: idx + 1,
    rank: idx + 1,
    totalScore: 500 - idx * 30,
    correctCount: 5 - Math.floor(idx / 3),
    answeredCount: 5,
    lastQuestionPoints: idx % 2 === 0 ? 120 : 0,
    lastQuestionCorrect: idx % 2 === 0,
    rankDelta: idx === 0 ? 2 : idx === 1 ? -1 : 0,
  }));

  const encoded = encodeLiveSessionForPublicDoc({
    sessionId: 'live-standings-test',
    classId: 'LOP-9-5',
    lessonId: 'lesson-live-1',
    lessonTitle: 'Bài test BXH nhúng',
    hostName: 'GV',
    workspaceId: 'default',
    phase: 'leaderboard',
    currentQuestionIndex: 4,
    totalQuestions: 10,
    questionDurationSec: 30,
    questionStartedAt: '2026-12-07T08:00:00.000Z',
    active: true,
    updatedAt: '2026-12-07T08:05:00.000Z',
    standingsSummary,
  });

  const decoded = decodeLiveSessionFromPublicDoc({ classes: [encoded] });
  assert.ok(decoded);
  assert.ok(Array.isArray(decoded.standingsSummary));
  assert.equal(decoded.standingsSummary.length, 10);
  assert.deepEqual(decoded.standingsSummary[0], standingsSummary[0]);
  assert.deepEqual(decoded.standingsSummary[9], standingsSummary[9]);
});

test('createReverseOrderedLiveSessionId & buildOfficialLiveCreditId sort newest-first ahead of legacy IDs so limit(300) never truncates active lessons', async () => {
  const { buildLiveSessionSubmissionId, createReverseOrderedLiveSessionId } = await import('./liveSession');
  const { buildOfficialLiveCreditId } = await import('../utils/livePointsCommit');

  const olderSess = createReverseOrderedLiveSessionId(1765700000000);
  const newerSess = createReverseOrderedLiveSessionId(1765703600000);
  const legacySubId = buildLiveSessionSubmissionId('live-1765700000000', 1, 'q1');
  const olderSubId = buildLiveSessionSubmissionId(olderSess, 10, 'q25');
  const newerSubId = buildLiveSessionSubmissionId(newerSess, 10, 'q25');

  // Newer session MUST sort lexicographically BEFORE older session and BEFORE legacy `live--live-...`!
  assert.ok(newerSubId < olderSubId, `Expected ${newerSubId} < ${olderSubId}`);
  assert.ok(olderSubId < legacySubId, `Expected ${olderSubId} < ${legacySubId}`);

  // Official credit IDs with sessionSalt stay <= 80 chars, preserve questionId, start with sub-live-0, and differ across Phiên mới (always Firestore create!)
  const offOlder = buildOfficialLiveCreditId('LOP-8A', 10, 'lesson-very-long-identifier-8-3', 'q25', olderSess);
  const offNewer = buildOfficialLiveCreditId('LOP-8A', 10, 'lesson-very-long-identifier-8-3', 'q25', newerSess);
  assert.ok(offNewer.length <= 80);
  assert.ok(offNewer.startsWith('sub-live-0'));
  assert.ok(offNewer.endsWith('-q25'));
  assert.notEqual(offOlder, offNewer);
  assert.ok(offNewer < offOlder);
});



