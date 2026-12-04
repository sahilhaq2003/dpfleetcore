/** Dispatch -> Job Bills mapping must identify and populate the exact dispatch row. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldsToWrite, jobBillFromJob } from '../../src/domain/billing/jobBillFromJob.ts';

test('completed dispatch details populate the expected spreadsheet fields', () => {
  const row = jobBillFromJob({
    job: {
      jobNumber: 'VF-20261130-250961',
      clientReference: 'CUSTOMER-REF-1',
      clientName: 'LOISELLE',
      serviceDate: '2026-11-30',
      startTime: '06:30',
      endTime: '16:00',
      location: '1040 Boulevard des Erables',
      jobType: 'Excavation',
      billingMethod: 'by_hour',
      workHours: '0.01',
      assignedDriverId: 'driver-1',
      assignedVehicleId: 'truck-2',
    },
    driverName: 'Dulan',
  });

  assert.equal(row.billDate, '2026-11-30');
  assert.equal(row.supplierInvoiceDate, '2026-11-30');
  assert.equal(row.supplierInvoiceNumber, 'DRIVER');
  assert.equal(row.supplierName, 'DRIVER - DULAN');
  assert.equal(row.customerName, 'LOISELLE');
  assert.equal(row.jobBillMode, 'by_hour');
  assert.equal(row.workTime, '06:30 - 16:00');
  assert.equal(row.workPlace, '1040 Boulevard des Erables');
  assert.equal(row.jobNumberRef, 'VF-20261130-250961');
  assert.equal(row.productComment, 'Excavation');
  assert.equal(row.quantityValue, '0.01');
  assert.equal(row.driverId, 'driver-1');
  assert.equal(row.vehicleId, 'truck-2');
});

test('dispatch auto-fill refreshes its own values but preserves manual edits', () => {
  const written = fieldsToWrite(
    { customerName: 'LOISELLE', workPlace: 'Typed place', workTime: '' },
    { customerName: 'LOISELLE INC.', workPlace: 'Dispatch place', workTime: '06:30 - 16:00' },
    { customerName: 'LOISELLE', workPlace: null },
  );
  assert.deepEqual(written, { customerName: 'LOISELLE INC.', workTime: '06:30 - 16:00' });
});
