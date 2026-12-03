// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Job Bills spreadsheet — the manual billing workbook layout (docs/Dulan.xlsx).
 * One definition drives both the on-screen spreadsheet and the .xlsx download,
 * so the column order, labels and computed totals can never drift apart.
 *
 * Column order follows the FMJ workbook: supplier side (who did the work), the job line,
 * then the customer invoice. Headers are the workbook's own (French/English mix kept as-is).
 */

export type JobBillCellKind = 'date' | 'text' | 'number' | 'money';

export interface JobBillColumn {
  /** Unique, stable key (workbook headers repeat: two "INVOICE DATE", "Total" vs "TOTAL"). */
  key: string;
  header: string;
  kind: JobBillCellKind;
  /** Excel column width (characters), taken from the reference workbook. */
  width: number;
}

export const JOB_BILL_COLUMNS: readonly JobBillColumn[] = [
  { key: 'entryDate', header: 'DATE OF ENTRY', kind: 'date', width: 13 },
  { key: 'supplierInvoiceDate', header: 'INVOICE DATE', kind: 'date', width: 13 },
  { key: 'supplierInvoiceNumber', header: 'INVOICE NO.', kind: 'text', width: 15 },
  { key: 'supplier', header: 'SUPPLIER', kind: 'text', width: 32 },
  { key: 'customer', header: 'CLIENT', kind: 'text', width: 26 },
  { key: 'jobDescription', header: 'JOB DESCRIPTION', kind: 'text', width: 16 },
  { key: 'time', header: 'TIME', kind: 'text', width: 14 },
  { key: 'place', header: 'PLACE', kind: 'text', width: 48 },
  { key: 'jobNumber', header: 'JOB NUM.', kind: 'text', width: 14 },
  { key: 'truck', header: 'CAMION', kind: 'text', width: 16 },
  { key: 'workDate', header: 'DATE', kind: 'date', width: 13 },
  { key: 'billNumber', header: 'BILL NO.', kind: 'text', width: 14 },
  { key: 'productComment', header: 'PRODUIT/COMMENT', kind: 'text', width: 22 },
  { key: 'quantity', header: 'Heures/voyages', kind: 'number', width: 14 },
  { key: 'rate', header: 'Taux/H', kind: 'money', width: 13 },
  { key: 'lineTotal', header: 'Total', kind: 'money', width: 14 },
  { key: 'customerInvoiceNumber', header: 'INVOICE NUMBER', kind: 'text', width: 17 },
  { key: 'customerInvoiceDate', header: 'INVOICE DATE', kind: 'date', width: 13 },
  { key: 'invoiceTotal', header: 'TOTAL', kind: 'money', width: 15 },
  { key: 'comment', header: 'COMMENT', kind: 'text', width: 30 },
];

/** Workbook wording for the job billing mode (column JOB DESCRIPTION). */
export const JOB_DESCRIPTION_LABELS: Readonly<Record<string, string>> = {
  by_hour: 'BY HOURS',
  by_ton: 'A TONNE',
  voyage: 'AU VOYAGE',
};

/** The bill fields the sheet reads. Dates may be ISO strings or Date objects. */
export interface JobBillSource {
  createdAt: string | Date;
  entryDate?: string | Date | null;
  supplierInvoiceDate?: string | Date | null;
  supplierInvoiceNumber?: string | null;
  supplierName?: string | null;
  vendor?: string | null;
  customerName?: string | null;
  jobBillMode?: string | null;
  billType: string;
  customBillType?: string | null;
  workTime?: string | null;
  workPlace?: string | null;
  jobNumberRef?: string | null;
  jobNumber?: string | null;
  truckPlate?: string | null;
  truckUnit?: string | null;
  billDate: string | Date;
  billNumber?: string | null;
  productComment?: string | null;
  quantityValue?: string | number | { toString(): string } | null;
  rate?: string | number | { toString(): string } | null;
  amount?: string | number | { toString(): string } | null;
  customerInvoiceNumber?: string | null;
  customerInvoiceDate?: string | Date | null;
  notes?: string | null;
}

export type JobBillCell = string | number | null;
/** Row keyed by column key: dates as 'YYYY-MM-DD', money/number as numbers, empty as null. */
export type JobBillRow = Record<string, JobBillCell>;

function dateKey(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const iso = value instanceof Date ? value.toISOString() : String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
}

function num(value: JobBillSource['amount']): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value));
  return Number.isFinite(n) ? n : null;
}

function text(value: string | null | undefined): string | null {
  const t = value?.trim();
  return t ? t : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function jobDescriptionFor(bill: Pick<JobBillSource, 'jobBillMode' | 'billType' | 'customBillType'>): string {
  const mode = bill.jobBillMode || bill.billType;
  return JOB_DESCRIPTION_LABELS[mode] ?? (text(bill.customBillType) ?? mode).toUpperCase();
}

/**
 * Build one sheet row. Total = Heures/voyages × Taux/H (as in the workbook); TOTAL is the
 * invoiced amount when recorded, otherwise the line total.
 */
export function jobBillRow(bill: JobBillSource): JobBillRow {
  const quantity = num(bill.quantityValue);
  const rate = num(bill.rate);
  const lineTotal = quantity !== null && rate !== null ? round2(quantity * rate) : null;
  const amount = num(bill.amount);
  return {
    entryDate: dateKey(bill.entryDate) ?? dateKey(bill.createdAt),
    supplierInvoiceDate: dateKey(bill.supplierInvoiceDate),
    supplierInvoiceNumber: text(bill.supplierInvoiceNumber),
    supplier: text(bill.supplierName) ?? text(bill.vendor),
    customer: text(bill.customerName),
    jobDescription: jobDescriptionFor(bill),
    time: text(bill.workTime),
    place: text(bill.workPlace),
    jobNumber: text(bill.jobNumberRef) ?? text(bill.jobNumber),
    truck: text(bill.truckPlate) ?? text(bill.truckUnit),
    workDate: dateKey(bill.billDate),
    billNumber: text(bill.billNumber),
    productComment: text(bill.productComment),
    quantity,
    rate,
    lineTotal,
    customerInvoiceNumber: text(bill.customerInvoiceNumber),
    customerInvoiceDate: dateKey(bill.customerInvoiceDate),
    invoiceTotal: amount ?? lineTotal,
    comment: text(bill.notes),
  };
}
