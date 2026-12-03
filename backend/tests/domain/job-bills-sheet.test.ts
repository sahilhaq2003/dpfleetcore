/**
 * Job Bills sheet must match the manual workbook (docs/Dulan.xlsx): column order,
 * workbook wording for the billing mode, and Total = Heures/voyages × Taux/H.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOB_BILL_COLUMNS, jobBillRow, jobDescriptionFor } from '../../src/domain/export/jobBillsSheet.ts';

test('column order and headers follow the workbook', () => {
  assert.deepEqual(JOB_BILL_COLUMNS.map((c) => c.header), [
    'DATE OF ENTRY', 'INVOICE DATE', 'INVOICE NO.', 'SUPPLIER', 'CLIENT', 'JOB DESCRIPTION', 'TIME', 'PLACE',
    'JOB NUM.', 'CAMION', 'DATE', 'BILL NO.', 'PRODUIT/COMMENT', 'Heures/voyages', 'Taux/H', 'Total',
    'INVOICE NUMBER', 'INVOICE DATE', 'TOTAL', 'COMMENT',
  ]);
});

test('column keys are unique even though headers repeat', () => {
  const keys = JOB_BILL_COLUMNS.map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length);
});

test('billing mode uses the workbook wording', () => {
  assert.equal(jobDescriptionFor({ jobBillMode: 'by_hour', billType: 'by_hour' }), 'BY HOURS');
  assert.equal(jobDescriptionFor({ jobBillMode: 'by_ton', billType: 'by_ton' }), 'A TONNE');
  assert.equal(jobDescriptionFor({ jobBillMode: 'voyage', billType: 'voyage' }), 'AU VOYAGE');
  assert.equal(jobDescriptionFor({ jobBillMode: null, billType: 'custom', customBillType: 'Snow' }), 'SNOW');
});

test('row: totals, fallbacks and date keys', () => {
  const row = jobBillRow({
    createdAt: '2026-06-08T14:00:00.000Z',
    billDate: new Date('2026-05-19T00:00:00.000Z'),
    billType: 'by_hour', jobBillMode: 'by_hour',
    vendor: '9495-1381 QC INC', customerName: 'AXO CONSTRUCTION', workTime: '21:00 - 5:30',
    jobNumber: '25-104', truckPlate: 'LE66703', truckUnit: '#14', billNumber: '48894',
    quantityValue: '8.5', rate: '135.00', amount: null, notes: '  ',
  });
  assert.equal(row.entryDate, '2026-06-08');
  assert.equal(row.workDate, '2026-05-19');
  assert.equal(row.supplier, '9495-1381 QC INC');
  assert.equal(row.truck, 'LE66703');
  assert.equal(row.jobNumber, '25-104');
  assert.equal(row.lineTotal, 1147.5);
  assert.equal(row.invoiceTotal, 1147.5);
  assert.equal(row.comment, null);
});

test('recorded amount wins for TOTAL; missing rate leaves Total empty', () => {
  const row = jobBillRow({ createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'by_ton', quantityValue: '12', rate: null, amount: '900.00', supplierName: 'DRIVER - SUJI', vendor: 'ignored' });
  assert.equal(row.lineTotal, null);
  assert.equal(row.invoiceTotal, 900);
  assert.equal(row.supplier, 'DRIVER - SUJI');
});
