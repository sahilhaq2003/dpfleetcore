import { useMemo } from 'react';
import { Eye } from 'lucide-react';
import { jobBillRowWithTaxes, type JobBillRow, type JobBillSource, type JobBillTaxSettings } from '../../shared/export/jobBillsSheet.ts';

export interface JobBillSheetItem extends Omit<JobBillSource, 'jobNumber' | 'truckPlate' | 'truckUnit' | 'driverName' | 'jobTitle' | 'document'> {
  id: string;
  job?: { jobNumber: string; title?: string | null } | null;
  vehicle?: { plate: string; unitNumber: string } | null;
  driver?: { fullName: string } | null;
  filePath?: string | null;
  originalName?: string | null;
}

const STATUS_CLASS: Record<string, string> = {
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200',
  submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200',
};

/**
 * Job Bills as a compact, page-width table. Same data and row mapping as the .xlsx download
 * (docs/Dulan.xlsx layout), but the 20 workbook columns are grouped into 6 so nothing scrolls
 * sideways; the Excel file keeps one column per field.
 */
export function JobBillsSheetTable({ bills, fr, currency, onViewDocument, taxes }: {
  bills: JobBillSheetItem[];
  fr: boolean;
  currency: string;
  /** Company deduction & taxes; the breakdown shows only when enabled. */
  taxes?: JobBillTaxSettings | null;
  /** Opens the bill's receipt (same viewer as the "By driver" list). */
  onViewDocument?: (billId: string) => void;
}) {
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
  const totals = useMemo(() => rows.reduce(
    (acc, { row }) => ({
      quantity: acc.quantity + (typeof row.quantity === 'number' ? row.quantity : 0),
      lineTotal: acc.lineTotal + (typeof row.lineTotal === 'number' ? row.lineTotal : 0),
      invoiceTotal: acc.invoiceTotal + (typeof row.invoiceTotal === 'number' ? row.invoiceTotal : 0),
      deduction: acc.deduction + (typeof row.deduction === 'number' ? row.deduction : 0),
      netTotal: acc.netTotal + (typeof row.netTotal === 'number' ? row.netTotal : 0),
      gst: acc.gst + (typeof row.gst === 'number' ? row.gst : 0),
      qst: acc.qst + (typeof row.qst === 'number' ? row.qst : 0),
      totalWithTax: acc.totalWithTax + (typeof row.totalWithTax === 'number' ? row.totalWithTax : 0),
    }),
    { quantity: 0, lineTotal: 0, invoiceTotal: 0, deduction: 0, netTotal: 0, gst: 0, qst: 0, totalWithTax: 0 },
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
                    {row.status && (
                      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${STATUS_CLASS[String(row.status)] ?? 'bg-zinc-100 text-zinc-700'}`}>{row.status}</span>
                    )}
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
                    {row.jobTitle && <div className="text-[11px] font-medium">{row.jobTitle}</div>}
                    {row.time && <div className={muted}>{row.time}</div>}
                    {row.place && <div className="line-clamp-2 text-[11px]" title={String(row.place)}>{row.place}</div>}
                  </td>
                  <td className="border-b border-emerald-100 p-2 break-words dark:border-emerald-950">
                    <div className="font-mono font-semibold">{txt(row.truck) ?? '—'}{row.truckUnit ? <span className="ml-1 font-sans font-normal text-[var(--text-muted)]">· {row.truckUnit}</span> : null}</div>
                    {row.driver && <div className="text-[11px]">{label('Driver', 'Chauffeur')}{row.driver}</div>}
                    {row.billNumber && <div className={muted}>{label('Bill', 'Bon')}{row.billNumber}</div>}
                    {row.productComment && <div className="text-[11px]">{row.productComment}</div>}
                  </td>
                  <td className="border-b border-emerald-100 p-2 text-right dark:border-emerald-950">
                    <div className={muted}>{fmtNum(row.quantity) ?? '—'}{row.quantityUnit ? ` ${row.quantityUnit}` : ''} × {fmtMoney(row.rate) ?? '—'}</div>
                    <div className="font-semibold">{fmtMoney(row.lineTotal) ?? '—'}</div>
                  </td>
                  <td className="border-b border-emerald-100 p-2 text-right break-words dark:border-emerald-950">
                    <div className="font-bold">{fmtMoney(row.invoiceTotal) ?? '—'}</div>
                    {taxes?.enabled && typeof row.totalWithTax === 'number' && (
                      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-2 rounded-md bg-amber-50/80 px-1.5 py-1 text-[10.5px] leading-tight dark:bg-amber-950/30">
                        <dt className="text-left text-[var(--text-muted)] truncate">− {taxes.deductionLabel} {taxes.deductionPct}%</dt><dd>{fmtMoney(row.deduction)}</dd>
                        <dt className="text-left text-[var(--text-muted)]">{fr ? 'Net' : 'Net'}</dt><dd>{fmtMoney(row.netTotal)}</dd>
                        <dt className="text-left text-[var(--text-muted)]">+ TPS {taxes.gstPct}%</dt><dd>{fmtMoney(row.gst)}</dd>
                        <dt className="text-left text-[var(--text-muted)]">+ TVQ {taxes.qstPct}%</dt><dd>{fmtMoney(row.qst)}</dd>
                        <dt className="text-left font-semibold">{fr ? 'Total taxes incl.' : 'Total w/ tax'}</dt><dd className="font-bold">{fmtMoney(row.totalWithTax)}</dd>
                      </dl>
                    )}
                    {(row.customerInvoiceNumber || row.customerInvoiceDate) && (
                      <div className={muted}>{[txt(row.customerInvoiceNumber), txt(row.customerInvoiceDate)].filter(Boolean).join(' · ')}</div>
                    )}
                    {row.vendor && row.vendor !== row.supplier && <div className={muted}>{label('Vendor', 'Fourn.')}{row.vendor}</div>}
                    {typeof row.amount === 'number' && row.amount !== row.invoiceTotal && <div className={muted}>{label('Amount', 'Montant')}{fmtMoney(row.amount)}</div>}
                    {row.comment && <div className="line-clamp-2 text-left text-[11px] italic text-[var(--text-muted)]" title={String(row.comment)}>{row.comment}</div>}
                    {row.document && (
                      onViewDocument ? (
                        <button type="button" onClick={() => onViewDocument(id)} className="mt-1 inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer" title={String(row.document)}>
                          <Eye className="h-3 w-3" /> {fr ? 'Document' : 'Document'}
                        </button>
                      ) : (
                        <div className={muted}>{label('Doc', 'Doc')}{row.document}</div>
                      )
                    )}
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
                <td className={`${tf} text-right`}>
                  {money.format(totals.invoiceTotal)}
                  {taxes?.enabled && (
                    <div className="mt-0.5 text-[10.5px] font-normal leading-tight text-[var(--text-muted)]">
                      <div>− {money.format(totals.deduction)} · {fr ? 'net' : 'net'} {money.format(totals.netTotal)}</div>
                      <div>+ TPS {money.format(totals.gst)} · TVQ {money.format(totals.qst)}</div>
                      <div className="font-bold text-[var(--text)]">{fr ? 'Total taxes incl.' : 'Total w/ tax'} {money.format(totals.totalWithTax)}</div>
                    </div>
                  )}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
