const QUOTA_COOLDOWN_KEY = 'edubot_firestore_quota_cooldown_until_v1';
const DEFAULT_QUOTA_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes pause on background cloud reads after 429

let memoryCooldownUntil = 0;

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : JSON.stringify(error ?? '');
  return /resource[-_\s]?exhausted|quota\s+(limit\s+)?exceeded|free daily read units|too many requests|\b429\b/i.test(
    msg,
  );
}

export function markFirestoreQuotaExceeded(cooldownMs = DEFAULT_QUOTA_COOLDOWN_MS): void {
  const until = Date.now() + Math.max(30_000, cooldownMs);
  memoryCooldownUntil = Math.max(memoryCooldownUntil, until);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(QUOTA_COOLDOWN_KEY, String(memoryCooldownUntil));
    } catch {
      // Non-fatal
    }
  }
}

export function clearFirestoreQuotaCooldown(): void {
  memoryCooldownUntil = 0;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(QUOTA_COOLDOWN_KEY);
    } catch {
      // Non-fatal
    }
  }
}

export function isFirestoreQuotaCooldownActive(nowMs = Date.now()): boolean {
  let until = memoryCooldownUntil;
  if (typeof window !== 'undefined') {
    try {
      const raw = Number(window.sessionStorage.getItem(QUOTA_COOLDOWN_KEY) || 0);
      if (Number.isFinite(raw) && raw > until) {
        until = raw;
        memoryCooldownUntil = raw;
      }
    } catch {
      // Non-fatal
    }
  }
  return until > nowMs;
}

export function formatFirestoreQuotaErrorMessage(lang: 'vi' | 'en' = 'vi'): string {
  if (lang === 'en') {
    return 'Cloud Firestore (free daily 50,000-read tier) reached its daily limit. Local data on this device remains safe; Google resets the free daily quota at 00:00 Pacific Time (14:00–15:00 Vietnam time).';
  }
  return 'Cloud Firestore (gói miễn phí 50.000 lượt đọc/ngày) đã tạm hết hạn mức hôm nay. Dữ liệu đã lưu trên máy vẫn an toàn; Google sẽ tự động cấp lại hạn mức miễn phí lúc 14:00–15:00 giờ Việt Nam (00:00 giờ Mỹ) mỗi ngày.';
}
