import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearFirestoreQuotaCooldown,
  formatFirestoreQuotaErrorMessage,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  markFirestoreQuotaExceeded,
} from './firestoreQuotaGuard';

describe('firestoreQuotaGuard', () => {
  beforeEach(() => {
    clearFirestoreQuotaCooldown();
  });

  it('detects exact Firebase free-tier daily read quota exceeded errors', () => {
    const prodError = new Error(
      "Quota limit exceeded. Retry after quota limits are reset or enable billing for this project to avoid quota checks. Cause - Quota exceeded for quota metric 'Free daily read units per project (free tier database)' and limit 'Free daily read units per project (free tier database) per day' of service 'firestore.googleapis.com'",
    );
    assert.equal(isFirestoreQuotaError(prodError), true);
    assert.equal(isFirestoreQuotaError({ code: 'resource-exhausted', message: 'Quota exceeded' }), true);
    assert.equal(isFirestoreQuotaError('HTTP 429 RESOURCE_EXHAUSTED'), true);
    assert.equal(isFirestoreQuotaError(new Error('Permission denied')), false);
    assert.equal(isFirestoreQuotaError(null), false);
  });

  it('activates and clears cooldown window cleanly', () => {
    const start = Date.now();
    assert.equal(isFirestoreQuotaCooldownActive(start), false);
    markFirestoreQuotaExceeded(60_000);
    assert.equal(isFirestoreQuotaCooldownActive(start + 10_000), true);
    assert.equal(isFirestoreQuotaCooldownActive(start + 70_000), false);
    markFirestoreQuotaExceeded(60_000);
    clearFirestoreQuotaCooldown();
    assert.equal(isFirestoreQuotaCooldownActive(start + 1_000), false);
  });

  it('formats a clean Vietnamese and English message without leaking raw authInfo JSON', () => {
    const vi = formatFirestoreQuotaErrorMessage('vi');
    const en = formatFirestoreQuotaErrorMessage('en');
    assert.match(vi, /50\.000/);
    assert.doesNotMatch(vi, /authInfo/);
    assert.match(en, /50,000/);
    assert.doesNotMatch(en, /authInfo/);
  });
});
