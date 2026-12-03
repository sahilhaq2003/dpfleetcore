import { useMemo } from 'react';
import { Eye } from 'lucide-react';
import {
  jobBillColumnsFor,
  jobBillRowWithTaxes,
  type JobBillCell,
  type JobBillColumn,
  type JobBillSource,
  type JobBillTaxSettings,
} from '../../shared/export/jobBillsSheet.ts';

export interface JobBillSheetItem extends Omit<JobBillSource, 'jobNumber' | 'truckPlate' | 'truckUnit' | 'driverName' | 'jobTitle' | 'document'> {
  id: string;
  job?: { jobNumber: string; title?: string | null } | null;
  vehicle?: { plate: string; unitNumber: string } | null;
  driver?: { fullName: string } | null;
  filePath?: string | null;
  originalName?: string | null;
}

/** Columns A–O are yellow while a line is not invoiced to the customer, as in docs/Dulan.xlsx. */
const PENDING_COLUMNS = 15;
/** Excel width (characters) → pixels, capped so very wide workbook columns (PLACE) stay readable. */
const px = (column: JobBillColumn) => Math.min(Math.max(Math.round(column.width * 7.5), 72), column.key === 'place' ? 380 : 260);
const SUM_KEYS = new Set(['quantity', 'lineTotal', 'invoiceTotal', 'amount', 'deduction', 'netTotal', 'gst', 'qst', 'totalWithTax']);

const STATUS_CLASS: Record<string, string> = {
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
  submitted: 'bg-blue-100 text-blue-800',
};

/**
 * Job Bills on screen with exactly the columns, order and look of the Excel download
 * (docs/Dulan.xlsx): blue header, grid lines, yellow not-yet-invoiced lines.
 */
export function JobBillsSheetTable({ bills, fr, currency, onViewDocument, taxes }: {
  bills: JobBillSheetItem[];
  fr: boolean;
  currency: string;
  /** Opens the bill's receipt (same viewer as the "By driver" list). */
  onViewDocument?: (billId: string) => void;
  /** Company deduction & taxes; their columns appear only when enabled. */
  taxes?: JobBillTaxSettings | null;
}) {
  const locale = fr ? 'fr-CA' : 'en-CA';
  const columns = useMemo(() => jobBillColumnsFor(taxes), [taxes]);
  const money = useMemo(
    () => new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'CAD', minimumFractionDigits: 2 }),
    [locale, currency],
  );
  const rows = useMemo(
    () => [...bills]
      .sort((a, b) => String(a.billDate).localeCompare(String(b.billDate)))
      .map((bill) => ({
        id: bill.id,
        row: jobBillRowWithTaxes({
          ...bill,
          jobNumber: bill.job?.jobNumber ?? null,
          jobTitle: bill.job?.title ?? null,
          driverName: bill.driver?.fullName ?? null,
          truckPlate: bill.vehicle?.plate ?? null,
          truckUnit: bill.vehicle?.unitNumber ?? null,
          document: bill.filePath ? bill.originalName || true : null,
        }, taxes),
      })),
    [bills, taxes],
  );
  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    for (const { row } of rows) {
      for (const key of SUM_KEYS) {
        const v = row[key];
        if (typeof v === 'number') t[key] = (t[key] ?? 0) + v;
      }
    }
    return t;
  }, [rows]);

  const format = (column: JobBillColumn, value: JobBillCell | undefined): string => {
    if (value === null || value === undefined || value === '') return '';
    if (column.kind === 'money' && typeof value === 'number') return money.format(value);
    if (column.kind === 'number' && typeof value === 'number') return value.toLocaleString(locale, { maximumFractionDigits: 3 });
    return String(value);
  };

  const headCell = 'border-2 border-[#CCCCCC] bg-[#6D9EEB] px-2 py-1.5 text-left align-bottom font-bold text-black whitespace-normal leading-tight';
  const bodyCell = 'border border-[#D9D9D9] px-2 py-1 text-left whitespace-nowrap overflow-hidden text-ellipsis';
  const rowNumCell = 'sticky left-0 z-10 w-10 min-w-10 border border-[#D9D9D9] bg-[#F3F3F3] px-1 text-center text-[10px] text-zinc-500';

  return (
    <div className="rounded-lg border border-[#BFBFBF] bg-white text-black shadow-sm">
      <div className="max-h-[72vh] overflow-auto overscroll-contain" role="region" aria-label={fr ? 'Feuille des factures de travail' : 'Job bills spreadsheet'} tabIndex={0}>
        <table className="border-separate border-spacing-0 text-[12px] tabular-nums" style={{ fontFamily: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif' }}>
          <thead>
            <tr>
              <th className={`${rowNumCell} top-0 z-30 border-2 border-[#CCCCCC] bg-[#E7E6E6]`} aria-label="#" />
              {columns.map((column, i) => (
                <th
                  key={column.key}
                  scope="col"
                  style={{ width: px(column), minWidth: px(column), maxWidth: px(column) }}
                  className={`${headCell} sticky top-0 ${i === 0 ? 'left-10 z-30' : 'z-20'}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, row }, index) => {
              const pending = !row.customerInvoiceNumber;
              return (
                <tr key={id} className="hover:[&>td]:brightness-95">
                  <td className={rowNumCell}>{index + 2}</td>
                  {columns.map((column, i) => {
                    const value = row[column.key];
                    const bg = pending && i < PENDING_COLUMNS ? 'bg-[#FFFF00]' : 'bg-white';
                    // DATE OF ENTRY stays visible while scrolling sideways.
                    const cellBase = `${bodyCell} ${bg} ${i === 0 ? 'sticky left-10 z-10' : ''}`;
                    if (column.key === 'document') {
                      return (
                        <td key={column.key} className={cellBase} style={{ maxWidth: px(column) }}>
                          {value ? (
                            onViewDocument ? (
                              <button type="button" onClick={() => onViewDocument(id)} title={String(value)} className="inline-flex items-center gap-1 rounded bg-[#2563EB] px-1.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer">
                                <Eye className="h-3 w-3" /> {fr ? 'Voir' : 'View'}
                              </button>
                            ) : String(value)
                          ) : ''}
                        </td>
                      );
                    }
                    if (column.key === 'status' && value) {
                      return (
                        <td key={column.key} className={cellBase}>
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${STATUS_CLASS[String(value)] ?? 'bg-zinc-100 text-zinc-700'}`}>{String(value)}</span>
                        </td>
                      );
                    }
                    const text = format(column, value);
                    return (
                      <td
                        key={column.key}
                        className={`${cellBase} ${column.kind === 'money' ? 'font-medium' : ''}`}
                        style={{ maxWidth: px(column) }}
                        title={text.length > 24 ? text : undefined}
                      >
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td className={rowNumCell} />
                <td colSpan={columns.length} className="border border-[#D9D9D9] p-8 text-center text-zinc-500">
                  {fr ? 'Aucune facture pour ces filtres.' : 'No bills match these filters.'}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td className={`${rowNumCell} bottom-0 z-30 bg-[#E7E6E6] font-bold`}>Σ</td>
                {columns.map((column, i) => {
                  const total = totals[column.key];
                  return (
                    <td
                      key={column.key}
                      className={`sticky bottom-0 ${i === 0 ? 'left-10 z-30' : 'z-20'} border-t-2 border-[#6D9EEB] bg-[#DDE8FB] px-2 py-1.5 font-bold whitespace-nowrap`}
                    >
                      {i === 0
                        ? `${rows.length} ${fr ? 'ligne(s)' : 'row(s)'}`
                        : total !== undefined ? format(column, total) : ''}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
