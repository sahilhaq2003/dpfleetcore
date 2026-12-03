import { useMemo } from 'react';
import { jobBillRow, type JobBillRow, type JobBillSource } from '../../shared/export/jobBillsSheet.ts';

export interface JobBillSheetItem extends Omit<JobBillSource, 'jobNumber' | 'truckPlate' | 'truckUnit'> {
  id: string;
  job?: { jobNumber: string } | null;
  vehicle?: { plate: string; unitNumber: string } | null;
}

/**
 * Job Bills as a compact, page-width table. Same data and row mapping as the .xlsx download
 * (docs/Dulan.xlsx layout), but the 20 workbook columns are grouped into 6 so nothing scrolls
 * sideways; the Excel file keeps one column per field.
 */
export function JobBillsSheetTable({ bills, fr, currency }: { bills: JobBillSheetItem[]; fr: boolean; currency: string }) {
  const locale = fr ? 'fr-CA' : 'en-CA';
  const money = useMemo(
    () => new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'CAD', minimumFractionDigits: 2 }),
    [locale, currency],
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

  const txt = (v: JobBillRow[string] | undefined) => (v === null || v === undefined || v === '' ? null : String(v));
  const fmtMoney = (v: JobBillRow[string] | undefined) => (typeof v === 'number' ? money.format(v) : null);
  const fmtNum = (v: JobBillRow[string] | undefined) => (typeof v === 'number' ? v.toLocaleString(locale, { maximumFractionDigits: 3 }) : null);
  const muted = 'text-[11px] text-[var(--text-muted)]';
  const label = (en: string, frl: string) => <span className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">{fr ? frl : en} </span>;
  const th = 'sticky top-0 z-10 border-b border-emerald-300 bg-emerald-100 p-2 text-left font-bold text-zinc-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100';
  const tf = 'sticky bottom-0 z-10 border-t-2 border-emerald-400 bg-emerald-100 p-2 font-bold dark:bg-emerald-950';

  return (
    <div className="rounded-xl border border-emerald-300 dark:border-emerald-900 bg-[var(--surface)] shadow-inner">
      <div className="max-h-[70vh] overflow-y-auto overflow-x-hidden overscroll-contain" role="region" aria-label={fr ? 'Feuille des factures de travail' : 'Job bills spreadsheet'} tabIndex={0}>
        <table className="w-full table-fixed border-separate border-spacing-0 text-xs tabular-nums">
          <thead>
            <tr>
              <th className={`${th} w-[12%]`}>{fr ? 'Date' : 'Date'}</th>
              <th className={`${th} w-[19%]`}>{fr ? 'Fournisseur / client' : 'Supplier / Client'}</th>
              <th className={`${th} w-[21%]`}>{fr ? 'Travail / lieu' : 'Job / Place'}</th>
              <th className={`${th} w-[14%]`}>{fr ? 'Camion / bon' : 'Truck / Bill'}</th>
              <th className={`${th} w-[15%] text-right`}>{fr ? 'Qté × taux = total' : 'Qty × Rate = Total'}</th>
              <th className={`${th} w-[19%] text-right`}>{fr ? 'Facture client' : 'Customer invoice'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, row }, index) => {
              const supplierInvoice = [txt(row.supplierInvoiceNumber), txt(row.supplierInvoiceDate)].filter(Boolean).join(' · ');
              return (
                <tr key={id} className="align-top odd:bg-[var(--surface)] even:bg-emerald-50/50 dark:even:bg-emerald-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/20">
                  <td className="border-b border-emerald-100 p-2 dark:border-emerald-950">
                    <div className="font-semibold">{txt(row.workDate) ?? '—'}</div>
                    <div className={muted}>#{index + 1}{row.entryDate ? <> · {fr ? 'saisie' : 'entered'} {row.entryDate}</> : null}</div>
                  </td>
                  <td className="border-b border-emerald-100 p-2 break-words dark:border-emerald-950">
                    <div className="font-medium">{txt(row.supplier) ?? '—'}</div>
                    {supplierInvoice && <div className={muted}>{label('Inv.', 'Fact.')}{supplierInvoice}</div>}
                    <div className="mt-0.5">{txt(row.customer) ?? <span className={muted}>—</span>}</div>
                  </td>
                  <td className="border-b border-emerald-100 p-2 break-words dark:border-emerald-950">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100">{txt(row.jobDescription)}</span>
                      {row.jobNumber && <span className="font-mono text-[11px]">{row.jobNumber}</span>}
                    </div>
                    {row.time && <div className={muted}>{row.time}</div>}
                    {row.place && <div className="line-clamp-2 text-[11px]" title={String(row.place)}>{row.place}</div>}
                  </td>
                  <td className="border-b border-emerald-100 p-2 break-words dark:border-emerald-950">
                    <div className="font-mono font-semibold">{txt(row.truck) ?? '—'}</div>
                    {row.billNumber && <div className={muted}>{label('Bill', 'Bon')}{row.billNumber}</div>}
                    {row.productComment && <div className="text-[11px]">{row.productComment}</div>}
                  </td>
                  <td className="border-b border-emerald-100 p-2 text-right dark:border-emerald-950">
                    <div className={muted}>{fmtNum(row.quantity) ?? '—'} × {fmtMoney(row.rate) ?? '—'}</div>
                    <div className="font-semibold">{fmtMoney(row.lineTotal) ?? '—'}</div>
                  </td>
                  <td className="border-b border-emerald-100 p-2 text-right break-words dark:border-emerald-950">
                    <div className="font-bold">{fmtMoney(row.invoiceTotal) ?? '—'}</div>
                    {(row.customerInvoiceNumber || row.customerInvoiceDate) && (
                      <div className={muted}>{[txt(row.customerInvoiceNumber), txt(row.customerInvoiceDate)].filter(Boolean).join(' · ')}</div>
                    )}
                    {row.comment && <div className="line-clamp-2 text-left text-[11px] italic text-[var(--text-muted)]" title={String(row.comment)}>{row.comment}</div>}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[var(--text-muted)]">
                  {fr ? 'Aucune facture pour ces filtres.' : 'No bills match these filters.'}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td className={tf} colSpan={4}>{rows.length} {fr ? 'ligne(s)' : 'row(s)'}</td>
                <td className={`${tf} text-right`}>
                  <div className="text-[11px] font-normal text-[var(--text-muted)]">{fmtNum(totals.quantity)} {fr ? 'h/voy.' : 'h/trips'}</div>
                  {money.format(totals.lineTotal)}
                </td>
                <td className={`${tf} text-right`}>{money.format(totals.invoiceTotal)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
