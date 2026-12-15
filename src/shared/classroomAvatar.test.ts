import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkClassroomItemEligibility,
  ClassroomAvatarStorageLike,
  computeAllClassroomGroupPoints,
  equipClassroomAvatarConfig,
  extractTabletNumberFromGroupId,
  getClassroomGroupAvailablePoints,
  getClassroomGroupAvatarKey,
  getClassroomItemCost,
  loadClassroomGroupWallet,
  resetClassroomGroupAvatar,
  resolveClassroomGroupAvatar,
  syncClassroomGroupWalletsFromSubmissions,
  unlockClassroomAvatarItem,
} from './classroomAvatar';
import { AnswerSubmission } from './types';

function createMemoryStorage(): ClassroomAvatarStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

function makeSub(
  classId: string,
  tabletNumber: number,
  groupId: string,
  lessonId: string,
  questionId: string,
  totalPoints: number,
): AnswerSubmission {
  return {
    id: `${classId}-${tabletNumber}-${lessonId}-${questionId}-${totalPoints}`,
    classId,
    groupId,
    tabletNumber,
    groupName: groupId,
    lessonId,
    lessonTitle: lessonId,
    questionId,
    competencyId: '1.1',
    userAnswer: 'A',
    isCorrect: totalPoints > 0,
    basePoints: totalPoints > 0 ? 100 : 0,
    speedBonus: Math.max(0, totalPoints - 100),
    totalPoints,
    elapsedMs: 5000,
    submittedAt: '2026-12-07T08:00:00.000Z',
    feedbackText: 'OK',
    explanation: '',
    syncedFromOffline: false,
  };
}

test('computeAllClassroomGroupPoints aggregates points per Class+Tablet without double-counting the same question', () => {
  const subs: AnswerSubmission[] = [
    makeSub('LOP-9-6', 5, 'Máy-05 · Nhóm 5', 'lesson-1', 'q1', 150),
    makeSub('LOP-9-6', 5, 'Máy-05 · Nhóm 5', 'lesson-1', 'q1', 130), // lower duplicate -> keep 150
    makeSub('LOP-9-6', 5, 'Máy-05 · Nhóm 5', 'lesson-1', 'q2', 140),
    makeSub('LOP-9-6', 5, 'Máy-05 · Nhóm 5', 'lesson-2', 'q1', 160),
    makeSub('LOP-9-6', 3, 'Máy-03 · Teke Teke', 'lesson-1', 'q1', 120),
    makeSub('LOP-8A', 5, 'Máy-05 · Sao Xanh', 'lesson-1', 'q1', 145),
  ];

  const totals = computeAllClassroomGroupPoints(subs);
  assert.equal(totals[getClassroomGroupAvatarKey('LOP-9-6', 5)], 450);
  assert.equal(totals[getClassroomGroupAvatarKey('LOP-9-6', 3)], 120);
  assert.equal(totals[getClassroomGroupAvatarKey('LOP-8A', 5)], 145);
});

test('Classroom wallet unlocks 3D avatars & outfits purely by class points with ZERO day-streak gate and preserves totalEarnedPoints', () => {
  const storage = createMemoryStorage();

  // Group Máy-05 in LOP-9-6 has 2,238 earned points (like real class after 2 weekly lessons!)
  const wallet0 = loadClassroomGroupWallet('LOP-9-6', 5, 2238, storage);
  assert.equal(wallet0.totalEarnedPoints, 2238);
  assert.equal(getClassroomGroupAvailablePoints(wallet0), 2238);

  // Immediately eligible for Cyber Fox (2,200 pts) with ZERO active-day streak required!
  const foxCheck = checkClassroomItemEligibility(wallet0, 'cyber_fox');
  assert.ok(foxCheck);
  assert.equal(foxCheck.cost, 2200);
  assert.equal(foxCheck.canUnlock, true);
  assert.equal(foxCheck.missingPoints, 0);

  // Redeem Cyber Fox -> auto-equips, spends 2,200 pts, leaves 38 available pts, keeps totalEarnedPoints = 2,238
  const redeemed = unlockClassroomAvatarItem('LOP-9-6', 5, 'cyber_fox', true, 2238, storage);
  assert.equal(redeemed.ok, true);
  assert.equal(redeemed.wallet.totalEarnedPoints, 2238);
  assert.equal(redeemed.wallet.spentPoints, 2200);
  assert.equal(getClassroomGroupAvailablePoints(redeemed.wallet), 38);
  assert.equal(redeemed.wallet.equipped.baseId, 'cyber_fox');
  assert.equal(resolveClassroomGroupAvatar('LOP-9-6', 5, null, storage).baseId, 'cyber_fox');

  // Cannot redeem Headphones (400 pts) with only 38 pts left
  const denied = unlockClassroomAvatarItem('LOP-9-6', 5, 'head_headphones', true, 2238, storage);
  assert.equal(denied.ok, false);
  assert.match(denied.error || '', /362/);

  // Cannot cheat-equip locked Mecha Dragon
  const cheatTry = equipClassroomAvatarConfig(
    'LOP-9-6',
    5,
    { baseId: 'mecha_dragon' },
    2238,
    storage,
  );
  assert.equal(cheatTry.equipped.baseId, 'edubot_classic');

  // Different class same tablet (LOP-8A · Máy-05) stays strictly isolated with 0 pts
  const otherClassWallet = loadClassroomGroupWallet('LOP-8A', 5, 0, storage);
  assert.equal(otherClassWallet.totalEarnedPoints, 0);
  assert.equal(otherClassWallet.unlockedIds.includes('cyber_fox'), false);

  // Resetting avatar keeps unlocked items & points intact, just equips starter look
  const resetLook = resetClassroomGroupAvatar('LOP-9-6', 5, storage);
  assert.equal(resetLook.baseId, 'edubot_classic');
  const afterReset = loadClassroomGroupWallet('LOP-9-6', 5, 0, storage);
  assert.equal(afterReset.totalEarnedPoints, 2238);
  assert.equal(afterReset.unlockedIds.includes('cyber_fox'), true);
});

test('syncClassroomGroupWalletsFromSubmissions preserves high-water earned points even if submissions are later cleared', () => {
  const storage = createMemoryStorage();
  const subs = [
    makeSub('LOP-9-6', 4, 'Máy-04 · Nhóm 4', 'lesson-1', 'q1', 150),
    makeSub('LOP-9-6', 4, 'Máy-04 · Nhóm 4', 'lesson-1', 'q2', 160),
    makeSub('LOP-9-6', 4, 'Máy-04 · Nhóm 4', 'lesson-1', 'q3', 164),
  ];
  const synced = syncClassroomGroupWalletsFromSubmissions(subs, storage);
  assert.equal(synced[getClassroomGroupAvatarKey('LOP-9-6', 4)], 474);

  // Later, teacher resets that lesson (0 submissions) -> group's saved reward points (474) are STILL preserved!
  const afterEmptySync = syncClassroomGroupWalletsFromSubmissions([], storage);
  assert.equal(afterEmptySync[getClassroomGroupAvatarKey('LOP-9-6', 4)], 474);
  const wallet = loadClassroomGroupWallet('LOP-9-6', 4, 0, storage);
  assert.equal(wallet.totalEarnedPoints, 474);
  assert.equal(getClassroomItemCost('head_headphones'), 400);
  assert.equal(checkClassroomItemEligibility(wallet, 'head_headphones')?.canUnlock, true);
});

test('extractTabletNumberFromGroupId parses tablet numbers and canonical T01..T10 slot keys cleanly', () => {
  assert.equal(extractTabletNumberFromGroupId('Máy-01 · NHÓM 1'), 1);
  assert.equal(extractTabletNumberFromGroupId('Máy-10 · Nhóm 10 ko mắc củi'), 10);
  assert.equal(extractTabletNumberFromGroupId('Tab 07 · Đại Dương'), 7);
  assert.equal(extractTabletNumberFromGroupId('T01'), 1);
  assert.equal(extractTabletNumberFromGroupId('T04'), 4);
  assert.equal(extractTabletNumberFromGroupId('T10'), 10);
});

test('buildClassTabletProgressSummary computes exact Avatar 3D points and per-lesson progress per tablet with Live-over-Self-Paced priority', async () => {
  const { buildClassTabletProgressSummary } = await import('./scoring');
  const subs: AnswerSubmission[] = [
    { ...makeSub('LOP-8A', 1, 'Máy-01 · Nhóm 1', 'les-8-2', 'q1', 100), id: 'sub-old-1', submittedAt: '2026-12-10T01:00:00.000Z' },
    { ...makeSub('LOP-8A', 1, 'Máy-01 · Nhóm 1', 'les-8-2', 'q1', 150), id: 'sub-live-LOP-8A-t01-les-8-2-q1', submittedAt: '2026-12-10T02:00:00.000Z' },
    { ...makeSub('LOP-8A', 1, 'Máy-01 · Nhóm 1', 'les-8-3', 'q1', 145), id: 'sub-live-LOP-8A-t01-les-8-3-q1', submittedAt: '2026-12-10T03:00:00.000Z' },
    { ...makeSub('LOP-8A', 4, 'Máy-04 · Robot Nhí', 'les-8-3', 'q1', 150), id: 'sub-live-LOP-8A-t04-les-8-3-q1', submittedAt: '2026-12-10T03:00:00.000Z' },
  ];
  const summary = buildClassTabletProgressSummary('LOP-8A', subs);
  assert.equal(summary.T01?.totalPoints, 295);
  assert.deepEqual(summary.T01?.lessons?.['les-8-2']?.answeredQuestionIds, ['q1']);
  assert.equal(summary.T01?.lessons?.['les-8-2']?.totalPoints, 150);
  assert.equal(summary.T01?.lessons?.['les-8-3']?.totalPoints, 145);
  assert.equal(summary.T04?.totalPoints, 150);
});
