import { localToUtc } from '../time/zone.ts';

/** Drivers are reminded this many minutes before a job's scheduled start. */
export const JOB_START_REMINDER_LEAD_MIN = 15;

/**
 * UTC instant of a job's scheduled start, from its local service date ("YYYY-MM-DD"),
 * local start time ("HH:mm") and IANA time zone (e.g. "America/Toronto"). Null if unparsable.
 */
export function jobStartUtcMs(serviceDateKey: string, startTime: string, timeZone: string): number | null {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(serviceDateKey);
  const time = /^(\d{1,2}):(\d{2})/.exec(startTime);
  if (!date || !time) return null;
  const [year, month, day, hour, minute] = [date[1], date[2], date[3], time[1], time[2]].map(Number) as [number, number, number, number, number];
  if (hour > 23 || minute > 59) return null;
  try {
    return localToUtc({ year, month, day, hour, minute, second: 0 }, timeZone).utcMs;
  } catch {
    return null;
  }
}

/** True once the job is within the reminder window and has not started yet. */
export function isStartReminderDue(startUtcMs: number, nowMs: number, leadMin = JOB_START_REMINDER_LEAD_MIN): boolean {
  const msUntilStart = startUtcMs - nowMs;
  return msUntilStart > 0 && msUntilStart <= leadMin * 60_000;
}
