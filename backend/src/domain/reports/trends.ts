/**
 * Dashboard trends: jobs per day, billing vs expenses per week, top clients, driver hours.
 * Pure — the route fetches the rows, this shapes them — so the numbers are unit-tested.
 * Days are calendar keys ("YYYY-MM-DD") in the company's time zone; weeks start on Monday.
 */

export type TrendDays = 7 | 30 | 90;
export const TREND_DAYS: readonly TrendDays[] = [7, 30, 90];

export interface TrendJob {
  serviceDate: string; // YYYY-MM-DD
  status: string; // AssignmentStatus
  clientName: string | null;
  driverId: string | null;
  workHours: number | null;
}
export interface TrendBill {
  billDate: string; // YYYY-MM-DD
  category: string; // job | gas | other
  amount: number | null;
  status: string;
}

export interface DashboardTrends {
  days: TrendDays;
  from: string;
  to: string;
  jobsPerDay: Array<{ date: string; completed: number; open: number }>;
  moneyPerWeek: Array<{ weekStart: string; billed: number; expenses: number }>;
  topClients: Array<{ name: string; jobs: number }>;
  driverHours: Array<{ driverId: string; name: string; hours: number; jobs: number }>;
  totals: { jobs: number; completed: number; completionRate: number; billed: number; expenses: number; hours: number };
}

const DONE = new Set(['COMPLETED', 'APPROVED', 'CLOSED', 'VERIFIED']);
const NOT_COUNTED = new Set(['CANCELLED']);
const round2 = (n: number) => Math.round(n * 100) / 100;

function addDays(key: string, n: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Monday of the key's week. */
export function weekStartOf(key: string): string {
  const dow = new Date(`${key}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(key, -((dow + 6) % 7));
}

export function buildDashboardTrends(input: {
  days: TrendDays;
  today: string;
  jobs: TrendJob[];
  bills: TrendBill[];
  driverNames: Record<string, string>;
  topClientCount?: number;
  topDriverCount?: number;
}): DashboardTrends {
  const { days, today } = input;
  const from = addDays(today, -(days - 1));
  const inRange = (k: string) => k >= from && k <= today;

  const perDay = new Map<string, { completed: number; open: number }>();
  for (let i = 0; i < days; i++) perDay.set(addDays(from, i), { completed: 0, open: 0 });

  const clients = new Map<string, number>();
  const drivers = new Map<string, { hours: number; jobs: number }>();
  let completed = 0;
  let counted = 0;
  let hours = 0;

  for (const j of input.jobs) {
    if (!inRange(j.serviceDate) || NOT_COUNTED.has(j.status)) continue;
    const done = DONE.has(j.status);
    const day = perDay.get(j.serviceDate)!;
    if (done) day.completed++; else day.open++;
    counted++;
    if (done) completed++;
    const client = j.clientName?.trim() || '—';
    clients.set(client, (clients.get(client) ?? 0) + 1);
    if (done && j.driverId) {
      const h = j.workHours ?? 0;
      const d = drivers.get(j.driverId) ?? { hours: 0, jobs: 0 };
      d.hours += h;
      d.jobs++;
      drivers.set(j.driverId, d);
      hours += h;
    }
  }

  // Weeks overlapping the range, Monday-based.
  const weeks = new Map<string, { billed: number; expenses: number }>();
  for (let w = weekStartOf(from); w <= today; w = addDays(w, 7)) weeks.set(w, { billed: 0, expenses: 0 });
  let billed = 0;
  let expenses = 0;
  for (const b of input.bills) {
    if (!inRange(b.billDate) || b.status === 'rejected' || b.amount == null) continue;
    const bucket = weeks.get(weekStartOf(b.billDate))!;
    if (b.category === 'job') { bucket.billed += b.amount; billed += b.amount; }
    else { bucket.expenses += b.amount; expenses += b.amount; }
  }

  const topN = input.topClientCount ?? 6;
  const sortedClients = [...clients.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const topClients = sortedClients.slice(0, topN).map(([name, jobs]) => ({ name, jobs }));
  const rest = sortedClients.slice(topN).reduce((acc, [, n]) => acc + n, 0);
  if (rest > 0) topClients.push({ name: 'Other', jobs: rest });

  const driverHours = [...drivers.entries()]
    .map(([driverId, d]) => ({ driverId, name: input.driverNames[driverId] ?? '—', hours: round2(d.hours), jobs: d.jobs }))
    .sort((a, b) => b.hours - a.hours || b.jobs - a.jobs || a.name.localeCompare(b.name))
    .slice(0, input.topDriverCount ?? 8);

  return {
    days,
    from,
    to: today,
    jobsPerDay: [...perDay.entries()].map(([date, v]) => ({ date, ...v })),
    moneyPerWeek: [...weeks.entries()].map(([weekStart, v]) => ({ weekStart, billed: round2(v.billed), expenses: round2(v.expenses) })),
    topClients,
    driverHours,
    totals: {
      jobs: counted,
      completed,
      completionRate: counted ? Math.round((completed / counted) * 100) : 0,
      billed: round2(billed),
      expenses: round2(expenses),
      hours: round2(hours),
    },
  };
}

/** Same-length window just before the current one, for "vs previous period" deltas. */
export function previousPeriodEnd(today: string, days: TrendDays): string {
  return addDays(today, -days);
}

/** Expiry state of a document date relative to today: expired, due within `withinDays`, or fine (null). */
export function expiryState(dateKey: string | null, today: string, withinDays = 30): 'expired' | 'soon' | null {
  if (!dateKey) return null;
  if (dateKey < today) return 'expired';
  return dateKey <= addDays(today, withinDays) ? 'soon' : null;
}

/** Jobs a dispatcher must still staff: not cancelled, not done, no driver. */
export function needsDriver(job: { status: string; driverId: string | null }): boolean {
  return !job.driverId && !NOT_COUNTED.has(job.status) && !DONE.has(job.status);
}

/** Today's jobs grouped into the stages a dispatcher follows. */
export function todayPipeline(jobs: Array<{ status: string }>): { planned: number; onTheWay: number; working: number; done: number } {
  const out = { planned: 0, onTheWay: 0, working: 0, done: 0 };
  for (const j of jobs) {
    if (NOT_COUNTED.has(j.status)) continue;
    if (DONE.has(j.status)) out.done++;
    else if (j.status === 'EN_ROUTE' || j.status === 'ARRIVED') out.onTheWay++;
    else if (j.status === 'WORKING' || j.status === 'IN_PROGRESS' || j.status === 'ON_BREAK') out.working++;
    else out.planned++;
  }
  return out;
}
