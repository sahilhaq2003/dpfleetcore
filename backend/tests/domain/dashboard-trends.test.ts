/** Dashboard trends: the numbers behind the admin dashboard charts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardTrends, weekStartOf, type TrendJob } from '../../src/domain/reports/trends.ts';

const job = (serviceDate: string, status: string, clientName: string | null, driverId: string | null = null, workHours: number | null = null): TrendJob =>
  ({ serviceDate, status, clientName, driverId, workHours });

test('weeks start on Monday', () => {
  assert.equal(weekStartOf('2026-12-03'), '2026-11-30'); // Thursday → Monday
  assert.equal(weekStartOf('2026-11-30'), '2026-11-30'); // Monday stays
  assert.equal(weekStartOf('2026-12-06'), '2026-11-30'); // Sunday belongs to the week before
});

test('7-day window: one bucket per day, completed vs open, cancelled and out-of-range ignored', () => {
  const t = buildDashboardTrends({
    days: 7, today: '2026-12-03', driverNames: { d1: 'Marc' }, bills: [],
    jobs: [
      job('2026-12-03', 'COMPLETED', 'Roxboro', 'd1', 8),
      job('2026-12-03', 'ASSIGNED', 'Roxboro'),
      job('2026-11-27', 'APPROVED', 'Darche', 'd1', 4.5),
      job('2026-12-02', 'CANCELLED', 'Darche'),
      job('2026-11-26', 'COMPLETED', 'Too old', 'd1', 10), // outside the 7 days
      job('2026-12-04', 'SCHEDULED', 'Tomorrow'), // future
    ],
  });
  assert.equal(t.from, '2026-11-27');
  assert.equal(t.jobsPerDay.length, 7);
  assert.deepEqual(t.jobsPerDay.at(-1), { date: '2026-12-03', completed: 1, open: 1 });
  assert.deepEqual(t.jobsPerDay[0], { date: '2026-11-27', completed: 1, open: 0 });
  assert.deepEqual(t.totals, { jobs: 3, completed: 2, completionRate: 67, billed: 0, expenses: 0, hours: 12.5 });
  assert.deepEqual(t.driverHours, [{ driverId: 'd1', name: 'Marc', hours: 12.5, jobs: 2 }]);
  assert.deepEqual(t.topClients, [{ name: 'Roxboro', jobs: 2 }, { name: 'Darche', jobs: 1 }]);
});

test('billing (job bills) vs expenses (gas + other) per Monday week; rejected bills skipped', () => {
  const t = buildDashboardTrends({
    days: 7, today: '2026-12-03', driverNames: {}, jobs: [],
    bills: [
      { billDate: '2026-12-01', category: 'job', amount: 1200, status: 'approved' },
      { billDate: '2026-12-02', category: 'gas', amount: 300.5, status: 'submitted' },
      { billDate: '2026-11-28', category: 'other', amount: 40, status: 'approved' },
      { billDate: '2026-12-02', category: 'job', amount: 999, status: 'rejected' },
    ],
  });
  assert.deepEqual(t.moneyPerWeek, [
    { weekStart: '2026-11-23', billed: 0, expenses: 40 },
    { weekStart: '2026-11-30', billed: 1200, expenses: 300.5 },
  ]);
  assert.equal(t.totals.billed, 1200);
  assert.equal(t.totals.expenses, 340.5);
});

test('clients past the top N fold into "Other"', () => {
  const jobs = ['A', 'A', 'A', 'B', 'B', 'C', 'D'].map((c) => job('2026-12-03', 'ASSIGNED', c));
  const t = buildDashboardTrends({ days: 7, today: '2026-12-03', driverNames: {}, bills: [], jobs, topClientCount: 2 });
  assert.deepEqual(t.topClients, [{ name: 'A', jobs: 3 }, { name: 'B', jobs: 2 }, { name: 'Other', jobs: 2 }]);
});

test('previous period ends the day before the current window starts', async () => {
  const { previousPeriodEnd } = await import('../../src/domain/reports/trends.ts');
  assert.equal(previousPeriodEnd('2026-12-03', 7), '2026-11-26'); // current window 11-27 … 12-03
  assert.equal(previousPeriodEnd('2026-12-03', 30), '2026-11-03');
});

test('expiry state: expired, due within 30 days, or fine', async () => {
  const { expiryState } = await import('../../src/domain/reports/trends.ts');
  assert.equal(expiryState('2026-12-02', '2026-12-03'), 'expired');
  assert.equal(expiryState('2026-12-03', '2026-12-03'), 'soon');
  assert.equal(expiryState('2027-01-02', '2026-12-03'), 'soon');
  assert.equal(expiryState('2027-01-03', '2026-12-03'), null);
  assert.equal(expiryState(null, '2026-12-03'), null);
});

test('needs a driver / today pipeline', async () => {
  const { needsDriver, todayPipeline } = await import('../../src/domain/reports/trends.ts');
  assert.equal(needsDriver({ status: 'SCHEDULED', driverId: null }), true);
  assert.equal(needsDriver({ status: 'SCHEDULED', driverId: 'd1' }), false);
  assert.equal(needsDriver({ status: 'CANCELLED', driverId: null }), false);
  assert.equal(needsDriver({ status: 'COMPLETED', driverId: null }), false);
  assert.deepEqual(
    todayPipeline(['SCHEDULED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'WORKING', 'ON_BREAK', 'COMPLETED', 'CANCELLED'].map((status) => ({ status }))),
    { planned: 2, onTheWay: 2, working: 2, done: 1 },
  );
});
