import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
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

  // Horizontal scrolling for long sheets: the bottom scrollbar of a tall sheet is far down the page,
  // so a synced scrollbar + arrows sit on top, and the sheet's height is fitted to the window.
  const scrollRef = useRef<HTMLDivElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  // Position we last set programmatically on each element; its echo scroll event is ignored.
  const echo = useRef<{ bar: number | null; sheet: number | null }>({ bar: null, sheet: null });
  const [scrollWidth, setScrollWidth] = useState(0);
  const [clientWidth, setClientWidth] = useState(0);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const box = scrollRef.current;
    if (!box) return;
    setScrollWidth(box.scrollWidth);
    setClientWidth(box.clientWidth);
    setEdge({ start: box.scrollLeft <= 1, end: box.scrollLeft + box.clientWidth >= box.scrollWidth - 1 });
  }, []);
  useEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (scrollRef.current) ro.observe(scrollRef.current);
    if (tableRef.current) ro.observe(tableRef.current);
    return () => ro.disconnect();
  }, [measure, columns, rows.length]);

  const onSheetScroll = () => {
    const box = scrollRef.current;
    if (!box) return;
    const bar = topBarRef.current;
    const mine = echo.current.sheet;
    if (mine !== null && Math.abs(box.scrollLeft - mine) <= 1) echo.current.sheet = null; // our own sync
    else if (bar && Math.abs(bar.scrollLeft - box.scrollLeft) > 1) { echo.current.bar = box.scrollLeft; bar.scrollLeft = box.scrollLeft; }
    setEdge({ start: box.scrollLeft <= 1, end: box.scrollLeft + box.clientWidth >= box.scrollWidth - 1 });
  };
  const onTopBarScroll = () => {
    const bar = topBarRef.current;
    if (!bar || !scrollRef.current) return;
    const mine = echo.current.bar;
    if (mine !== null && Math.abs(bar.scrollLeft - mine) <= 1) { echo.current.bar = null; return; } // our own sync
    echo.current.bar = null;
    if (Math.abs(scrollRef.current.scrollLeft - bar.scrollLeft) > 1) { echo.current.sheet = bar.scrollLeft; scrollRef.current.scrollLeft = bar.scrollLeft; }
  };
  const page = (dir: -1 | 1) => scrollRef.current?.scrollBy({ left: dir * Math.max(200, (scrollRef.current?.clientWidth ?? 600) * 0.7), behavior: 'smooth' });
  const overflowing = scrollWidth > clientWidth + 1;

  const headCell = 'border-2 border-[#CCCCCC] bg-[#6D9EEB] px-2 py-1.5 text-left align-bottom font-bold text-black whitespace-normal leading-tight';
  const bodyCell = 'border border-[#D9D9D9] px-2 py-1 text-left whitespace-nowrap overflow-hidden text-ellipsis';
  const rowNumCell = 'sticky left-0 z-10 w-10 min-w-10 border border-[#D9D9D9] bg-[#F3F3F3] px-1 text-center text-[10px] text-zinc-500';

  return (
    <div className="rounded-lg border border-[#BFBFBF] bg-white text-black shadow-sm">
      {overflowing && (
        <div className="flex items-center gap-1.5 border-b border-[#D9D9D9] bg-[#F3F3F3] px-1.5 py-1 rounded-t-lg">
          <button type="button" onClick={() => page(-1)} disabled={edge.start} title={fr ? 'Défiler à gauche' : 'Scroll left'} aria-label={fr ? 'Défiler à gauche' : 'Scroll left'}
            className="shrink-0 rounded border border-[#BFBFBF] bg-white p-0.5 text-zinc-700 hover:bg-[#DDE8FB] disabled:opacity-40 cursor-pointer disabled:cursor-default">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div ref={topBarRef} onScroll={onTopBarScroll} className="flex-1 overflow-x-auto overflow-y-hidden" aria-hidden="true">
            <div style={{ width: scrollWidth, height: 1 }} />
          </div>
          <button type="button" onClick={() => page(1)} disabled={edge.end} title={fr ? 'Défiler à droite' : 'Scroll right'} aria-label={fr ? 'Défiler à droite' : 'Scroll right'}
            className="shrink-0 rounded border border-[#BFBFBF] bg-white p-0.5 text-zinc-700 hover:bg-[#DDE8FB] disabled:opacity-40 cursor-pointer disabled:cursor-default">
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="hidden sm:inline shrink-0 text-[10px] text-zinc-500 pl-1">{fr ? 'Maj + molette' : 'Shift + wheel'}</span>
        </div>
      )}
      <div
        ref={scrollRef}
        onScroll={onSheetScroll}
        className="max-h-[calc(100dvh-9rem)] min-h-[16rem] overflow-auto overscroll-contain"
        role="region" aria-label={fr ? 'Feuille des factures de travail' : 'Job bills spreadsheet'} tabIndex={0}
      >
        <table ref={tableRef} className="border-separate border-spacing-0 text-[12px] tabular-nums" style={{ fontFamily: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif' }}>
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
