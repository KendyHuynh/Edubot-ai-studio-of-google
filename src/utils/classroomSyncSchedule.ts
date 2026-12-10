/**
 * Teaching-schedule-aware & play-activated Firestore sync cadence helper.
 *
 * Peak teaching schedule (Vietnam time, Asia/Ho_Chi_Minh = UTC+7):
 *   - Monday (T2), Tuesday (T3), Friday (T6)
 *   - 13:00 to 17:00 (13 <= hour < 17)
 *
 * During peak teaching hours, active play modes run fast 5-second HTTPS REST fallback
 * polling alongside real-time `onSnapshot` so flaky school Wi-Fi never drops a question
 * or student submission. Outside peak teaching hours (or before Play is pressed), polling
 * slows down or pauses completely to protect the 50,000 free daily Firestore reads quota.
 */

export const TEACHING_PEAK_WEEKDAYS_VN = new Set<number>([1, 2, 5]); // Mon (T2), Tue (T3), Fri (T6)
export const TEACHING_PEAK_START_HOUR_VN = 13; // 13:00
export const TEACHING_PEAK_END_HOUR_VN = 17; // 17:00 (exclusive: 13:00–16:59:59)

export interface VietnamClockParts {
  /** 0 = Sun, 1 = Mon (T2), 2 = Tue (T3), 3 = Wed (T4), 4 = Thu (T5), 5 = Fri (T6), 6 = Sat (T7) */
  dayOfWeek: number;
  /** 0..23 in UTC+7 */
  hour: number;
  /** 0..59 in UTC+7 */
  minute: number;
}

/**
 * Computes Vietnam local day-of-week & hour (UTC+7, no DST) cleanly in both browser and Node.
 */
export function getVietnamClockParts(now: Date = new Date()): VietnamClockParts {
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000;
  const shifted = new Date(vnMs);
  return {
    dayOfWeek: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/**
 * Returns true strictly during the teacher's live classroom hours:
 * Monday (T2), Tuesday (T3), Friday (T6) between 13:00 and 17:00 Vietnam time.
 */
export function isTeachingPeakHoursVN(now: Date = new Date()): boolean {
  const { dayOfWeek, hour } = getVietnamClockParts(now);
  return (
    TEACHING_PEAK_WEEKDAYS_VN.has(dayOfWeek) &&
    hour >= TEACHING_PEAK_START_HOUR_VN &&
    hour < TEACHING_PEAK_END_HOUR_VN
  );
}

export type ClassroomSyncMode =
  | 'live_student_session' // 1-doc REST poll for active student in class (LIVE-{CLASS})
  | 'live_teacher_subs' // Teacher projector reading live answers during active question
  | 'arena_student_session' // 1-doc REST poll for active student in 10-Group Arena
  | 'arena_teacher_subs' // Teacher host reading 10-Group Arena answers during active round
  | 'self_paced_teacher'; // Teacher monitoring Self-Paced 10-Group submissions

/**
 * Returns the HTTPS REST fallback poll interval in milliseconds, or `null` when
 * background REST polling should stay paused (relying purely on `onSnapshot` / manual sync).
 */
export function getClassroomRestPollIntervalMs(
  mode: ClassroomSyncMode,
  now: Date = new Date(),
): number | null {
  const peak = isTeachingPeakHoursVN(now);
  switch (mode) {
    case 'live_student_session':
    case 'arena_student_session':
      // Only 1 Firestore read per tick (`sessionOnly=1`): 5s during T2/T3/T6 13h–17h, 15s otherwise
      return peak ? 5_000 : 15_000;
    case 'live_teacher_subs':
    case 'arena_teacher_subs':
      // Runs ONLY after Teacher presses Play (not in lobby) & while <10 groups answered:
      // 5s during T2/T3/T6 13h–17h, 15s outside peak hours
      return peak ? 5_000 : 15_000;
    case 'self_paced_teacher':
      // Self-paced fallback poll ONLY during T2/T3/T6 13h–17h (20s); outside peak hours rely on onSnapshot
      return peak ? 20_000 : null;
  }
}

export function formatSyncScheduleBadge(lang: 'vi' | 'en', now: Date = new Date()): string {
  const peak = isTeachingPeakHoursVN(now);
  if (lang === 'en') {
    return peak
      ? 'Class Hours (Mon/Tue/Fri 13:00–17:00 VN) · Fast 5s Sync'
      : 'Off-Peak Mode · Play-Activated Cloud Sync';
  }
  return peak
    ? 'Giờ dạy T2/T3/T6 (13h–17h) · Đọc nhanh 5 giây'
    : 'Ngoài giờ dạy · Chỉ đọc khi bấm chơi (tiết kiệm Cloud)';
}
