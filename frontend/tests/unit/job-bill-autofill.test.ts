/** Job Bills auto-fill: sensible suggestions, and never overwriting what the user typed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySuggestions, endOfMonth, invoiceNumberFor, suggestFromJob, suggestRate, supplierFor, supplierForDriver } from '../../src/features/bills/jobBillAutofill.ts';

const FMJ_PARTNERS = { enabled: true, partners: [{ name: 'Abdul', color: 'red' as const }, { name: 'Elie', color: 'purple' as const }] };

test('supplier (FMJ, partners on): partner truck → partner, company truck → DRIVER - NAME', () => {
  assert.equal(supplierFor({ truck: { ownershipType: 'PARTNER', businessPartnerName: 'abdul' }, driverName: 'Alain', partners: FMJ_PARTNERS }), 'Abdul');
  assert.equal(supplierFor({ truck: { ownershipType: 'COMPANY', businessPartnerName: null }, driverName: 'Suji', partners: FMJ_PARTNERS }), 'DRIVER - SUJI');
  assert.equal(supplierFor({ truck: { ownershipType: 'PARTNER', businessPartnerName: 'Unknown' }, driverName: 'Papi', partners: FMJ_PARTNERS }), 'DRIVER - PAPI');
  assert.equal(supplierFor({ truck: null, driverName: 'Akila', partners: FMJ_PARTNERS }), 'DRIVER - AKILA');
  assert.equal(supplierFor({ truck: null, driverName: null, partners: FMJ_PARTNERS }), null);
});

test('supplier (other companies, partners off): always DRIVER - NAME', () => {
  assert.equal(supplierFor({ truck: { ownershipType: 'PARTNER', businessPartnerName: 'Abdul' }, driverName: 'Alain' }), 'DRIVER - ALAIN');
  assert.equal(supplierFor({ truck: { ownershipType: 'PARTNER', businessPartnerName: 'Abdul' }, driverName: 'Alain', partners: { enabled: false, partners: [] } }), 'DRIVER - ALAIN');
});

const job = {
  jobNumber: '25-104', clientNameSnapshot: 'AXO CONSTRUCTION', startTime: '21:00', endTime: '05:30',
  location: 'L.A. Hébert', jobType: 'Asphalte', assignedDriverId: 'drv1', assignedVehicleId: 'trk1',
  agreedRate: null, workHours: '8.50',
};

test('supplier follows the workbook "DRIVER - NAME" convention', () => {
  assert.equal(supplierForDriver('Suji'), 'DRIVER - SUJI');
  assert.equal(supplierForDriver('  '), null);
  assert.equal(supplierForDriver(null), null);
});

test('INVOICE DATE = last day of the bill month (leap years too)', () => {
  assert.equal(endOfMonth('2026-12-03'), '2026-12-31');
  assert.equal(endOfMonth('2026-02-10'), '2026-02-28');
  assert.equal(endOfMonth('2028-02-01'), '2028-02-29');
  assert.equal(endOfMonth('2026-04-30'), '2026-04-30');
  assert.equal(endOfMonth(''), null);
});

test('INVOICE NO. = DRIVER for driver work, cleared for a partner truck', () => {
  assert.equal(invoiceNumberFor('DRIVER - SUJI', 'Suji'), 'DRIVER');
  assert.equal(invoiceNumberFor('Abdul', 'Alain'), '');
  assert.equal(invoiceNumberFor(null, null), null);
});

test('job fields', () => {
  const s = suggestFromJob(job, 'by_hour');
  assert.equal(s.customerName, 'AXO CONSTRUCTION');
  assert.equal(s.workTime, '21:00 - 05:30');
  assert.equal(s.jobNumberRef, '25-104');
  assert.equal(s.driverId, 'drv1');
  assert.equal(s.vehicleId, 'trk1');
  assert.equal(s.quantityValue, '8.5');
  assert.equal(suggestFromJob(job, 'by_ton').quantityValue, null); // hours are not tonnes
  assert.equal(suggestFromJob({ jobNumber: 'X', client: { name: 'Bucaro' } }, 'by_hour').customerName, 'Bucaro');
});

test('PRODUIT comes from the product entered at dispatch, else the job type', () => {
  assert.equal(suggestFromJob({ ...job, materialText: ' MG-20 ' }, 'by_hour').productComment, 'MG-20');
  assert.equal(suggestFromJob(job, 'by_hour').productComment, 'Asphalte');
});

test('rate: agreed job rate first, else the latest bill for the same client and mode', () => {
  const bills = [
    { customerName: 'AXO Construction', jobBillMode: 'by_hour', billType: 'by_hour', rate: '130.00', billDate: '2026-05-01', createdAt: '2026-05-01T10:00:00Z' },
    { customerName: 'axo construction ', jobBillMode: 'by_hour', billType: 'by_hour', rate: '135.00', billDate: '2026-06-01', createdAt: '2026-06-01T10:00:00Z' },
    { customerName: 'AXO CONSTRUCTION', jobBillMode: 'by_ton', billType: 'by_ton', rate: '9.00', billDate: '2026-07-01', createdAt: '2026-07-01T10:00:00Z' },
    { customerName: 'Other', jobBillMode: 'by_hour', billType: 'by_hour', rate: '150.00', billDate: '2026-08-01', createdAt: '2026-08-01T10:00:00Z' },
  ];
  assert.equal(suggestRate({ job, customer: 'AXO CONSTRUCTION', mode: 'by_hour', bills }), '135.00');
  assert.equal(suggestRate({ job, customer: 'AXO CONSTRUCTION', mode: 'by_ton', bills }), '9.00');
  assert.equal(suggestRate({ job: { ...job, agreedRate: '140' }, customer: 'AXO CONSTRUCTION', mode: 'by_hour', bills }), '140.00');
  assert.equal(suggestRate({ job: null, customer: 'Nobody', mode: 'by_hour', bills }), null);
  assert.equal(suggestRate({ job: null, customer: '', mode: 'by_hour', bills }), null);
});

test('suggestions fill empty or previously auto-filled fields, never user edits', () => {
  const auto: Record<string, string> = {};
  let form = { supplierName: '', rate: '', customerName: 'Typed by user', paid: false };
  form = applySuggestions(form, { supplierName: 'DRIVER - SUJI', rate: '135.00', customerName: 'AXO' }, auto);
  assert.equal(form.supplierName, 'DRIVER - SUJI');
  assert.equal(form.rate, '135.00');
  assert.equal(form.customerName, 'Typed by user'); // user value kept

  // Driver changes → the auto value is replaced.
  form = applySuggestions(form, { supplierName: 'DRIVER - AKILA' }, auto);
  assert.equal(form.supplierName, 'DRIVER - AKILA');

  // User edits the rate → later suggestions leave it alone.
  form = { ...form, rate: '120.00' };
  form = applySuggestions(form, { rate: '140.00' }, auto);
  assert.equal(form.rate, '120.00');

  // Unknown keys and null suggestions are ignored.
  form = applySuggestions(form, { notAField: 'x', supplierName: null }, auto);
  assert.equal('notAField' in form, false);
  assert.equal(form.supplierName, 'DRIVER - AKILA');
});
