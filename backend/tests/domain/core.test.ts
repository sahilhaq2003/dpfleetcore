import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { localToUtc, localDateKey, zoneOffsetMs } from '../../src/domain/time/zone.ts';
import { computeAssignmentDurations, secondsToHours, paidAndBillable, PROVISIONAL_PAID_TIME_POLICY, elapsedNow, hasOverlappingActiveJob, type TimeEvent } from '../../src/domain/time/engine.ts';
import { aggregateJobStatus, applyOfficeAction, applyTimeEvent } from '../../src/domain/status/assignment.ts';
import { timesheetStep, timesheetEditableBy, truckStep, workOrderStep, documentStep } from '../../src/domain/status/workflows.ts';
import { reconcileOfflineBatch } from '../../src/domain/sync/offline.ts';
import { dec, add, mul, toFixed, div } from '../../src/domain/money/decimal.ts';
import { convertToCad } from '../../src/domain/money/currency.ts';
import { estimateRevenue, totalsByBasis } from '../../src/domain/money/billing.ts';
import { resolvePermissions, canAccessDriverResource, driverPatchViolations, type Principal } from '../../src/domain/rbac/permissions.ts';
import { checkAssignment, resolveConflicts, recommendTrucks, type TruckInfo } from '../../src/domain/dispatch/conflicts.ts';
import { buildWeek, weekStartFor } from '../../src/domain/timesheet/weekly.ts';
import { toDelimited, guardText, selectRows, validateTemplate, DEFAULT_TICKET_TEMPLATE, TICKET_COLUMNS } from '../../src/domain/export/tabular.ts';
import { normalizeTicketNumber, ticketDuplicateKey, hammingHex, receiptDuplicateKey } from '../../src/domain/documents/duplicates.ts';

const TZ = 'America/Toronto';
const at = (y: number, mo: number, d: number, h: number, mi = 0): number => {
  const r = localToUtc({ year: y, month: mo, day: d, hour: h, minute: mi, second: 0 }, TZ);
  return r.utcMs;
};
let seq = 0;
const ev = (type: TimeEvent['type'], deviceAt: number, extra: Partial<TimeEvent> = {}): TimeEvent => {
  seq += 1;
  return { id: `e${seq}`, idempotencyKey: `k${seq}`, assignmentId: 'A1', driverId: 'D1', type, deviceAt, serverAt: deviceAt + 1000, ...extra };
};

describe('time zones', () => {
  test('Toronto offsets: winter -5h, summer -4h', () => {
    assert.equal(zoneOffsetMs(Date.UTC(2026, 0, 15, 12), TZ), -5 * 3600e3);
    assert.equal(zoneOffsetMs(Date.UTC(2026, 6, 15, 12), TZ), -4 * 3600e3);
  });
  test('fall-back hour is flagged ambiguous, earlier instant returned', () => {
    const r = localToUtc({ year: 2026, month: 11, day: 1, hour: 1, minute: 30, second: 0 }, TZ);
    assert.equal(r.resolution, 'ambiguous');
    assert.equal(new Date(r.utcMs).toISOString(), '2026-11-01T05:30:00.000Z');
  });
  test('spring-forward gap is flagged nonexistent', () => {
    const r = localToUtc({ year: 2026, month: 3, day: 8, hour: 2, minute: 30, second: 0 }, TZ);
    assert.equal(r.resolution, 'nonexistent');
    assert.equal(new Date(r.utcMs).toISOString(), '2026-03-08T07:30:00.000Z'); // 03:30 EDT
  });
});

describe('time engine (R-TIME-07..10)', () => {
  test('document example: 06:15–18:15 less 30 min = 11.50 h', () => {
    const events = [ev('START_JOB', at(2026, 11, 30, 6, 15)), ev('BREAK_START', at(2026, 11, 30, 12)), ev('BREAK_END', at(2026, 11, 30, 12, 30)), ev('FINISH_JOB', at(2026, 11, 30, 18, 15))];
    const { durations, errors } = computeAssignmentDurations(events);
    assert.deepEqual(errors, []);
    assert.equal(durations.netWorkSec, 41400);
    assert.equal(secondsToHours(durations.netWorkSec), '11.50');
  });
  test('no automatic lunch deduction: 06:15–18:15 without recorded break = 12.00', () => {
    const { durations } = computeAssignmentDurations([ev('START_JOB', at(2026, 7, 20, 6, 15)), ev('FINISH_JOB', at(2026, 7, 20, 18, 15))]);
    assert.equal(secondsToHours(durations.netWorkSec), '12.00');
  });
  test('multiple breaks and travel kept separate', () => {
    const events = [
      ev('EN_ROUTE', at(2026, 11, 30, 5, 20)), ev('START_JOB', at(2026, 11, 30, 6)),
      ev('BREAK_START', at(2026, 11, 30, 9)), ev('BREAK_END', at(2026, 11, 30, 9, 15)),
      ev('BREAK_START', at(2026, 11, 30, 12)), ev('BREAK_END', at(2026, 11, 30, 12, 30)),
      ev('FINISH_JOB', at(2026, 11, 30, 15, 45)),
    ];
    const { durations } = computeAssignmentDurations(events);
    assert.equal(durations.travelSec, 40 * 60);
    assert.equal(durations.breakSec, 45 * 60);
    assert.equal(durations.breakCount, 2);
    assert.equal(secondsToHours(durations.netWorkSec), '9.00');
    const pb = paidAndBillable(durations, PROVISIONAL_PAID_TIME_POLICY);
    assert.equal(pb.paidSec, durations.netWorkSec);
    const pb2 = paidAndBillable(durations, { ...PROVISIONAL_PAID_TIME_POLICY, travelIsPaid: true });
    assert.equal(pb2.paidSec, durations.netWorkSec + 2400);
    assert.equal(pb2.billableSec, durations.netWorkSec);
  });
  test('overnight shift from Registre allégé: Sun 20:30 → Mon 04:30 = 8.00', () => {
    const { durations } = computeAssignmentDurations([ev('START_JOB', at(2026, 7, 19, 20, 30)), ev('FINISH_JOB', at(2026, 7, 20, 4, 30))]);
    assert.equal(secondsToHours(durations.netWorkSec), '8.00');
  });
  test('DST fall-back night: 22:00 → 06:00 local is 9 real hours', () => {
    const { durations } = computeAssignmentDurations([ev('START_JOB', at(2026, 10, 31, 22)), ev('FINISH_JOB', at(2026, 11, 1, 6))]);
    assert.equal(secondsToHours(durations.netWorkSec), '9.00');
  });
  test('DST spring-forward night: 22:00 → 06:00 local is 7 real hours', () => {
    const { durations } = computeAssignmentDurations([ev('START_JOB', at(2026, 3, 7, 22)), ev('FINISH_JOB', at(2026, 3, 8, 6))]);
    assert.equal(secondsToHours(durations.netWorkSec), '7.00');
  });
  test('invalid sequences are reported: break before start, end non-existent break, finish on break, double start', () => {
    const t0 = at(2026, 11, 30, 6);
    const r1 = computeAssignmentDurations([ev('BREAK_START', t0)]);
    assert.equal(r1.errors[0]?.code, 'INVALID_TRANSITION');
    const r2 = computeAssignmentDurations([ev('START_JOB', t0), ev('BREAK_END', t0 + 60e3)]);
    assert.equal(r2.errors[0]?.code, 'INVALID_TRANSITION');
    const r3 = computeAssignmentDurations([ev('START_JOB', t0), ev('BREAK_START', t0 + 60e3), ev('FINISH_JOB', t0 + 120e3)]);
    assert.equal(r3.errors[0]?.code, 'INVALID_TRANSITION');
    assert.equal(r3.durations.complete, false);
    const r4 = computeAssignmentDurations([ev('START_JOB', t0), ev('START_JOB', t0 + 1000)]);
    assert.equal(r4.errors.length, 1);
  });
  test('superseded (corrected) events are excluded but kept', () => {
    const t0 = at(2026, 11, 30, 6);
    const r = computeAssignmentDurations([ev('START_JOB', t0, { supersededBy: 'c1' }), ev('START_JOB', t0 + 15 * 60e3), ev('FINISH_JOB', t0 + 3600e3)]);
    assert.equal(r.durations.netWorkSec, 45 * 60);
  });
  test('clock skew is flagged', () => {
    const t0 = at(2026, 11, 30, 6);
    const r = computeAssignmentDurations([ev('START_JOB', t0, { serverAt: t0 - 3600e3 })]);
    assert.equal(r.errors[0]?.code, 'CLOCK_SKEW');
  });
  test('elapsed display while on break', () => {
    const t0 = at(2026, 11, 30, 6);
    const { durations } = computeAssignmentDurations([ev('START_JOB', t0), ev('BREAK_START', t0 + 3600e3)]);
    const e = elapsedNow(durations, t0 + 3600e3 + 600e3);
    assert.deepEqual(e, { workSec: 3600, breakSec: 600 });
  });
  test('overlapping active job detection', () => {
    assert.equal(hasOverlappingActiveJob(['ASSIGNED', 'COMPLETED']), false);
    assert.equal(hasOverlappingActiveJob(['ON_BREAK']), true);
  });
});

describe('status machines', () => {
  test('no accept/reject: ASSIGNED → START_JOB directly; EN_ROUTE optional', () => {
    assert.deepEqual(applyTimeEvent('ASSIGNED', 'START_JOB'), { ok: true, to: 'IN_PROGRESS' });
    assert.equal(applyOfficeAction('COMPLETED', 'CANCEL').ok, false);
  });
  test('aggregate job status', () => {
    assert.equal(aggregateJobStatus([]), 'DRAFT');
    assert.equal(aggregateJobStatus(['ASSIGNED', 'ASSIGNED']), 'ASSIGNED');
    assert.equal(aggregateJobStatus(['ASSIGNED', 'IN_PROGRESS']), 'IN_PROGRESS');
    assert.equal(aggregateJobStatus(['ON_BREAK', 'ON_BREAK']), 'ON_BREAK');
    assert.equal(aggregateJobStatus(['COMPLETED', 'VERIFIED']), 'COMPLETED');
    assert.equal(aggregateJobStatus(['CANCELLED', 'VERIFIED']), 'VERIFIED');
    assert.equal(aggregateJobStatus(['CANCELLED', 'CANCELLED']), 'CANCELLED');
  });
  test('timesheet lock and reopen', () => {
    assert.equal(timesheetEditableBy('APPROVED', 'OFFICE'), false);
    assert.equal(timesheetEditableBy('SUBMITTED', 'DRIVER'), false);
    const r = timesheetStep('APPROVED', 'REOPEN');
    assert.ok(r.ok && r.requires?.includes('timesheets.reopen'));
    assert.equal(timesheetStep('DRAFT', 'APPROVE').ok, false);
  });
  test('work order completion does not release the truck', () => {
    assert.deepEqual(workOrderStep('IN_PROGRESS', 'COMPLETE'), { ok: true, to: 'COMPLETED' });
    const r = truckStep('IN_GARAGE', 'RELEASE');
    assert.ok(r.ok && r.requires === 'trucks.release');
    assert.equal(truckStep('IN_GARAGE', 'ASSIGN').ok, false);
  });
  test('document OCR states', () => {
    assert.equal(documentStep('UPLOADED', 'ENQUEUE').ok, true);
    assert.equal(documentStep('PROCESSING_FAILED', 'VERIFY').ok, true);
    assert.equal(documentStep('VERIFIED', 'START').ok, false);
  });
});

describe('offline synchronization', () => {
  const ctx = { assignmentId: 'A1', driverId: 'D1', baseStatus: 'ASSIGNED' as const, currentDriverId: 'D1' };
  test('out-of-order batch accepted in device order; replay is duplicate', () => {
    const t0 = at(2026, 11, 30, 6);
    const s = ev('START_JOB', t0); const b1 = ev('BREAK_START', t0 + 3600e3); const b2 = ev('BREAK_END', t0 + 4000e3); const f = ev('FINISH_JOB', t0 + 9000e3);
    const r1 = reconcileOfflineBatch(ctx, [], [f, b2, s, b1]);
    assert.equal(r1.accepted.length, 4);
    const r2 = reconcileOfflineBatch(ctx, r1.accepted, [s, f]);
    assert.deepEqual(r2.results.map((x) => x.outcome), ['DUPLICATE', 'DUPLICATE']);
  });
  test('reassigned or cancelled assignment yields conflict, not silent apply', () => {
    const t0 = at(2026, 11, 30, 6);
    assert.equal(reconcileOfflineBatch({ ...ctx, currentDriverId: 'D2' }, [], [ev('START_JOB', t0)]).results[0]?.outcome, 'CONFLICT');
    assert.equal(reconcileOfflineBatch({ ...ctx, baseStatus: 'CANCELLED' }, [], [ev('START_JOB', t0)]).results[0]?.outcome, 'CONFLICT');
  });
  test('invalid merged sequence rejected individually', () => {
    const t0 = at(2026, 11, 30, 6);
    const r = reconcileOfflineBatch(ctx, [], [ev('START_JOB', t0), ev('BREAK_END', t0 + 1000)]);
    assert.deepEqual(r.results.map((x) => x.outcome), ['ACCEPTED', 'REJECTED']);
  });
});

describe('money and billing', () => {
  test('decimal arithmetic avoids float error', () => {
    assert.equal(toFixed(add(dec('0.1'), dec('0.2')), 2), '0.30');
    assert.equal(toFixed(mul(dec('412.537'), dec('1.789')), 2), '738.03');
    assert.equal(toFixed(div(dec('10'), dec('3')), 4), '3.3333');
    assert.equal(toFixed(dec('-2.345'), 2), '-2.35');
    assert.throws(() => dec(0.1));
  });
  test('USD receipt is never assumed CAD', () => {
    assert.deepEqual(convertToCad('100.00', 'USD', '2026-11-30', []), { status: 'NOT_CONVERTED', reason: 'NO_APPROVED_RATE' });
    const rates = [
      { id: 'r1', from: 'USD' as const, to: 'CAD' as const, effectiveDate: '2026-11-01', rate: '1.3950', approved: true },
      { id: 'r2', from: 'USD' as const, to: 'CAD' as const, effectiveDate: '2026-11-29', rate: '1.4100', approved: false },
      { id: 'r3', from: 'USD' as const, to: 'CAD' as const, effectiveDate: '2026-12-15', rate: '1.5000', approved: true },
    ];
    assert.deepEqual(convertToCad('100.00', 'USD', '2026-11-30', rates), { status: 'CONVERTED', amount: '139.50', rateId: 'r1', rate: '1.3950' });
    assert.equal(convertToCad('10', null, '2026-11-30', rates).status, 'NOT_CONVERTED');
  });
  test('revenue only from approved rates; units never mixed', () => {
    assert.equal(estimateRevenue({ basis: 'HOURLY', billableSec: 41400, tonnes: null, trips: null, rate: '120', rateApproved: false, verified: true }).reason, 'NO_APPROVED_RATE');
    assert.equal(estimateRevenue({ basis: 'HOURLY', billableSec: 41400, tonnes: null, trips: null, rate: '120', rateApproved: true, verified: true }).amount, '1380.00');
    const t = totalsByBasis([
      { basis: 'HOURLY', billableSec: 41400, tonnes: null, trips: null, rate: null, rateApproved: false, verified: true },
      { basis: 'PER_TONNE', billableSec: 0, tonnes: '32.450', trips: null, rate: '9.5', rateApproved: true, verified: true },
      { basis: 'PER_TRIP', billableSec: 0, tonnes: null, trips: 4, rate: null, rateApproved: false, verified: true },
      { basis: 'PER_TRIP', billableSec: 0, tonnes: null, trips: 9, rate: null, rateApproved: false, verified: false },
    ]);
    assert.equal(t.hourly.hours, '11.50');
    assert.equal(t.perTonne.tonnes, '32.450');
    assert.equal(t.perTrip.trips, 4);
    assert.equal(t.estimatedRevenueCad, '308.28');
    assert.equal(t.recordsWithoutApprovedRate, 2);
  });
});

describe('RBAC', () => {
  const driver: Principal = { userId: 'u1', roles: ['DRIVER'], permissions: resolvePermissions(['DRIVER']), driverId: 'D1' };
  const office: Principal = { userId: 'u2', roles: ['OFFICE_STAFF'], permissions: resolvePermissions(['OFFICE_STAFF']), driverId: null };
  const garage: Principal = { userId: 'u3', roles: ['GARAGE_SUPERVISOR'], permissions: resolvePermissions(['GARAGE_SUPERVISOR']), driverId: null };
  test('driver isolation and office-wide visibility (AT-09)', () => {
    assert.equal(canAccessDriverResource(driver, 'D1', 'time.read.all', 'time.record.own'), true);
    assert.equal(canAccessDriverResource(driver, 'D2', 'time.read.all', 'time.record.own'), false);
    assert.equal(canAccessDriverResource(office, 'D2', 'time.read.all', 'time.record.own'), true);
    assert.equal(canAccessDriverResource(garage, 'D2', 'time.read.all', 'time.record.own'), false);
  });
  test('driver cannot change client, truck, rate or assignment', () => {
    assert.deepEqual(driverPatchViolations({ notes: 'x', truckId: 't9', rate: '1' }), ['truckId', 'rate']);
  });
  test('admin has no driver-own permissions; management can read audit', () => {
    const admin = resolvePermissions(['DISPATCHER_ADMIN']);
    assert.ok(admin.has('jobs.override_conflict') && !admin.has('time.record.own'));
    assert.ok(resolvePermissions(['MANAGEMENT']).has('audit.read'));
    assert.ok(!resolvePermissions(['OFFICE_STAFF']).has('users.manage'));
  });
});

describe('dispatch safeguards (AT-07)', () => {
  const base = { assignmentId: null, jobId: 'J2', driverId: 'D1', driverActive: true, requiredEquipmentTypeId: 'EQ3', startAt: at(2026, 11, 30, 6), endAt: at(2026, 11, 30, 16) };
  const truck = (status: TruckInfo['status'], eq = 'EQ3'): TruckInfo => ({ id: 'T1', status, equipmentTypeId: eq, compatibleEquipmentTypeIds: [], maintenanceWindows: [] });
  const bookings = [{ assignmentId: 'X', jobId: 'J1', driverId: 'D1', truckId: 'T9', startAt: at(2026, 11, 30, 5), endAt: at(2026, 11, 30, 9), cancelled: false }];
  test('overlapping driver → warning; override needs permission + reason', () => {
    const c = checkAssignment({ ...base, truckId: 'T1' }, bookings, truck('AVAILABLE'));
    assert.deepEqual(c.map((x) => x.code), ['DRIVER_OVERLAP']);
    assert.equal(resolveConflicts(c, { hasOverridePermission: true, reason: null }).allowed, false);
    assert.equal(resolveConflicts(c, { hasOverridePermission: false, reason: 'client request' }).allowed, false);
    assert.deepEqual(resolveConflicts(c, { hasOverridePermission: true, reason: 'client request' }), { allowed: true, requiresAudit: true, blocking: [] });
  });
  test('garage truck warns, out-of-service blocks, equipment mismatch warns', () => {
    assert.equal(checkAssignment({ ...base, driverId: 'D5', truckId: 'T1' }, [], truck('IN_GARAGE'))[0]?.severity, 'WARN');
    const oos = checkAssignment({ ...base, driverId: 'D5', truckId: 'T1' }, [], truck('OUT_OF_SERVICE'));
    assert.equal(resolveConflicts(oos, { hasOverridePermission: true, reason: 'urgent job' }).allowed, false);
    assert.equal(checkAssignment({ ...base, driverId: 'D5', truckId: 'T1' }, [], truck('AVAILABLE', 'EQ10'))[0]?.code, 'EQUIPMENT_MISMATCH');
  });
  test('same driver twice on one job is blocked', () => {
    const c = checkAssignment({ ...base, jobId: 'J1', truckId: 'T1' }, bookings, truck('AVAILABLE'));
    assert.equal(c[0]?.code, 'DUPLICATE_ASSIGNMENT');
  });
  test('recommendations rank conflict-free exact matches first and explain why', () => {
    const recs = recommendTrucks(base, [
      { id: 'T1', status: 'IN_GARAGE', equipmentTypeId: 'EQ3', compatibleEquipmentTypeIds: [], maintenanceWindows: [] },
      { id: 'T2', status: 'AVAILABLE', equipmentTypeId: 'EQ3', compatibleEquipmentTypeIds: [], maintenanceWindows: [] },
      { id: 'T3', status: 'OUT_OF_SERVICE', equipmentTypeId: 'EQ3', compatibleEquipmentTypeIds: [], maintenanceWindows: [] },
    ], []);
    assert.deepEqual(recs.map((r) => r.truckId), ['T2', 'T1']);
    assert.ok(recs[0]!.reasons.includes('rec.noConflicts'));
  });
});

describe('weekly timesheet (R-TS-01..05)', () => {
  test('Sunday-start week with overnight shift on start day and empty days included', () => {
    const ws = weekStartFor('2026-07-22', 0);
    assert.equal(ws, '2026-07-19');
    const sun = { assignmentId: 'A', jobId: 'J', jobReference: '26-086', startAt: at(2026, 7, 19, 20, 30), finishAt: at(2026, 7, 20, 4, 30), travelSec: 0, breakSec: 0, netWorkSec: 8 * 3600, paidSec: 8 * 3600, documentIds: [] };
    const mon = { ...sun, assignmentId: 'B', startAt: at(2026, 7, 20, 6, 15), finishAt: at(2026, 7, 20, 18, 15), breakSec: 1800, netWorkSec: 41400, paidSec: 41400 };
    const w = buildWeek(ws, TZ, [mon, sun]);
    assert.equal(w.days.length, 7);
    assert.equal(w.days[0]!.date, '2026-07-19');
    assert.equal(w.days[0]!.shifts[0]!.endsNextDay, true);
    assert.equal(w.days[0]!.firstStart, '20:30');
    assert.equal(w.days[1]!.firstStart, '06:15');
    assert.equal(w.days[6]!.shifts.length, 0);
    assert.equal(w.totals.netWorkSec, 8 * 3600 + 41400);
    assert.equal(localDateKey(sun.finishAt, TZ), '2026-07-20');
  });
  test('configurable Monday start', () => {
    assert.equal(weekStartFor('2026-07-19', 1), '2026-07-13');
  });
});

describe('exports (AT-06)', () => {
  test('formula injection guarded; numbers stay numeric; one row per ticket; verified only', () => {
    assert.equal(guardText('=HYPERLINK("x")'), `'=HYPERLINK("x")`);
    const tickets = [{ ticketId: 't1', verified: true }, { ticketId: 't1', verified: true }, { ticketId: 't2', verified: false }];
    assert.equal(selectRows(tickets).length, 1);
    const headers = Object.fromEntries(TICKET_COLUMNS.map((c) => [c, c])) as Record<(typeof TICKET_COLUMNS)[number], string>;
    const csv = toDelimited([{ stableId: 'TKT-000001', date: '2026-06-16', client: '=cmd', site: 'Kirkland, QC', ticketHours: '9.50', tonnes: null, trips: 4 }], ['date', 'client', 'site', 'ticketHours', 'tonnes', 'trips'], headers);
    assert.equal(csv, 'ID,date,client,site,ticketHours,tonnes,trips\r\nTKT-000001,2026-06-16,\'=cmd,"Kirkland, QC",9.50,,4\r\n');
    assert.throws(() => toDelimited([{ stableId: 'x', ticketHours: '9,5 h' }], ['ticketHours'], headers));
  });
  test('template validation', () => {
    assert.equal(validateTemplate(['date', 'bogus']).ok, false);
    assert.equal(validateTemplate(['date', 'date']).ok, false);
    assert.equal(validateTemplate([...DEFAULT_TICKET_TEMPLATE]).ok, true);
  });
});

describe('duplicates', () => {
  test('ticket number normalization and issuer scoping', () => {
    assert.equal(normalizeTicketNumber('No. billet 58751'), '58751');
    assert.equal(normalizeTicketNumber('587S1'), '58751');
    assert.equal(ticketDuplicateKey('FMJ', ' 58 751 '), 'FMJ:58751');
    assert.equal(ticketDuplicateKey('FMJ', ''), null);
  });
  test('receipt key and perceptual hash distance', () => {
    assert.equal(receiptDuplicateKey({ supplier: 'Pétro-Canada', receiptNumber: '0012 34', date: '2026-11-30', total: '412.50' }), 'PETROCANADA:001234:2026-11-30:412.50');
    assert.equal(hammingHex('ffffffffffffffff', 'fffffffffffffffe'), 1);
  });
});
