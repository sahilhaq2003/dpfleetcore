import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isStartReminderDue, jobStartUtcMs, JOB_START_REMINDER_LEAD_MIN } from '../../src/domain/dispatch/startReminder.ts';

describe('job start reminder (15 minutes before, in the job time zone)', () => {
  test('lead time is 15 minutes', () => {
    assert.equal(JOB_START_REMINDER_LEAD_MIN, 15);
  });

  test('08:00 in Montréal (winter, UTC−5) is 13:00 UTC — not the server clock', () => {
    const start = jobStartUtcMs('2026-12-01', '08:00', 'America/Toronto');
    assert.equal(new Date(start!).toISOString(), '2026-12-01T13:00:00.000Z');
  });

  test('summer time (UTC−4) is respected', () => {
    const start = jobStartUtcMs('2026-07-01', '08:00', 'America/Toronto');
    assert.equal(new Date(start!).toISOString(), '2026-07-01T12:00:00.000Z');
  });

  test('due only inside the last 15 minutes before start', () => {
    const start = Date.parse('2026-12-01T13:00:00.000Z');
    assert.equal(isStartReminderDue(start, start - 20 * 60_000), false, '20 min before: too early');
    assert.equal(isStartReminderDue(start, start - 15 * 60_000), true, 'exactly 15 min before');
    assert.equal(isStartReminderDue(start, start - 14 * 60_000), true, '14 min before');
    assert.equal(isStartReminderDue(start, start - 60_000), true, '1 min before');
    assert.equal(isStartReminderDue(start, start), false, 'at start time');
    assert.equal(isStartReminderDue(start, start + 5 * 60_000), false, 'already started');
  });

  test('a late-evening job is matched on the right local date', () => {
    // 23:30 on Dec 1 in Montréal = 04:30 UTC on Dec 2
    const start = jobStartUtcMs('2026-12-01', '23:30', 'America/Toronto');
    assert.equal(new Date(start!).toISOString(), '2026-12-02T04:30:00.000Z');
  });

  test('bad input is ignored safely', () => {
    assert.equal(jobStartUtcMs('2026-12-01', '25:00', 'America/Toronto'), null);
    assert.equal(jobStartUtcMs('not-a-date', '08:00', 'America/Toronto'), null);
    assert.equal(jobStartUtcMs('2026-12-01', '08:00', 'Not/AZone'), null);
  });
});
