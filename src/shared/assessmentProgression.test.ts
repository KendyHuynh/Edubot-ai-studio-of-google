import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSESSMENT_BANK_ALL,
  ASSESSMENT_LEVELS,
  ASSESSMENT_MASTERY_96,
  ASSESSMENT_MASTERY_L5_48,
  ASSESSMENT_MASTERY_L6_48,
} from './assessmentBank';
import {
  applyAssessmentOutcomesDetailed,
  buildDailyChallengeDeck,
  buildMasteryPackDeck,
  computeOverallLevel,
  createEmptyLearnerProfile,
  mergeLearnerProfiles,
  sanitizeMasteryForFirestore,
} from './assessmentEngine';
import {
  computePrestigeAndBadges,
  DAILY_CHALLENGE_BONUS_XP,
  DAILY_XP_CAP,
  getDailyXpStatus,
  getNextLevelRoadmap,
  packProgressionIntoMastery,
  PROGRESSION_META_KEY,
  unpackProgressionFromRawMastery,
} from './assessmentProgression';
import { COMPETENCIES_24 } from './competencies';
import { CompetencyMasteryRecord } from './types';

test('ASSESSMENT_MASTERY_96 provides 96 unique L5-L6 challenges (2 L5 + 2 L6 for every one of the 24 competencies)', () => {
  assert.equal(ASSESSMENT_LEVELS.length, 6);
  assert.equal(ASSESSMENT_MASTERY_L5_48.length, 48);
  assert.equal(ASSESSMENT_MASTERY_L6_48.length, 48);
  assert.equal(ASSESSMENT_MASTERY_96.length, 96);
  assert.equal(ASSESSMENT_BANK_ALL.length, 240);

  const allIds = new Set(ASSESSMENT_BANK_ALL.map((e) => e.id));
  assert.equal(allIds.size, 240);

  for (const comp of COMPETENCIES_24) {
    const l5 = ASSESSMENT_MASTERY_L5_48.filter((e) => e.competencyId === comp.id);
    const l6 = ASSESSMENT_MASTERY_L6_48.filter((e) => e.competencyId === comp.id);
    assert.equal(l5.length, 2, `Missing 2 L5 exercises for competency ${comp.id}`);
    assert.equal(l6.length, 2, `Missing 2 L6 exercises for competency ${comp.id}`);
    for (const ex of l5) {
      assert.equal(ex.tier, 'mastery');
      assert.equal(ex.unlockMinLevel, 4);
    }
    for (const ex of l6) {
      assert.equal(ex.tier, 'mastery');
      assert.equal(ex.unlockMinLevel, 5);
    }
  }
});

test('sustainable L5 and L6 progression requires breadth, high accuracy, and multi-day consistency', () => {
  const masteryL4Full: Record<string, CompetencyMasteryRecord> = {};
  for (const c of COMPETENCIES_24) {
    masteryL4Full[c.id] = {
      competencyId: c.id,
      highestLevel: 4,
      attempts: 4,
      correctCount: 4,
      xp: 200,
      lastPracticedAt: '2026-12-01T00:00:00Z',
    };
  }
  // Reaching L4 in all 24 competencies stays L4 until L5 mastery is earned
  assert.equal(
    computeOverallLevel(masteryL4Full, 10998, {
      totalExercisesDone: 284,
      totalCorrect: 242,
      activeDaysCount: 3,
    }),
    4,
  );

  // Add 12 competencies at L5 across 3 study days with 85% accuracy -> climbs to L5!
  const masteryL5 = { ...masteryL4Full };
  for (let i = 0; i < 12; i++) {
    const id = COMPETENCIES_24[i].id;
    masteryL5[id] = { ...masteryL5[id], highestLevel: 5 };
  }
  // Only 1 active day -> still L4 (prevents 1-day cramming!)
  assert.equal(
    computeOverallLevel(masteryL5, 11500, {
      totalExercisesDone: 100,
      totalCorrect: 85,
      activeDaysCount: 1,
    }),
    4,
  );
  // 3 active days + 85% accuracy -> L5 Thủ lĩnh Số!
  assert.equal(
    computeOverallLevel(masteryL5, 11500, {
      totalExercisesDone: 100,
      totalCorrect: 85,
      activeDaysCount: 3,
    }),
    5,
  );

  // Full 24/24 at L5+ and 16 at L6 across 5 active days with 88% accuracy -> L6 Đại sứ Công dân Số!
  const masteryL6: Record<string, CompetencyMasteryRecord> = {};
  for (let i = 0; i < COMPETENCIES_24.length; i++) {
    const id = COMPETENCIES_24[i].id;
    masteryL6[id] = {
      competencyId: id,
      highestLevel: i < 16 ? 6 : 5,
      attempts: 6,
      correctCount: 5,
      xp: 450,
      lastPracticedAt: '2026-12-03T00:00:00Z',
    };
  }
  assert.equal(
    computeOverallLevel(masteryL6, 15000, {
      totalExercisesDone: 160,
      totalCorrect: 141,
      activeDaysCount: 5,
    }),
    6,
  );
});

test('Daily Challenge deck covers all 6 domains, awards +150 XP once/day, tracks consecutive streaks, and enforces 600 XP daily reward cap', () => {
  let profile = createEmptyLearnerProfile({
    uid: 'u-daily-1',
    authType: 'google',
    fullName: 'Minh Anh',
    className: '7B',
    schoolName: 'THCS Nguyễn Thái Bình',
    gradeBand: 'middle',
  });
  profile = { ...profile, currentLevel: 4 };

  const dailyDeck = buildDailyChallengeDeck(4, {}, '2026-12-01');
  assert.equal(dailyDeck.length, 6);
  const domainsCovered = new Set(dailyDeck.map((ex) => ex.competencyId.split('.')[0]));
  assert.equal(domainsCovered.size, 6);

  // Day 1: complete Daily Challenge -> gets exercise XP + 150 bonus XP + 1-day streak
  const day1Outcomes = dailyDeck.map((ex) => ({
    exerciseId: ex.id,
    competencyId: ex.competencyId,
    level: ex.level,
    type: ex.type,
    isCorrect: true,
    xpEarned: 0,
  }));
  const r1 = applyAssessmentOutcomesDetailed(profile, day1Outcomes, 6, {
    mode: 'daily_challenge',
    dateKey: '2026-12-01',
  });
  assert.equal(r1.dailyBonusXp, DAILY_CHALLENGE_BONUS_XP);
  assert.equal(r1.profile.streakDays, 1);
  assert.equal(r1.profile.activeDaysCount, 1);
  assert.equal(getDailyXpStatus(r1.profile, '2026-12-01').dailyChallengeDone, true);

  // Repeating Daily Challenge on the SAME day gives 0 extra daily bonus
  const r1Repeat = applyAssessmentOutcomesDetailed(r1.profile, day1Outcomes, 6, {
    mode: 'daily_challenge',
    dateKey: '2026-12-01',
  });
  assert.equal(r1Repeat.dailyBonusXp, 0);

  // Grinding 10 fresh L5 exercises on the same day caps regular XP cleanly at DAILY_XP_CAP (600)
  const l5Pack = buildMasteryPackDeck(5, r1Repeat.profile.masteryByCompetency, 10, 'cap-test', 4);
  assert.equal(l5Pack.length, 10);
  const grindRes = applyAssessmentOutcomesDetailed(
    r1Repeat.profile,
    l5Pack.map((ex) => ({
      exerciseId: ex.id,
      competencyId: ex.competencyId,
      level: ex.level,
      type: ex.type,
      isCorrect: true,
      xpEarned: 0,
    })),
    10,
    { mode: 'level_challenge', dateKey: '2026-12-01' },
  );
  assert.equal(grindRes.dailyCapApplied, true);
  assert.equal(grindRes.profile.dailyXpEarned, DAILY_XP_CAP);

  // Day 2: consecutive day extends streak to 2 and resets daily XP cap!
  const day2Deck = buildDailyChallengeDeck(4, grindRes.profile.masteryByCompetency, '2026-12-02');
  const r2 = applyAssessmentOutcomesDetailed(
    grindRes.profile,
    day2Deck.map((ex) => ({
      exerciseId: ex.id,
      competencyId: ex.competencyId,
      level: ex.level,
      type: ex.type,
      isCorrect: true,
      xpEarned: 0,
    })),
    6,
    { mode: 'daily_challenge', dateKey: '2026-12-02' },
  );
  assert.equal(r2.profile.streakDays, 2);
  assert.equal(r2.profile.bestStreakDays, 2);
  assert.equal(r2.profile.activeDaysCount, 2);
  assert.equal(r2.dailyBonusXp, DAILY_CHALLENGE_BONUS_XP);
});

test('Prestige Stars, 6 Domain Badges, Next-Level Roadmap, and Firestore __progression pack/unpack round-trip cleanly', () => {
  const profile = createEmptyLearnerProfile({
    uid: 'u-prestige-1',
    authType: 'google',
    fullName: 'Gia Huy',
    className: '7B',
    schoolName: 'THCS Nguyễn Thái Bình',
    gradeBand: 'middle',
  });
  const mastery: Record<string, CompetencyMasteryRecord> = {};
  for (const c of COMPETENCIES_24) {
    mastery[c.id] = {
      competencyId: c.id,
      highestLevel: 6,
      attempts: 8,
      correctCount: 8,
      xp: 500,
      lastPracticedAt: '2026-12-03T00:00:00Z',
    };
  }
  const masterProfile = {
    ...profile,
    currentLevel: 6 as const,
    totalXp: 12000,
    totalExercisesDone: 200,
    totalCorrect: 184,
    streakDays: 8,
    bestStreakDays: 8,
    activeDaysCount: 10,
    lastStudyDate: '2026-12-03',
    dailyChallengeCompletedDates: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'],
    masteryByCompetency: mastery,
  };

  const prestige = computePrestigeAndBadges(masterProfile);
  assert.equal(prestige.earnedDomainBadgesCount, 6);
  assert.equal(prestige.diamondDomainsCount, 6);
  assert.ok(prestige.stars >= 4);

  const roadmapAtL4 = getNextLevelRoadmap({ ...masterProfile, currentLevel: 4 });
  assert.equal(roadmapAtL4.nextLevel, 5);
  assert.equal(roadmapAtL4.goals.length, 4);

  // Firestore wire round-trip preserves L6, streaks, and strips __progression from sanitized mastery
  const cleanMastery = sanitizeMasteryForFirestore(masterProfile.masteryByCompetency);
  const packed = packProgressionIntoMastery(masterProfile, cleanMastery);
  assert.ok(PROGRESSION_META_KEY in packed);
  const unpacked = unpackProgressionFromRawMastery(packed);
  assert.equal(unpacked.trueLevel, 6);
  assert.equal(unpacked.streakDays, 8);
  assert.equal(unpacked.activeDaysCount, 10);
  assert.equal(unpacked.dailyChallengeCompletedDates?.length, 5);

  const reSanitized = sanitizeMasteryForFirestore(
    packed as unknown as Record<string, CompetencyMasteryRecord>,
  );
  assert.equal(PROGRESSION_META_KEY in reSanitized, false);
  assert.equal(Object.keys(reSanitized).length, 24);
  assert.equal(reSanitized['1.1'].highestLevel, 6);

  // Merge preserves streaks monotonically
  const merged = mergeLearnerProfiles(profile, masterProfile);
  assert.equal(merged.currentLevel, 6);
  assert.equal(merged.streakDays, 8);
  assert.equal(merged.activeDaysCount, 10);
});
