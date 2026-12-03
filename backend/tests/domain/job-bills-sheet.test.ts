/**
 * Job Bills sheet must match the manual workbook (docs/Dulan.xlsx): column order,
 * workbook wording for the billing mode, and Total = Heures/voyages × Taux/H.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOB_BILL_COLUMNS, WORKBOOK_COLUMNS, jobBillRow, jobDescriptionFor } from '../../src/domain/export/jobBillsSheet.ts';

test('column order and headers follow the workbook', () => {
  assert.deepEqual(WORKBOOK_COLUMNS.map((c) => c.header), [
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

test('original Job Bills fields are kept after the workbook columns', () => {
  assert.deepEqual(JOB_BILL_COLUMNS.slice(0, 20).map((c) => c.key), WORKBOOK_COLUMNS.map((c) => c.key));
  assert.deepEqual(JOB_BILL_COLUMNS.slice(20).map((c) => c.header), ['DRIVER', 'JOB TITLE', 'UNIT #', 'TYPE', 'VENDOR', 'QTY UNIT', 'AMOUNT', 'STATUS', 'DOCUMENT']);
  const row = jobBillRow({
    createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'by_hour', vendor: 'Vendor Inc', amount: '1200.50',
    driverName: 'Suji', jobTitle: 'Asphalte Dickson', truckUnit: '#03', quantityUnit: 'hours', status: 'approved', document: 'ticket.pdf',
  });
  assert.equal(row.driver, 'Suji');
  assert.equal(row.jobTitle, 'Asphalte Dickson');
  assert.equal(row.truckUnit, '#03');
  assert.equal(row.billType, 'by_hour');
  assert.equal(row.vendor, 'Vendor Inc');
  assert.equal(row.quantityUnit, 'hours');
  assert.equal(row.amount, 1200.5);
  assert.equal(row.status, 'approved');
  assert.equal(row.document, 'ticket.pdf');
  assert.equal(jobBillRow({ createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'x', document: true }).document, 'Yes');
  assert.equal(jobBillRow({ createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'x' }).document, null);
});

test('deduction + taxes: off by default, workbook maths when on', async () => {
  const m = await import('../../src/domain/export/jobBillsSheet.ts');
  assert.equal(m.DEFAULT_JOB_BILL_TAXES.enabled, false);
  assert.equal(m.jobBillColumnsFor(m.DEFAULT_JOB_BILL_TAXES).length, 29);
  const on = m.normalizeJobBillTaxes({ enabled: true, deductionLabel: ' Commission ', deductionPct: 5, gstPct: 5, qstPct: 9.975 });
  const cols = m.jobBillColumnsFor(on);
  assert.equal(cols.length, 34);
  assert.deepEqual(cols.slice(20, 25).map((c) => c.header), ['COMMISSION 5%', 'NET TOTAL', 'TPS/GST 5%', 'TVQ/QST 9.975%', 'TOTAL WITH TAX']);
  assert.equal(cols[25]!.key, 'driver'); // app fields stay last
  // Workbook row: Total 1000 → −50 → 950 → +47.50 +94.76 → 1092.26
  assert.deepEqual(m.jobBillTaxBreakdown(1000, on), { deduction: 50, netTotal: 950, gst: 47.5, qst: 94.76, totalWithTax: 1092.26 });
  const row = m.jobBillRowWithTaxes({ createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'by_hour', quantityValue: '8', rate: '125' }, on);
  assert.equal(row.invoiceTotal, 1000);
  assert.equal(row.totalWithTax, 1092.26);
  assert.equal(m.jobBillRowWithTaxes({ createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'x' }, on).netTotal, null);
  assert.equal('gst' in m.jobBillRowWithTaxes({ createdAt: '2026-01-01', billDate: '2026-01-02', billType: 'x' }, m.DEFAULT_JOB_BILL_TAXES), false);
});

test('tax settings are validated, invalid values fall back to defaults', async () => {
  const m = await import('../../src/domain/export/jobBillsSheet.ts');
  assert.deepEqual(m.normalizeJobBillTaxes(null), m.DEFAULT_JOB_BILL_TAXES);
  const t = m.normalizeJobBillTaxes({ enabled: 'yes', deductionLabel: '', deductionPct: -1, gstPct: 150, qstPct: '9.9751' });
  assert.equal(t.enabled, false);
  assert.equal(t.deductionLabel, 'Deduction');
  assert.equal(t.deductionPct, 5);
  assert.equal(t.gstPct, 5);
  assert.equal(t.qstPct, 9.975);
});
