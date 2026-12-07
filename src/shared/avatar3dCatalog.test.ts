import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyAssessmentOutcomesDetailed,
  buildPublicLearnerHonorList,
  mergeLearnerProfiles,
} from './assessmentEngine';
import {
  packProgressionIntoMastery,
  unpackProgressionFromRawMastery,
} from './assessmentProgression';
import {
  AVATAR_3D_ITEMS,
  checkAvatarItemEligibility,
  computeEarnedLevelBadges,
  DEFAULT_AVATAR_3D_CONFIG,
  encodeAvatar3DPhotoMarker,
  equipAvatarConfigOnProfile,
  getAvailableAvatarPoints,
  LEVEL_MILESTONE_BADGES,
  parseAvatar3DPhotoMarker,
  unlockAvatarItemOnProfile,
} from './avatar3dCatalog';
import { LearnerProfile } from './types';

function makeLearner(overrides: Partial<LearnerProfile> = {}): LearnerProfile {
  return {
    uid: 'uid-learner-test',
    authType: 'google',
    email: 'hs@school.edu.vn',
    fullName: 'Nguyễn Minh Khôi',
    className: '6A',
    schoolName: 'THCS Nguyễn Du',
    gradeBand: 'middle',
    role: 'student',
    profileCompleted: true,
    currentLevel: 1,
    totalXp: 0,
    bestCombo: 0,
    totalExercisesDone: 0,
    totalCorrect: 0,
    masteryByCompetency: {},
    activeDaysCount: 0,
    streakDays: 0,
    bestStreakDays: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastActiveAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Automatic Level Milestone Badges (L1–L6)', () => {
  it('issues zero badges before any exercise is done at Level 1', () => {
    const res = computeEarnedLevelBadges(makeLearner({ currentLevel: 1, totalExercisesDone: 0 }));
    assert.equal(res.badges.length, 0);
    assert.equal(res.newlyEarned.length, 0);
    assert.equal(res.highestBadge, null);
  });

  it('automatically issues L1..L4 badges when reaching Level 4 and never duplicates existing ones', () => {
    const first = computeEarnedLevelBadges(
      makeLearner({ currentLevel: 2, totalExercisesDone: 10 }),
      '2026-02-01T08:00:00.000Z',
    );
    assert.deepEqual(
      first.badges.map((b) => b.level),
      [1, 2],
    );
    assert.equal(first.newlyEarned.length, 2);

    // Later reaching Level 4 preserves original L1-L2 earnedAt and only marks L3-L4 as newlyEarned
    const second = computeEarnedLevelBadges(
      makeLearner({
        currentLevel: 4,
        totalExercisesDone: 50,
        earnedLevelBadges: first.badges,
      }),
      '2026-02-10T08:00:00.000Z',
    );
    assert.deepEqual(
      second.badges.map((b) => b.level),
      [1, 2, 3, 4],
    );
    assert.equal(second.badges[0].earnedAt, '2026-02-01T08:00:00.000Z');
    assert.deepEqual(
      second.newlyEarned.map((b) => b.level),
      [3, 4],
    );
    assert.equal(second.highestBadge?.level, 4);
    assert.equal(LEVEL_MILESTONE_BADGES.length, 6);
  });

  it('automatically awards L1 badge inside applyAssessmentOutcomesDetailed on first exercise', () => {
    const initial = makeLearner();
    const result = applyAssessmentOutcomesDetailed(
      initial,
      [
        {
          exerciseId: 'ex-1.1-l1',
          competencyId: '1.1',
          level: 1,
          type: 'scenario_choice',
          isCorrect: true,
          xpEarned: 35,
        },
      ],
      1,
      { mode: 'diagnostic', dateKey: '2026-03-01' },
    );
    assert.equal(result.newlyEarnedLevelBadges.length, 1);
    assert.equal(result.newlyEarnedLevelBadges[0].level, 1);
    assert.equal(result.profile.earnedLevelBadges?.length, 1);
  });
});

describe('3D Character Avatar Catalog & High-Requirement XP Costume Shop', () => {
  it('enforces high Level, Total XP, Active Days, and Available XP gates', () => {
    // Student with 1,500 XP but only 1 active day cannot unlock Rare outfit requiring 2 days & L2
    const rushed = makeLearner({
      currentLevel: 1,
      totalXp: 1500,
      totalExercisesDone: 20,
      activeDaysCount: 1,
    });
    const elig = checkAvatarItemEligibility(rushed, 'outfit_explorer');
    assert.ok(elig);
    assert.equal(elig.canPurchase, false);
    assert.equal(elig.meetsLevel, false);
    assert.equal(elig.meetsActiveDays, false);

    // Mythic Ambassador Armor requires L6, 18,000 XP, 18 days, 14,000 cost
    const l5Student = makeLearner({
      currentLevel: 5,
      totalXp: 20000,
      totalExercisesDone: 200,
      activeDaysCount: 15,
    });
    const mythicAttempt = unlockAvatarItemOnProfile(l5Student, 'outfit_ambassador_armor');
    assert.equal(mythicAttempt.ok, false);
    assert.ok(mythicAttempt.errorVi && mythicAttempt.errorVi.includes('Cấp 6'));

    // Total catalog cost is high (> 75,000 XP) so students cannot max everything quickly
    const totalShopCost = AVATAR_3D_ITEMS.reduce((sum, item) => sum + item.xpCost, 0);
    assert.ok(totalShopCost >= 75000);
  });

  it('exchanging XP for a 3D costume deducts ONLY avatarPointsSpent and NEVER reduces totalXp or currentLevel', () => {
    const eligible = makeLearner({
      currentLevel: 2,
      totalXp: 1500,
      totalExercisesDone: 35,
      activeDaysCount: 3,
    });
    assert.equal(getAvailableAvatarPoints(eligible), 1500);

    const buy = unlockAvatarItemOnProfile(eligible, 'outfit_explorer', true);
    assert.equal(buy.ok, true);
    assert.equal(buy.profile.totalXp, 1500); // Total XP untouched!
    assert.equal(buy.profile.currentLevel, 2); // Level untouched!
    assert.equal(buy.profile.avatarPointsSpent, 900);
    assert.equal(getAvailableAvatarPoints(buy.profile), 600);
    assert.equal(buy.profile.avatarConfig?.outfitId, 'outfit_explorer');
    assert.ok(buy.profile.unlockedAvatarIds?.includes('outfit_explorer'));

    // Cannot buy a second 800 XP item with only 600 available points left!
    const secondBuy = unlockAvatarItemOnProfile(buy.profile, 'head_headphones', true);
    assert.equal(secondBuy.ok, false);
  });

  it('rejects equipping unowned items and encodes/decodes avatar3d photoUrl marker cleanly', () => {
    const starter = makeLearner({ currentLevel: 1, totalXp: 100 });
    const badEquip = equipAvatarConfigOnProfile(starter, { baseId: 'mecha_dragon' });
    assert.equal(badEquip.ok, false);

    const goodEquip = equipAvatarConfigOnProfile(starter, {
      ...DEFAULT_AVATAR_3D_CONFIG,
      useAsProfileAvatar: true,
    });
    assert.equal(goodEquip.ok, true);

    const marker = encodeAvatar3DPhotoMarker(goodEquip.profile.avatarConfig!);
    assert.ok(marker.startsWith('avatar3d:'));
    assert.ok(marker.length <= 140);
    const decoded = parseAvatar3DPhotoMarker(marker);
    assert.deepEqual(decoded, {
      ...DEFAULT_AVATAR_3D_CONFIG,
      useAsProfileAvatar: true,
    });
  });

  it('packs & unpacks badges and 3D avatar inside masteryByCompetency.__progression and merges across devices', () => {
    const deviceA = makeLearner({
      currentLevel: 4,
      totalXp: 6500,
      totalExercisesDone: 100,
      activeDaysCount: 8,
      earnedLevelBadges: [
        { level: 1, earnedAt: '2026-01-02T00:00:00.000Z' },
        { level: 2, earnedAt: '2026-01-04T00:00:00.000Z' },
      ],
      unlockedAvatarIds: ['edubot_classic', 'outfit_student', 'outfit_explorer'],
      avatarPointsSpent: 900,
      avatarConfig: {
        baseId: 'edubot_classic',
        outfitId: 'outfit_explorer',
        headgearId: 'head_none',
        auraId: 'aura_none',
        companionId: 'pet_none',
        useAsProfileAvatar: true,
      },
      updatedAt: '2026-03-01T10:00:00.000Z',
    });

    const packed = packProgressionIntoMastery(deviceA, {});
    const unpacked = unpackProgressionFromRawMastery(packed);
    assert.equal(unpacked.avatarPointsSpent, 900);
    assert.equal(unpacked.avatarConfig?.outfitId, 'outfit_explorer');
    assert.ok(unpacked.unlockedAvatarIds?.includes('outfit_explorer'));
    assert.equal(unpacked.earnedLevelBadges?.length, 2);

    const deviceB = makeLearner({
      currentLevel: 4,
      totalXp: 7000,
      totalExercisesDone: 110,
      activeDaysCount: 9,
      unlockedAvatarIds: ['edubot_classic', 'head_headphones'],
      avatarPointsSpent: 1700,
      avatarConfig: {
        baseId: 'edubot_classic',
        outfitId: 'outfit_explorer',
        headgearId: 'head_headphones',
        auraId: 'aura_none',
        companionId: 'pet_none',
        useAsProfileAvatar: true,
      },
      updatedAt: '2026-03-02T10:00:00.000Z',
    });

    const merged = mergeLearnerProfiles(deviceA, deviceB);
    assert.ok(merged.unlockedAvatarIds?.includes('outfit_explorer'));
    assert.ok(merged.unlockedAvatarIds?.includes('head_headphones'));
    assert.equal(merged.avatarPointsSpent, 1700);
    assert.equal(merged.avatarConfig?.headgearId, 'head_headphones');
    assert.equal(merged.earnedLevelBadges?.length, 4); // Auto-backfilled L1..L4!

    const honor = buildPublicLearnerHonorList([merged], []);
    assert.equal(honor.length, 1);
    assert.equal(honor[0].avatarConfig?.headgearId, 'head_headphones');
    assert.equal(honor[0].earnedLevelBadgesCount, 4);
    assert.equal(honor[0].latestBadgeTitle, 'Huy hiệu Chuyên Gia Số Toàn Diện');
  });
});
