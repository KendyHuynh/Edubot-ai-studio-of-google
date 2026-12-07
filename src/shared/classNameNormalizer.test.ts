import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDuplicateClassSuggestions,
  canonicalizeLearnerClassName,
  getLooseClassSuggestionKey,
  getStrictLearnerClassKey,
} from './classNameNormalizer';
import {
  assignLearnersSchoolClassInStore,
  getLearnerDirectoryFromStore,
  mergeLearnerClassesInStore,
  saveLearnerDirectoryInStore,
} from './learnerStoreOps';
import type { StoreData } from './seedData';
import type { LearnerProfile } from './types';

function makeLearner(
  uid: string,
  fullName: string,
  className: string,
  totalXp = 500,
): LearnerProfile {
  return {
    uid,
    role: 'student',
    authType: 'google',
    email: `${uid}@gmail.com`,
    fullName,
    className,
    schoolName: 'THCS Nguyễn Du',
    gradeBand: 'middle',
    profileCompleted: true,
    totalXp,
    currentLevel: 2,
    totalExercisesDone: 20,
    totalCorrect: 18,
    bestCombo: 5,
    masteryByCompetency: {},
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastActiveAt: '2026-01-01T00:00:00.000Z',
  };
}

test('canonicalizeLearnerClassName normalizes messy prefixes, separators, and case', () => {
  assert.equal(canonicalizeLearnerClassName('9/6'), '9/6');
  assert.equal(canonicalizeLearnerClassName('Lớp 9/6'), '9/6');
  assert.equal(canonicalizeLearnerClassName('LOP_9/6'), '9/6');
  assert.equal(canonicalizeLearnerClassName('Lớp LOP_9/6'), '9/6');
  assert.equal(canonicalizeLearnerClassName('LOP-9-6'), '9/6');
  assert.equal(canonicalizeLearnerClassName('lop 9.6'), '9/6');
  assert.equal(canonicalizeLearnerClassName('LOP-9-8'), '9/8');
  assert.equal(canonicalizeLearnerClassName('LỚP-9A6'), '9A6');
  assert.equal(canonicalizeLearnerClassName('Lớp 7B'), '7B');
  assert.equal(canonicalizeLearnerClassName('8 A1'), '8A1');
  assert.equal(canonicalizeLearnerClassName('Lớp GV'), 'GV');
  assert.equal(canonicalizeLearnerClassName('   '), '');
});

test('strict and loose class keys group exact variants and near-duplicate spellings', () => {
  assert.equal(getStrictLearnerClassKey('9/6'), '9/6');
  assert.equal(getStrictLearnerClassKey('LOP_9/6'), '9/6');
  assert.equal(getStrictLearnerClassKey('LOP-9-6'), '9/6');

  // Loose suggestion key connects "9/6" variants with "LỚP-9A6" for teacher review
  assert.equal(getLooseClassSuggestionKey('9/6'), '9-6');
  assert.equal(getLooseClassSuggestionKey('LOP_9/6'), '9-6');
  assert.equal(getLooseClassSuggestionKey('LOP-9-6'), '9-6');
  assert.equal(getLooseClassSuggestionKey('LỚP-9A6'), '9-6');
});

test('buildDuplicateClassSuggestions detects messy clusters from real classroom data', () => {
  const learners = [
    makeLearner('u1', 'An', '9/6'),
    makeLearner('u2', 'Bình', 'LOP_9/6'),
    makeLearner('u3', 'Chi', 'LOP-9-6'),
    makeLearner('u4', 'Dũng', 'LỚP-9A6'),
    makeLearner('u5', 'Em', '9/8'),
    makeLearner('u6', 'Phúc', 'LOP-9-8'),
    makeLearner('u7', 'Giang', '7B'),
    makeLearner('u8', 'Thầy K', 'GV'),
  ];

  const suggestions = buildDuplicateClassSuggestions(learners);
  assert.equal(suggestions.length, 2);

  const cluster96 = suggestions.find((s) => s.suggestedTarget === '9/6');
  assert.ok(cluster96);
  assert.equal(cluster96.learnerCount, 4);
  assert.deepEqual(cluster96.rawClassNames.sort(), ['9/6', 'LOP-9-6', 'LOP_9/6', 'LỚP-9A6'].sort());
  assert.equal(cluster96.isExactEquivalent, false);

  const cluster98 = suggestions.find((s) => s.suggestedTarget === '9/8');
  assert.ok(cluster98);
  assert.equal(cluster98.learnerCount, 2);
  assert.deepEqual(cluster98.rawClassNames.sort(), ['9/8', 'LOP-9-8'].sort());
  assert.equal(cluster98.isExactEquivalent, true);
});

test('mergeLearnerClassesInStore unifies profiles, attempts, awards, and cloud snapshots without losing XP', () => {
  const store: StoreData = {
    classes: [],
    lessons: [],
    submissions: [],
    notifications: [],
    activityLogs: [],
    learnerProfiles: [
      makeLearner('u1', 'An', '9/6', 1200),
      makeLearner('u2', 'Bình', 'LOP_9/6', 850),
      makeLearner('u3', 'Chi', 'LOP-9-6', 640),
      makeLearner('u5', 'Em', '9/8', 900),
    ],
    assessmentAttempts: [
      {
        id: 'att-1',
        learnerUid: 'u2',
        learnerName: 'Bình',
        className: 'LOP_9/6',
        schoolName: 'THCS Nguyễn Du',
        mode: 'daily_challenge',
        totalQuestions: 5,
        correctCount: 5,
        accuracyPercent: 100,
        xpEarned: 100,
        maxCombo: 5,
        competencyIds: ['1.1'],
        completedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'att-2',
        learnerUid: 'u5',
        learnerName: 'Em',
        className: '9/8',
        schoolName: 'THCS Nguyễn Du',
        mode: 'daily_challenge',
        totalQuestions: 5,
        correctCount: 4,
        accuracyPercent: 80,
        xpEarned: 80,
        maxCombo: 4,
        competencyIds: ['1.1'],
        completedAt: '2026-01-02T00:00:00.000Z',
      },
    ],
    teacherAwards: [
      {
        id: 'aw-1',
        learnerUid: 'u3',
        learnerName: 'Chi',
        className: 'LOP-9-6',
        schoolName: 'THCS Nguyễn Du',
        badgeId: 'star',
        badgeTitle: 'Ngôi sao số',
        message: 'Rất tốt',
        bonusXp: 50,
        awardedByName: 'Thầy K',
        createdAt: '2026-01-02T00:00:00.000Z',
      },
    ],
  };

  // Include a Cloud-only learner u4 ("LỚP-9A6") not yet in local store
  const cloudOnlyLearner = makeLearner('u4', 'Dũng', 'LỚP-9A6', 1500);

  const result = mergeLearnerClassesInStore(store, {
    sourceClassNames: ['9/6', 'LOP_9/6', 'LOP-9-6', 'LỚP-9A6'],
    targetClassName: '9/6',
    learnerSnapshots: [cloudOnlyLearner],
  });

  assert.equal(result.targetClassName, '9/6');
  // u2, u3, and u4 changed className (u1 was already '9/6')
  assert.equal(result.updatedCount, 3);
  assert.deepEqual(
    result.updatedLearners.map((l) => l.uid).sort(),
    ['u2', 'u3', 'u4'],
  );

  // Verify profiles in store: all 4 in class 9/6 keep exact XP, and 9/8 is untouched
  const byUid = new Map(store.learnerProfiles!.map((p) => [p.uid, p]));
  assert.equal(byUid.get('u1')?.className, '9/6');
  assert.equal(byUid.get('u1')?.totalXp, 1200);
  assert.equal(byUid.get('u2')?.className, '9/6');
  assert.equal(byUid.get('u2')?.totalXp, 850);
  assert.equal(byUid.get('u3')?.className, '9/6');
  assert.equal(byUid.get('u3')?.totalXp, 640);
  assert.equal(byUid.get('u4')?.className, '9/6');
  assert.equal(byUid.get('u4')?.totalXp, 1500);
  assert.equal(byUid.get('u5')?.className, '9/8');

  // Verify attempts & awards updated for merged learners only
  assert.equal(store.assessmentAttempts![0].className, '9/6');
  assert.equal(store.assessmentAttempts![1].className, '9/8');
  assert.equal(store.teacherAwards![0].className, '9/6');
});

test('saveLearnerDirectoryInStore deduplicates schools & classes while preserving Admin labels', () => {
  const store: StoreData = {
    classes: [],
    lessons: [],
    submissions: [],
    notifications: [],
    activityLogs: [],
  };

  const saved = saveLearnerDirectoryInStore(store, [
    {
      id: 's1',
      name: 'THCS Nguyễn Thái Bình',
      gradeBand: 'middle',
      classes: ['9/8', '9/6', '9/6', '7B', '6/1'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 's2',
      name: '  thcs nguyễn thái bình ',
      gradeBand: 'middle',
      classes: ['9/1'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 's3',
      name: 'THPT Lê Quý Đôn',
      gradeBand: 'high',
      classes: ['10A1', '10A2'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ]);

  assert.equal(saved.schools.length, 2);
  const fetched = getLearnerDirectoryFromStore(store);
  assert.equal(fetched.schools[0].name, 'THCS Nguyễn Thái Bình');
  assert.deepEqual(fetched.schools[0].classes, ['6/1', '7B', '9/6', '9/8']);
  assert.equal(fetched.schools[1].name, 'THPT Lê Quý Đôn');
});

test('assignLearnersSchoolClassInStore reassigns old messy school/class without losing XP, mastery, or unselected learners', () => {
  const learnerA: LearnerProfile = {
    ...makeLearner('u-old-1', 'Minh Anh', 'LOP_9/6', 2450),
    schoolName: 'Trường trung học cơ sở Nguyễn Thái Bình',
    currentLevel: 4,
    bestCombo: 12,
    totalExercisesDone: 85,
    totalCorrect: 80,
    masteryByCompetency: {
      '1.1': {
        competencyId: '1.1',
        highestLevel: 4,
        attempts: 15,
        correctCount: 14,
        xp: 420,
        lastPracticedAt: '2026-01-05T00:00:00.000Z',
      },
    },
  };
  const learnerB: LearnerProfile = {
    ...makeLearner('u-old-2', 'Bảo Nam', 'LOP-9-8', 1100),
    schoolName: 'THCS Nguyen Thai Binh',
  };
  const learnerUnselected: LearnerProfile = {
    ...makeLearner('u-keep', 'Gia Huy', '7B', 600),
    schoolName: 'TRƯỜNG THCS Nguyễn Thái Bình',
  };

  const store: StoreData = {
    classes: [],
    lessons: [],
    submissions: [],
    notifications: [],
    activityLogs: [],
    learnerProfiles: [learnerA, learnerB, learnerUnselected],
    assessmentAttempts: [
      {
        id: 'att-a',
        learnerUid: 'u-old-1',
        learnerName: 'Minh Anh',
        className: 'LOP_9/6',
        schoolName: 'Trường trung học cơ sở Nguyễn Thái Bình',
        mode: 'diagnostic',
        totalQuestions: 10,
        correctCount: 9,
        accuracyPercent: 90,
        xpEarned: 150,
        maxCombo: 7,
        competencyIds: ['1.1'],
        completedAt: '2026-01-05T00:00:00.000Z',
      },
    ],
    teacherAwards: [
      {
        id: 'aw-a',
        learnerUid: 'u-old-1',
        learnerName: 'Minh Anh',
        className: 'LOP_9/6',
        schoolName: 'Trường trung học cơ sở Nguyễn Thái Bình',
        badgeId: 'champion',
        badgeTitle: 'Công dân số tiêu biểu',
        message: 'Xuất sắc!',
        bonusXp: 100,
        awardedByName: 'Admin',
        createdAt: '2026-01-05T00:00:00.000Z',
      },
    ],
  };

  // Step 1: Reassign u-old-1 to official school AND official class
  const res1 = assignLearnersSchoolClassInStore(store, {
    learnerUids: ['u-old-1'],
    targetSchoolName: 'THCS Nguyễn Thái Bình',
    targetClassName: '9/6',
  });
  assert.equal(res1.updatedCount, 1);

  // Step 2: Reassign u-old-2 school ONLY (keep their old class intact until teacher decides!)
  const res2 = assignLearnersSchoolClassInStore(store, {
    learnerUids: ['u-old-2'],
    targetSchoolName: 'THCS Nguyễn Thái Bình',
  });
  assert.equal(res2.updatedCount, 1);

  const byUid = new Map(store.learnerProfiles!.map((p) => [p.uid, p]));
  const updatedA = byUid.get('u-old-1')!;
  assert.equal(updatedA.schoolName, 'THCS Nguyễn Thái Bình');
  assert.equal(updatedA.className, '9/6');
  // 100% of progress preserved!
  assert.equal(updatedA.totalXp, 2450);
  assert.equal(updatedA.currentLevel, 4);
  assert.equal(updatedA.bestCombo, 12);
  assert.equal(updatedA.totalExercisesDone, 85);
  assert.equal(updatedA.totalCorrect, 80);
  assert.equal(updatedA.masteryByCompetency['1.1'].highestLevel, 4);
  assert.equal(updatedA.masteryByCompetency['1.1'].xp, 420);

  // u-old-2 has new official school, original class preserved
  const updatedB = byUid.get('u-old-2')!;
  assert.equal(updatedB.schoolName, 'THCS Nguyễn Thái Bình');
  assert.equal(updatedB.className, 'LOP-9-8');
  assert.equal(updatedB.totalXp, 1100);

  // Unselected learner keeps exact old school & class verbatim so Admin still knows where they belong
  const kept = byUid.get('u-keep')!;
  assert.equal(kept.schoolName, 'TRƯỜNG THCS Nguyễn Thái Bình');
  assert.equal(kept.className, '7B');

  // Attempts & awards synced for u-old-1
  assert.equal(store.assessmentAttempts![0].schoolName, 'THCS Nguyễn Thái Bình');
  assert.equal(store.assessmentAttempts![0].className, '9/6');
  assert.equal(store.teacherAwards![0].schoolName, 'THCS Nguyễn Thái Bình');
  assert.equal(store.teacherAwards![0].className, '9/6');
});

