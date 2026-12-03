import { useMemo } from 'react';
import { JOB_BILL_COLUMNS, jobBillRow, type JobBillSource } from '../../shared/export/jobBillsSheet.ts';

export interface JobBillSheetItem extends Omit<JobBillSource, 'jobNumber' | 'truckPlate' | 'truckUnit'> {
  id: string;
  job?: { jobNumber: string } | null;
  vehicle?: { plate: string; unitNumber: string } | null;
}

/**
 * Excel-like view of Job Bills in the manual workbook's column order (docs/Dulan.xlsx).
 * Rows come from the same mapping the .xlsx download uses, so screen and file always agree.
 */
export function JobBillsSheetTable({ bills, fr, currency }: { bills: JobBillSheetItem[]; fr: boolean; currency: string }) {
  const money = useMemo(
    () => new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { style: 'currency', currency: currency || 'CAD', minimumFractionDigits: 2 }),
    [fr, currency],
  );
  const rows = useMemo(
    () => [...bills]
      .sort((a, b) => String(a.billDate).localeCompare(String(b.billDate)))
      .map((bill) => ({
        id: bill.id,
        row: jobBillRow({
          ...bill,
          jobNumber: bill.job?.jobNumber ?? null,
          truckPlate: bill.vehicle?.plate ?? null,
          truckUnit: bill.vehicle?.unitNumber ?? null,
        }),
      })),
    [bills],
  );
  const totals = useMemo(() => rows.reduce(
    (acc, { row }) => ({
      quantity: acc.quantity + (typeof row.quantity === 'number' ? row.quantity : 0),
      lineTotal: acc.lineTotal + (typeof row.lineTotal === 'number' ? row.lineTotal : 0),
      invoiceTotal: acc.invoiceTotal + (typeof row.invoiceTotal === 'number' ? row.invoiceTotal : 0),
    }),
    { quantity: 0, lineTotal: 0, invoiceTotal: 0 },
  ), [rows]);

  const cell = (kind: string, value: string | number | null) => {
    if (value === null || value === '') return '';
    if (kind === 'money' && typeof value === 'number') return money.format(value);
    if (kind === 'number' && typeof value === 'number') return value.toLocaleString(fr ? 'fr-CA' : 'en-CA', { maximumFractionDigits: 3 });
    return String(value);
  };

  return (
    <div className="rounded-xl border border-emerald-300 dark:border-emerald-900 bg-[var(--surface)] shadow-inner">
      <div className="max-h-[70vh] overflow-auto overscroll-contain" role="region" aria-label={fr ? 'Feuille des factures de travail' : 'Job bills spreadsheet'} tabIndex={0}>
        <table className="min-w-max w-full border-separate border-spacing-0 text-[11px] tabular-nums">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-30 border-b border-r border-emerald-300 bg-emerald-200 px-2 py-2 text-right font-semibold text-zinc-600 dark:border-emerald-900 dark:bg-emerald-950 dark:text-zinc-300">#</th>
              {JOB_BILL_COLUMNS.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  style={{ minWidth: `${Math.max(column.width, 8) * 0.55}rem` }}
                  className={`sticky top-0 z-20 border-b border-r border-emerald-300 bg-emerald-100 px-2 py-2 font-bold text-zinc-900 whitespace-nowrap dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100 ${column.kind === 'money' || column.kind === 'number' ? 'text-right' : 'text-left'}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, row }, index) => (
              <tr key={id} className="odd:bg-[var(--surface)] even:bg-emerald-50/50 dark:even:bg-emerald-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/20">
                <td className="sticky left-0 z-10 border-b border-r border-emerald-200 bg-emerald-50 px-2 py-1.5 text-right text-zinc-500 dark:border-emerald-900 dark:bg-emerald-950/60">{index + 1}</td>
                {JOB_BILL_COLUMNS.map((column) => (
                  <td
                    key={column.key}
                    className={`border-b border-r border-emerald-100 px-2 py-1.5 whitespace-nowrap dark:border-emerald-950 ${column.kind === 'money' || column.kind === 'number' ? 'text-right' : ''} ${column.key === 'place' ? 'max-w-[28rem] truncate' : ''}`}
                    title={column.key === 'place' && typeof row.place === 'string' ? row.place : undefined}
                  >
                    {cell(column.kind, row[column.key] ?? null)}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={JOB_BILL_COLUMNS.length + 1} className="p-8 text-center text-[var(--text-muted)]">
                  {fr ? 'Aucune facture pour ces filtres.' : 'No bills match these filters.'}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="font-bold">
                <td className="sticky bottom-0 left-0 z-20 border-t-2 border-emerald-400 bg-emerald-100 px-2 py-2 dark:bg-emerald-950" />
                {JOB_BILL_COLUMNS.map((column, i) => {
                  const total = column.key === 'quantity' ? totals.quantity : column.key === 'lineTotal' ? totals.lineTotal : column.key === 'invoiceTotal' ? totals.invoiceTotal : null;
                  return (
                    <td key={column.key} className={`sticky bottom-0 z-10 border-t-2 border-emerald-400 bg-emerald-100 px-2 py-2 whitespace-nowrap dark:bg-emerald-950 ${total !== null ? 'text-right' : ''}`}>
                      {i === 0 ? `${rows.length} ${fr ? 'ligne(s)' : 'row(s)'}` : total !== null ? cell(column.kind, total) : ''}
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
