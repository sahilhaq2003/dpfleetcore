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
  /** Excel column width (characters), copied from docs/Dulan.xlsx. */
  width: number;
  /** Not in the manual workbook: the app's own bill fields, appended after the workbook columns. */
  extra?: boolean;
}

export const JOB_BILL_COLUMNS: readonly JobBillColumn[] = [
  { key: 'entryDate', header: 'DATE OF ENTRY', kind: 'date', width: 11.89 },
  { key: 'supplierInvoiceDate', header: 'INVOICE DATE', kind: 'date', width: 13.33 },
  { key: 'supplierInvoiceNumber', header: 'INVOICE NO.', kind: 'text', width: 22.66 },
  { key: 'supplier', header: 'SUPPLIER', kind: 'text', width: 29.55 },
  { key: 'customer', header: 'CLIENT', kind: 'text', width: 23.89 },
  { key: 'jobDescription', header: 'JOB DESCRIPTION', kind: 'text', width: 14.66 },
  { key: 'time', header: 'TIME', kind: 'text', width: 14.66 },
  { key: 'place', header: 'PLACE', kind: 'text', width: 99.89 },
  { key: 'jobNumber', header: 'JOB NUM.', kind: 'text', width: 23.89 },
  { key: 'truck', header: 'CAMION', kind: 'text', width: 23.89 },
  { key: 'workDate', header: 'DATE', kind: 'date', width: 14.66 },
  { key: 'billNumber', header: 'BILL NO.', kind: 'text', width: 23.89 },
  { key: 'productComment', header: 'PRODUIT/COMMENT', kind: 'text', width: 23.89 },
  { key: 'quantity', header: 'Heures/voyages', kind: 'number', width: 7.89 },
  { key: 'rate', header: 'Taux/H', kind: 'money', width: 12.89 },
  { key: 'lineTotal', header: 'Total', kind: 'money', width: 12.55 },
  { key: 'customerInvoiceNumber', header: 'INVOICE NUMBER', kind: 'text', width: 12 },
  { key: 'customerInvoiceDate', header: 'INVOICE DATE', kind: 'date', width: 13.33 },
  { key: 'invoiceTotal', header: 'TOTAL', kind: 'money', width: 16.44 },
  { key: 'comment', header: 'COMMENT', kind: 'text', width: 18.33 },
  // App fields kept from the original Job Bills list (after the workbook layout, so its order is unchanged).
  { key: 'driver', header: 'DRIVER', kind: 'text', width: 22, extra: true },
  { key: 'jobTitle', header: 'JOB TITLE', kind: 'text', width: 26, extra: true },
  { key: 'truckUnit', header: 'UNIT #', kind: 'text', width: 10, extra: true },
  { key: 'billType', header: 'TYPE', kind: 'text', width: 14, extra: true },
  { key: 'vendor', header: 'VENDOR', kind: 'text', width: 26, extra: true },
  { key: 'quantityUnit', header: 'QTY UNIT', kind: 'text', width: 10, extra: true },
  { key: 'amount', header: 'AMOUNT', kind: 'money', width: 14, extra: true },
  { key: 'status', header: 'STATUS', kind: 'text', width: 12, extra: true },
  { key: 'document', header: 'DOCUMENT', kind: 'text', width: 28, extra: true },
];

/** The 20 columns of the manual billing workbook, in its order. */
export const WORKBOOK_COLUMNS: readonly JobBillColumn[] = JOB_BILL_COLUMNS.filter((c) => !c.extra);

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
  // App fields (original Job Bills list)
  driverName?: string | null;
  jobTitle?: string | null;
  quantityUnit?: string | null;
  status?: string | null;
  /** Receipt file attached to the bill: its name, or true when the name is unknown. */
  document?: string | boolean | null;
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
    driver: text(bill.driverName),
    jobTitle: text(bill.jobTitle),
    truckUnit: text(bill.truckUnit),
    billType: text(bill.customBillType) ?? text(bill.billType),
    vendor: text(bill.vendor),
    quantityUnit: text(bill.quantityUnit),
    amount,
    status: text(bill.status),
    document: typeof bill.document === 'string' ? text(bill.document) ?? 'Yes' : bill.document ? 'Yes' : null,
  };
}

// ── Optional deduction & taxes (FMJ workbook Sheet1: Total → −5% → TOTAL → +GST +QST → TOTAL) ──

export interface JobBillTaxSettings {
  /** Off by default: the columns only appear once a company turns them on. */
  enabled: boolean;
  /** What the deduction is called on screen and in Excel (e.g. "Commission"). */
  deductionLabel: string;
  deductionPct: number;
  gstPct: number;
  qstPct: number;
}

export const DEFAULT_JOB_BILL_TAXES: JobBillTaxSettings = {
  enabled: false,
  deductionLabel: 'Deduction',
  deductionPct: 5,
  gstPct: 5,
  qstPct: 9.975,
};

const pct = (value: unknown, fallback: number): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 1000) / 1000 : fallback;
};

/** Read a stored setting defensively; anything missing or invalid falls back to the defaults. */
export function normalizeJobBillTaxes(value: unknown): JobBillTaxSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof JobBillTaxSettings, unknown>>;
  const label = typeof v.deductionLabel === 'string' ? v.deductionLabel.trim().slice(0, 40) : '';
  return {
    enabled: v.enabled === true,
    deductionLabel: label || DEFAULT_JOB_BILL_TAXES.deductionLabel,
    deductionPct: pct(v.deductionPct, DEFAULT_JOB_BILL_TAXES.deductionPct),
    gstPct: pct(v.gstPct, DEFAULT_JOB_BILL_TAXES.gstPct),
    qstPct: pct(v.qstPct, DEFAULT_JOB_BILL_TAXES.qstPct),
  };
}

const fmtPct = (n: number) => `${Number(n.toFixed(3))}%`;

/** The 5 calculated columns, labelled with the company's own name and percentages. */
export function jobBillTaxColumns(t: JobBillTaxSettings): JobBillColumn[] {
  return [
    { key: 'deduction', header: `${t.deductionLabel.toUpperCase()} ${fmtPct(t.deductionPct)}`, kind: 'money', width: 12.55 },
    { key: 'netTotal', header: 'NET TOTAL', kind: 'money', width: 12.55 },
    { key: 'gst', header: `TPS/GST ${fmtPct(t.gstPct)}`, kind: 'money', width: 9.11 },
    { key: 'qst', header: `TVQ/QST ${fmtPct(t.qstPct)}`, kind: 'money', width: 13.33 },
    { key: 'totalWithTax', header: 'TOTAL WITH TAX', kind: 'money', width: 15.44 },
  ];
}

export const TAX_COLUMN_KEYS = ['deduction', 'netTotal', 'gst', 'qst', 'totalWithTax'] as const;

/** Workbook columns, then the tax columns when enabled, then the app's own fields. */
export function jobBillColumnsFor(t: JobBillTaxSettings | null | undefined): JobBillColumn[] {
  const workbook = JOB_BILL_COLUMNS.filter((c) => !c.extra);
  const extras = JOB_BILL_COLUMNS.filter((c) => c.extra);
  return [...workbook, ...(t?.enabled ? jobBillTaxColumns(t) : []), ...extras];
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Deduction on TOTAL, then GST and QST on the net amount (both taxes on the same base, as in Quebec). */
export function jobBillTaxBreakdown(total: number | null, t: JobBillTaxSettings) {
  if (total === null) return { deduction: null, netTotal: null, gst: null, qst: null, totalWithTax: null };
  const deduction = cents(total * t.deductionPct / 100);
  const netTotal = cents(total - deduction);
  const gst = cents(netTotal * t.gstPct / 100);
  const qst = cents(netTotal * t.qstPct / 100);
  return { deduction, netTotal, gst, qst, totalWithTax: cents(netTotal + gst + qst) };
}

/** jobBillRow plus the tax columns when they are enabled. */
export function jobBillRowWithTaxes(bill: JobBillSource, t: JobBillTaxSettings | null | undefined): JobBillRow {
  const row = jobBillRow(bill);
  if (!t?.enabled) return row;
  const base = typeof row.invoiceTotal === 'number' ? row.invoiceTotal : null;
  return { ...row, ...jobBillTaxBreakdown(base, t) };
}
