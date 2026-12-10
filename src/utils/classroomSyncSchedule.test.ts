import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSyncScheduleBadge,
  getClassroomRestPollIntervalMs,
  getVietnamClockParts,
  isTeachingPeakHoursVN,
} from './classroomSyncSchedule';

describe('classroomSyncSchedule', () => {
  it('detects Mon/Tue/Fri 13:00-16:59 Vietnam time (UTC+7) as peak teaching hours', () => {
    // Mon 2026-12-07 13:00:00+07:00 === 2026-12-07T06:00:00Z
    const mon13 = new Date('2026-12-07T06:00:00Z');
    assert.deepEqual(getVietnamClockParts(mon13), { dayOfWeek: 1, hour: 13, minute: 0 });
    assert.equal(isTeachingPeakHoursVN(mon13), true);

    // Tue 2026-12-08 16:59:00+07:00 === 2026-12-08T09:59:00Z
    const tue1659 = new Date('2026-12-08T09:59:00Z');
    assert.equal(isTeachingPeakHoursVN(tue1659), true);

    // Fri 2026-12-11 14:30:00+07:00 === 2026-12-11T07:30:00Z
    const fri1430 = new Date('2026-12-11T07:30:00Z');
    assert.equal(isTeachingPeakHoursVN(fri1430), true);
  });

  it('treats outside 13:00-17:00 or Wed/Thu/Sat/Sun as off-peak', () => {
    // Mon 12:59 VN
    assert.equal(isTeachingPeakHoursVN(new Date('2026-12-07T05:59:00Z')), false);
    // Mon 17:00 VN
    assert.equal(isTeachingPeakHoursVN(new Date('2026-12-07T10:00:00Z')), false);
    // Wed 2026-12-09 14:00 VN
    assert.equal(isTeachingPeakHoursVN(new Date('2026-12-09T07:00:00Z')), false);
    // Thu 2026-12-10 14:00 VN
    assert.equal(isTeachingPeakHoursVN(new Date('2026-12-10T07:00:00Z')), false);
    // Sat 2026-12-12 14:00 VN
    assert.equal(isTeachingPeakHoursVN(new Date('2026-12-12T07:00:00Z')), false);
    // Sun 2026-12-13 14:00 VN
    assert.equal(isTeachingPeakHoursVN(new Date('2026-12-13T07:00:00Z')), false);
  });

  it('returns 5s polling during peak teaching hours and slower/paused intervals off-peak', () => {
    const peak = new Date('2026-12-07T07:00:00Z'); // Mon 14:00 VN
    const offPeak = new Date('2026-12-09T07:00:00Z'); // Wed 14:00 VN

    assert.equal(getClassroomRestPollIntervalMs('live_student_session', peak), 5_000);
    assert.equal(getClassroomRestPollIntervalMs('live_teacher_subs', peak), 5_000);
    assert.equal(getClassroomRestPollIntervalMs('arena_student_session', peak), 5_000);
    assert.equal(getClassroomRestPollIntervalMs('arena_teacher_subs', peak), 5_000);
    assert.equal(getClassroomRestPollIntervalMs('self_paced_teacher', peak), 20_000);

    assert.equal(getClassroomRestPollIntervalMs('live_student_session', offPeak), 15_000);
    assert.equal(getClassroomRestPollIntervalMs('live_teacher_subs', offPeak), 15_000);
    assert.equal(getClassroomRestPollIntervalMs('self_paced_teacher', offPeak), null);

    assert.match(formatSyncScheduleBadge('vi', peak), /5 giây/);
    assert.match(formatSyncScheduleBadge('vi', offPeak), /bấm chơi/);
  });
});
