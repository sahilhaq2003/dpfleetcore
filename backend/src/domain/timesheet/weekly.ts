/**
 * Weekly timesheet generation (R-TS-01..05).
 * A shift belongs to the LOCAL calendar day on which it STARTED (overnight work
 * stays on its start day, as on the Registre allégé: Sun 20:30 → Mon 04:30 = Sunday).
 */
import { addDays, dayOfWeek, formatLocalTime, localDateKey } from '../time/zone.ts';

export interface ShiftInput {
  assignmentId: string;
  jobId: string;
  jobReference: string | null;
  startAt: number; // UTC ms
  finishAt: number | null;
  travelSec: number;
  breakSec: number;
  netWorkSec: number;
  paidSec: number;
  documentIds: readonly string[];
}

export interface TimesheetDay {
  date: string; // local YYYY-MM-DD
  firstStart: string | null; // HH:MM local
  lastFinish: string | null;
  breakSec: number;
  netWorkSec: number;
  travelSec: number;
  otherPaidSec: number;
  totalPaidSec: number;
  shifts: { assignmentId: string; jobId: string; jobReference: string | null; start: string; finish: string | null; endsNextDay: boolean }[];
  openShift: boolean;
}

/** Start date (local key) of the week containing `date`, for a configurable first weekday (0=Sun). */
export function weekStartFor(date: string, weekStartDay: number): string {
  const diff = (dayOfWeek(date) - weekStartDay + 7) % 7;
  return addDays(date, -diff);
}

export function buildWeek(
  weekStart: string,
  timeZone: string,
  shifts: readonly ShiftInput[],
  otherPaidByDate: Readonly<Record<string, number>> = {},
): { days: TimesheetDay[]; totals: { netWorkSec: number; breakSec: number; travelSec: number; otherPaidSec: number; totalPaidSec: number } } {
  const days: TimesheetDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    days.push({ date, firstStart: null, lastFinish: null, breakSec: 0, netWorkSec: 0, travelSec: 0, otherPaidSec: otherPaidByDate[date] ?? 0, totalPaidSec: otherPaidByDate[date] ?? 0, shifts: [], openShift: false });
  }
  const byDate = new Map(days.map((d) => [d.date, d]));
  const sorted = [...shifts].sort((a, b) => a.startAt - b.startAt);
  for (const s of sorted) {
    const key = localDateKey(s.startAt, timeZone);
    const day = byDate.get(key);
    if (!day) continue; // shift belongs to another week
    const start = formatLocalTime(s.startAt, timeZone);
    const finish = s.finishAt !== null ? formatLocalTime(s.finishAt, timeZone) : null;
    const endsNextDay = s.finishAt !== null && localDateKey(s.finishAt, timeZone) !== key;
    day.shifts.push({ assignmentId: s.assignmentId, jobId: s.jobId, jobReference: s.jobReference, start, finish, endsNextDay });
    day.firstStart ??= start;
    if (finish) day.lastFinish = finish;
    if (s.finishAt === null) day.openShift = true;
    day.breakSec += s.breakSec;
    day.netWorkSec += s.netWorkSec;
    day.travelSec += s.travelSec;
    day.totalPaidSec += s.paidSec;
  }
  const totals = days.reduce(
    (t, d) => ({
      netWorkSec: t.netWorkSec + d.netWorkSec,
      breakSec: t.breakSec + d.breakSec,
      travelSec: t.travelSec + d.travelSec,
      otherPaidSec: t.otherPaidSec + d.otherPaidSec,
      totalPaidSec: t.totalPaidSec + d.totalPaidSec,
    }),
    { netWorkSec: 0, breakSec: 0, travelSec: 0, otherPaidSec: 0, totalPaidSec: 0 },
  );
  return { days, totals };
}
