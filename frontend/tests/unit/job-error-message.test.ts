/**
 * Saving a job that clashes must say WHAT clashes (driver/truck, other job, client, time),
 * not just "SCHEDULE_CONFLICT".
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeJobError } from '../../src/features/dispatch/jobErrorMessage.ts';

const clash = {
  code: 'SCHEDULE_CONFLICT', messageKey: 'job.scheduleConflict',
  details: { resources: ['driver', 'vehicle'], driverName: 'Marc Tremblay', unitNumber: 'T-12', jobNumber: 'VF-20261203-001',
    title: null, clientName: 'Roxboro', location: '1200 Rue Sherbrooke O', date: '2026-12-03', startTime: '07:00', endTime: '15:00' },
};

test('schedule conflict names the driver, truck, other job, client and time (EN)', () => {
  const m = describeJobError(clash, false);
  for (const part of ['Driver Marc Tremblay', 'truck T-12', 'are already booked', 'VF-20261203-001', 'Roxboro', '2026-12-03 07:00–15:00', '1200 Rue Sherbrooke O']) assert.ok(m.includes(part), `${part} in: ${m}`);
  assert.ok(!m.includes('SCHEDULE_CONFLICT'));
});

test('schedule conflict in French, driver only', () => {
  const m = describeJobError({ ...clash, details: { ...clash.details, resources: ['driver'], unitNumber: null } }, true);
  assert.ok(m.startsWith('Conflit d’horaire : Le chauffeur Marc Tremblay est déjà réservé sur le travail VF-20261203-001'), m);
  assert.ok(!m.includes('camion T-12'));
});

test('maintenance conflict names the truck and the service', () => {
  const m = describeJobError({ code: 'VEHICLE_MAINTENANCE_CONFLICT', messageKey: 'x', details: { unitNumber: 'T-12', serviceType: 'Brakes', unavailableStart: null, unavailableEnd: null } }, false);
  assert.equal(m, 'Maintenance conflict: truck T-12 is in maintenance (Brakes). Pick another truck or another time.');
});

test('unknown errors fall back to code + key', () => {
  assert.equal(describeJobError({ code: 'SOMETHING', messageKey: 'job.x' }, false), 'SOMETHING: job.x');
});
