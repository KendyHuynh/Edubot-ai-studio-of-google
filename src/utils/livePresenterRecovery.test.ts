import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearLivePresenterRecovery,
  LIVE_PRESENTER_MAX_RECOVERY_AGE_MS,
  loadLivePresenterRecovery,
  matchesLivePresenterRecovery,
  RecoveryStorageLike,
  resolveAntiCheatQuestionStartMs,
  saveLivePresenterRecovery,
} from './livePresenterRecovery';
import { AnswerSubmission } from '../shared/types';

function createMemoryStorage(): RecoveryStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function makeSub(id: string, groupId: string, totalPoints: number): AnswerSubmission {
  return {
    id,
    classId: 'LOP-9-6',
    groupId,
    tabletNumber: 1,
    groupName: 'Nhóm 1',
    lessonId: 'lesson-1',
    lessonTitle: 'Bài 1',
    questionId: 'q1',
    competencyId: '1.1',
    userAnswer: 'Đáp án A',
    isCorrect: true,
    basePoints: 100,
    speedBonus: totalPoints - 100,
    totalPoints,
    elapsedMs: 12000,
    submittedAt: '2026-12-07T06:00:00.000Z',
    feedbackText: 'Chính xác!',
    explanation: '',
    syncedFromOffline: false,
  };
}

test('livePresenterRecovery preserves exact sessionId, questionIndex, phase, and leaderboard submissions across Wi-Fi drop/reload', () => {
  const storage = createMemoryStorage();
  const nowMs = Date.parse('2026-12-07T06:10:00.000Z');

  saveLivePresenterRecovery(
    {
      sessionId: 'live-1765087200000',
      classId: 'lop-9-6',
      lessonId: 'lesson-1',
      lessonTitle: 'Công dân số',
      phase: 'question',
      questionIndex: 4,
      durationSec: 30,
      questionStartedAt: '2026-12-07T06:09:40.000Z',
      submissions: [
        makeSub('live--live-1765087200000--t01--q1', 'Máy-01 · Nhóm 1', 150),
        makeSub('live--live-1765087200000--t02--q1', 'Máy-02 · Nhóm 2', 130),
      ],
      updatedAt: '2026-12-07T06:09:50.000Z',
    },
    storage,
  );

  const loaded = loadLivePresenterRecovery(storage, nowMs);
  assert.ok(loaded);
  assert.equal(loaded.sessionId, 'live-1765087200000');
  assert.equal(loaded.classId, 'LOP-9-6');
  assert.equal(loaded.phase, 'question');
  assert.equal(loaded.questionIndex, 4);
  assert.equal(loaded.submissions.length, 2);

  assert.equal(matchesLivePresenterRecovery(loaded, 'lesson-1', 'LOP-9-6'), true);
  assert.equal(matchesLivePresenterRecovery(loaded, 'lesson-1', 'lop-9-6'), true);
  assert.equal(matchesLivePresenterRecovery(loaded, 'lesson-2', 'LOP-9-6'), false);
  assert.equal(matchesLivePresenterRecovery(loaded, 'lesson-1', 'LOP-9-8'), false);

  // Explicit clear removes checkpoint
  clearLivePresenterRecovery(storage);
  assert.equal(loadLivePresenterRecovery(storage, nowMs), null);
});

test('livePresenterRecovery expires stale checkpoints older than 2 hours automatically', () => {
  const storage = createMemoryStorage();
  const savedMs = Date.parse('2026-12-07T06:00:00.000Z');

  saveLivePresenterRecovery(
    {
      sessionId: 'live-old',
      classId: 'LOP-9-6',
      lessonId: 'lesson-1',
      lessonTitle: 'Bài cũ',
      phase: 'reveal',
      questionIndex: 2,
      durationSec: 30,
      questionStartedAt: new Date(savedMs).toISOString(),
      submissions: [],
      updatedAt: new Date(savedMs).toISOString(),
    },
    storage,
  );

  // Within 2 hours -> recoverable
  assert.ok(loadLivePresenterRecovery(storage, savedMs + LIVE_PRESENTER_MAX_RECOVERY_AGE_MS - 1000));
  // Past 2 hours -> expired & auto-cleared
  assert.equal(
    loadLivePresenterRecovery(storage, savedMs + LIVE_PRESENTER_MAX_RECOVERY_AGE_MS + 1000),
    null,
  );
});

test('resolveAntiCheatQuestionStartMs keeps expired question locked at 0s after student presses F5', () => {
  const storage = createMemoryStorage();
  const questionStartMs = Date.parse('2026-12-07T06:00:00.000Z');
  const questionStartIso = new Date(questionStartMs).toISOString();
  const durationSec = 30;
  const arrivalKey = `live-1:0:${questionStartIso}`;

  // Student first sees question at t = +1s
  const startAtJoin = resolveAntiCheatQuestionStartMs(
    arrivalKey,
    questionStartIso,
    storage,
    questionStartMs + 1_000,
  );
  assert.equal(startAtJoin, questionStartMs);

  // Student presses F5 at t = +12s (mid-question) -> still anchored to original start (18s left, NOT 30s!)
  const startAtMidReload = resolveAntiCheatQuestionStartMs(
    arrivalKey,
    questionStartIso,
    storage,
    questionStartMs + 12_000,
  );
  assert.equal(startAtMidReload, questionStartMs);
  assert.equal(Math.max(0, Math.ceil(durationSec - (questionStartMs + 12_000 - startAtMidReload) / 1000)), 18);

  // Student presses F5 at t = +35s (after 30s expired while teacher hasn't revealed yet) -> stays LOCKED at 0s!
  const startAfterExpiry = resolveAntiCheatQuestionStartMs(
    arrivalKey,
    questionStartIso,
    storage,
    questionStartMs + 35_000,
  );
  assert.equal(startAfterExpiry, questionStartMs);
  assert.equal(Math.max(0, Math.ceil(durationSec - (questionStartMs + 35_000 - startAfterExpiry) / 1000)), 0);
});

test('resolveAntiCheatQuestionStartMs locks expired question even in fresh/incognito tab with empty storage', () => {
  const freshStorage = createMemoryStorage();
  const questionStartMs = Date.parse('2026-12-07T06:00:00.000Z');
  const questionStartIso = new Date(questionStartMs).toISOString();
  const arrivalKey = `live-1:2:${questionStartIso}`;

  // Incognito reload 35s after question started -> trusts teacher's past timestamp -> 0s remaining (LOCKED!)
  const resolved = resolveAntiCheatQuestionStartMs(
    arrivalKey,
    questionStartIso,
    freshStorage,
    questionStartMs + 35_000,
  );
  assert.equal(resolved, questionStartMs);
  assert.equal(Math.max(0, Math.ceil(30 - (questionStartMs + 35_000 - resolved) / 1000)), 0);
});

test('resolveAntiCheatQuestionStartMs anchors future-skewed teacher clock to first seen time and resists subsequent F5', () => {
  const storage = createMemoryStorage();
  const studentNow = Date.parse('2026-12-07T06:00:00.000Z');
  // Teacher clock skewed 2 minutes ahead of student tablet
  const skewedFutureIso = new Date(studentNow + 120_000).toISOString();
  const arrivalKey = `live-skew:0:${skewedFutureIso}`;

  const firstStart = resolveAntiCheatQuestionStartMs(
    arrivalKey,
    skewedFutureIso,
    storage,
    studentNow,
  );
  assert.equal(firstStart, studentNow);

  // 35s later, student hits F5 -> stored anchor is reused, so remaining = 0s (LOCKED!)
  const reloadStart = resolveAntiCheatQuestionStartMs(
    arrivalKey,
    skewedFutureIso,
    storage,
    studentNow + 35_000,
  );
  assert.equal(reloadStart, studentNow);
  assert.equal(Math.max(0, Math.ceil(30 - (studentNow + 35_000 - reloadStart) / 1000)), 0);
});

