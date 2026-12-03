import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTenGroupQuestionBreakdown,
  buildTenGroupStandings,
  buildTenGroupSubmissionId,
  decodeTenGroupArenaFromPublicDoc,
  encodeTenGroupArenaForPublicDoc,
  getRotationMemberIndex,
  getStageInfo,
  getTenGroupArenaDocId,
  parseTenGroupSubmissionMetaFromId,
  TenGroupArenaRoundSubmission,
  TenGroupArenaState,
} from './tenGroupArena';
import { Lesson } from './types';

const sampleLesson: Lesson = {
  id: 'lesson-arena-95',
  title: 'Bảo vệ dữ liệu & Giao tiếp số',
  topic: 'Công dân số 9',
  sourceFileName: 'bai9.txt',
  summary: 'Bài học dùng ở chế độ chỉ đọc cho Đấu Trường 10 Nhóm',
  assignedClassIds: ['LOP-9-5'],
  createdAt: '2026-12-01T00:00:00.000Z',
  questions: [
    {
      id: 'q1',
      type: 'multiple_choice',
      questionText: 'Mật khẩu mạnh cần có gì?',
      options: ['Chữ hoa, thường, số, ký tự đặc biệt', 'Ngày sinh', '123456'],
      aiSearchKeywordHint: 'mật khẩu mạnh',
      correctAnswer: 'Chữ hoa, thường, số, ký tự đặc biệt',
      competencyId: '4.1',
      explanation: 'Mật khẩu mạnh cần kết hợp nhiều loại ký tự.',
    },
    {
      id: 'q2',
      type: 'true_false',
      questionText: 'Nên kiểm chứng thông tin từ AI trước khi chia sẻ.',
      options: ['Đúng', 'Sai'],
      aiSearchKeywordHint: 'kiểm chứng AI',
      correctAnswer: 'Đúng',
      competencyId: '1.2',
      explanation: 'AI có thể sai sót nên cần đối chiếu nguồn tin cậy.',
    },
    {
      id: 'q3',
      type: 'fill_blank',
      questionText: 'Xác thực 2 bước còn gọi tắt là ___',
      aiSearchKeywordHint: '2FA',
      correctAnswer: '2FA',
      competencyId: '4.1',
      explanation: '2FA giúp bảo vệ tài khoản an toàn hơn.',
    },
  ],
};

function makeArena(overrides: Partial<TenGroupArenaState> = {}): TenGroupArenaState {
  return {
    arenaId: 'arena10-test-1',
    classId: 'LOP-9-5',
    lessonId: 'lesson-arena-95',
    lessonTitle: sampleLesson.title,
    hostName: 'Cô Huỳnh Như Ý',
    workspaceId: 'ARENA10-LOP-9-5',
    phase: 'playing',
    currentQuestionIndex: 0,
    totalQuestions: 3,
    stageSize: 1,
    questionDurationSec: 25,
    questionStartedAt: '2026-12-03T01:00:00.000Z',
    resetVersionByTablet: {},
    active: true,
    updatedAt: '2026-12-03T01:00:00.000Z',
    ...overrides,
  };
}

function makeArenaSub(
  overrides: Partial<TenGroupArenaRoundSubmission> &
    Pick<
      TenGroupArenaRoundSubmission,
      'tabletNumber' | 'groupId' | 'groupName' | 'questionId' | 'userAnswer' | 'isCorrect' | 'totalPoints'
    >,
): TenGroupArenaRoundSubmission {
  const arenaId = overrides.arenaId ?? 'arena10-test-1';
  const ver = overrides.tabletResetVersion ?? 0;
  return {
    id: buildTenGroupSubmissionId(arenaId, overrides.tabletNumber, ver, overrides.questionId),
    arenaId,
    classId: 'LOP-9-5',
    tabletResetVersion: ver,
    lessonId: 'lesson-arena-95',
    lessonTitle: sampleLesson.title,
    competencyId: '4.1',
    basePoints: overrides.isCorrect ? 100 : 0,
    speedBonus: Math.max(0, overrides.totalPoints - (overrides.isCorrect ? 100 : 0)),
    elapsedMs: 4200,
    submittedAt: '2026-12-03T01:00:05.000Z',
    feedbackText: '',
    explanation: '',
    ...overrides,
  };
}

test('getTenGroupArenaDocId creates isolated ARENA10-<CLASS> IDs separate from LIVE- and default', () => {
  assert.equal(getTenGroupArenaDocId('LOP-9-5'), 'ARENA10-LOP-9-5');
  assert.equal(getTenGroupArenaDocId('Lớp 9/5'), 'ARENA10-LOP-9-5');
  assert.notEqual(getTenGroupArenaDocId('LOP-9-5'), 'LIVE-LOP-9-5');
});

test('encodeTenGroupArenaForPublicDoc and decodeTenGroupArenaFromPublicDoc preserve resetVersionByTablet and stageSize', () => {
  const state = makeArena({
    stageSize: 3,
    resetVersionByTablet: { '3': 2, '7': 1 },
  });
  const encoded = encodeTenGroupArenaForPublicDoc(state);
  const decoded = decodeTenGroupArenaFromPublicDoc({
    id: 'ARENA10-LOP-9-5',
    classes: [encoded],
    lessons: [],
  });
  assert.deepEqual(decoded, state);
});

test('buildTenGroupSubmissionId and parseTenGroupSubmissionMetaFromId round-trip cleanly', () => {
  const id = buildTenGroupSubmissionId('arena10-abc', 4, 2, 'q-15');
  const parsed = parseTenGroupSubmissionMetaFromId(id);
  assert.deepEqual(parsed, {
    arenaPrefix: 'arena10-abc',
    tabletNumber: 4,
    tabletResetVersion: 2,
  });
});

test('getRotationMemberIndex and getStageInfo calculate teammate rotation and short stages accurately', () => {
  assert.equal(getRotationMemberIndex(0, 4), 1);
  assert.equal(getRotationMemberIndex(1, 4), 2);
  assert.equal(getRotationMemberIndex(4, 4), 1);
  const stage = getStageInfo(2, 15, 3);
  assert.equal(stage.stageNumber, 1);
  assert.equal(stage.totalStages, 5);
  assert.equal(stage.isEndOfStage, true);
});

test('buildTenGroupQuestionBreakdown tracks 10 tablet slots and honors per-tablet reset without affecting other tablets', () => {
  const arenaBeforeReset = makeArena();
  const subs: TenGroupArenaRoundSubmission[] = [
    makeArenaSub({
      tabletNumber: 1,
      groupId: 'May-01 · Sao Xanh',
      groupName: 'Sao Xanh',
      questionId: 'q1',
      userAnswer: 'Chữ hoa, thường, số, ký tự đặc biệt',
      isCorrect: true,
      totalPoints: 145,
    }),
    makeArenaSub({
      tabletNumber: 3,
      groupId: 'May-03 · Hải Âu',
      groupName: 'Hải Âu',
      questionId: 'q1',
      userAnswer: '123456',
      isCorrect: false,
      totalPoints: 0,
    }),
  ];

  const b1 = buildTenGroupQuestionBreakdown(sampleLesson.questions[0], arenaBeforeReset, subs);
  assert.equal(b1.tabletSlots.length, 10);
  assert.equal(b1.totalAnswered, 2);
  assert.equal(b1.correctCount, 1);
  assert.equal(b1.tabletSlots[2].answered, true); // Tablet 3

  // Teacher resets ONLY Tablet #3 (version 0 -> 1): Tablet #1 remains intact, Tablet #3 unlocks!
  const arenaAfterResetT3 = makeArena({ resetVersionByTablet: { '3': 1 } });
  const b2 = buildTenGroupQuestionBreakdown(sampleLesson.questions[0], arenaAfterResetT3, subs);
  assert.equal(b2.totalAnswered, 1);
  assert.equal(b2.tabletSlots[0].answered, true); // Tablet 1 untouched
  assert.equal(b2.tabletSlots[2].answered, false); // Tablet 3 reset cleanly
});

test('buildTenGroupStandings computes cumulative rank, speed bonus totals, and rank deltas after each question', () => {
  const arena = makeArena({ currentQuestionIndex: 1 });
  const subs: TenGroupArenaRoundSubmission[] = [
    // Q1: T1=145 (#1), T2=120 (#2)
    makeArenaSub({
      tabletNumber: 1,
      groupId: 'May-01 · Sao Xanh',
      groupName: 'Sao Xanh',
      questionId: 'q1',
      userAnswer: 'Chữ hoa, thường, số, ký tự đặc biệt',
      isCorrect: true,
      totalPoints: 145,
    }),
    makeArenaSub({
      tabletNumber: 2,
      groupId: 'May-02 · Tia Chớp',
      groupName: 'Tia Chớp',
      questionId: 'q1',
      userAnswer: 'Chữ hoa, thường, số, ký tự đặc biệt',
      isCorrect: true,
      totalPoints: 120,
    }),
    // Q2: T2 scores 150 -> 270 (#1, +1), T1 scores 0 -> 145 (#2, -1)
    makeArenaSub({
      tabletNumber: 1,
      groupId: 'May-01 · Sao Xanh',
      groupName: 'Sao Xanh',
      questionId: 'q2',
      userAnswer: 'Sai',
      isCorrect: false,
      totalPoints: 0,
    }),
    makeArenaSub({
      tabletNumber: 2,
      groupId: 'May-02 · Tia Chớp',
      groupName: 'Tia Chớp',
      questionId: 'q2',
      userAnswer: 'Đúng',
      isCorrect: true,
      totalPoints: 150,
    }),
  ];

  const standings = buildTenGroupStandings(arena, sampleLesson, subs, 1);
  assert.deepEqual(
    standings.map((r) => [r.rank, r.tabletNumber, r.totalScore, r.speedBonusTotal, r.rankDelta]),
    [
      [1, 2, 270, 70, 1],
      [2, 1, 145, 45, -1],
    ],
  );
});
