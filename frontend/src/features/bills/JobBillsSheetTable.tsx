import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, Loader2, Pencil, Search, Trash2, X } from 'lucide-react';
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

/** Fields sent to PATCH /bills/:id when a cell is edited. */
export type JobBillPatch = Record<string, string | null>;

/** Excel width (characters) → pixels, capped so very wide workbook columns (PLACE) stay readable. */
const px = (column: JobBillColumn) => Math.min(Math.max(Math.round(column.width * 7.5), 72), column.key === 'place' ? 380 : 260);
const SUM_KEYS = new Set(['quantity', 'lineTotal', 'invoiceTotal', 'amount', 'deduction', 'netTotal', 'gst', 'qst', 'totalWithTax']);

const STATUS_CLASS: Record<string, string> = {
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
  submitted: 'bg-blue-100 text-blue-800',
};

type EditKind = 'text' | 'date' | 'number' | 'money' | 'mode';
/** Sheet column → the bill field it edits. Computed columns (truck, totals, taxes, status, document) are read-only. */
const EDITABLE: Record<string, { field: string; kind: EditKind; required?: boolean }> = {
  entryDate: { field: 'entryDate', kind: 'date' },
  supplierInvoiceDate: { field: 'supplierInvoiceDate', kind: 'date' },
  supplierInvoiceNumber: { field: 'supplierInvoiceNumber', kind: 'text' },
  supplier: { field: 'supplierName', kind: 'text' },
  customer: { field: 'customerName', kind: 'text' },
  jobDescription: { field: 'jobBillMode', kind: 'mode' },
  time: { field: 'workTime', kind: 'text' },
  place: { field: 'workPlace', kind: 'text' },
  jobNumber: { field: 'jobNumberRef', kind: 'text' },
  billNumber: { field: 'billNumber', kind: 'text' },
  workDate: { field: 'billDate', kind: 'date', required: true },
  productComment: { field: 'productComment', kind: 'text' },
  quantity: { field: 'quantityValue', kind: 'number' },
  rate: { field: 'rate', kind: 'money' },
  comment: { field: 'notes', kind: 'text' },
};
const MODES = [
  { value: 'by_hour', label: 'BY HOURS', unit: 'hours' },
  { value: 'by_ton', label: 'A TONNE', unit: 'tons' },
  { value: 'voyage', label: 'AU VOYAGE', unit: 'voyages' },
];
const NUMBER_RE = /^\d{1,9}(?:\.\d{1,3})?$/;
const MONEY_RE = /^\d{1,10}(?:\.\d{1,2})?$/;

const cellId = (rowId: string, key: string) => `${rowId}:${key}`;

/**
 * Job Bills on screen with exactly the columns, order and look of the Excel download
 * (docs/Dulan.xlsx): blue header and grid lines. Cells can be edited in place (Edit button,
 * or double-click), and the sheet can be searched in all columns or one chosen column.
 */
export function JobBillsSheetTable({ bills, fr, currency, onViewDocument, taxes, onUpdateBill, onDeleteBill }: {
  bills: JobBillSheetItem[];
  fr: boolean;
  currency: string;
  /** Opens the bill's receipt (same viewer as the "By driver" list). */
  onViewDocument?: (billId: string) => void;
  /** Company deduction & taxes; their columns appear only when enabled. */
  taxes?: JobBillTaxSettings | null;
  /** Saves an edited cell; rejects with an Error whose message is shown on the cell. Omit for a read-only sheet. */
  onUpdateBill?: (billId: string, patch: JobBillPatch) => Promise<void>;
  /** Deletes a bill (the page asks for confirmation twice). Omit to hide the Delete column. */
  onDeleteBill?: (billId: string) => Promise<void>;
}) {
  const locale = fr ? 'fr-CA' : 'en-CA';
  const columns = useMemo(() => jobBillColumnsFor(taxes), [taxes]);
  const money = useMemo(
    () => new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'CAD', minimumFractionDigits: 2 }),
    [locale, currency],
  );
  const billById = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);
  const allRows = useMemo(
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

  const format = useCallback((column: JobBillColumn, value: JobBillCell | undefined): string => {
    if (value === null || value === undefined || value === '') return '';
    if (column.kind === 'money' && typeof value === 'number') return money.format(value);
    if (column.kind === 'number' && typeof value === 'number') return value.toLocaleString(locale, { maximumFractionDigits: 3 });
    return String(value);
  }, [money, locale]);

  // ── Search, in all columns or one category (column) ──
  const [query, setQuery] = useState('');
  const [searchCol, setSearchCol] = useState('');
  const searchable = useMemo(() => columns.filter((c) => c.key !== 'document'), [columns]);
  const q = query.trim().toLowerCase();
  const cellMatches = useCallback((column: JobBillColumn, value: JobBillCell | undefined) => {
    if (!q || (searchCol && column.key !== searchCol)) return false;
    const shown = format(column, value).toLowerCase();
    const raw = value === null || value === undefined ? '' : String(value).toLowerCase();
    return shown.includes(q) || raw.includes(q);
  }, [q, searchCol, format]);
  const rows = useMemo(() => {
    if (!q) return allRows;
    const cols = searchCol ? searchable.filter((c) => c.key === searchCol) : searchable;
    return allRows.filter(({ row }) => cols.some((c) => cellMatches(c, row[c.key])));
  }, [allRows, q, searchCol, searchable, cellMatches]);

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

  // ── In-place editing ──
  const canEdit = Boolean(onUpdateBill);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<{ id: string; key: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});
  /** Where focus goes after the current editor closes (Tab / Shift+Tab), or 'cancel' for Escape. */
  const afterBlur = useRef<{ id: string; key: string } | 'cancel' | null>(null);

  /** How a cell is edited, or undefined when it is read-only. */
  const specFor = useCallback((_id: string, key: string) => EDITABLE[key], []);
  const editableKeysFor = (id: string) => columns.filter((c) => specFor(id, c.key)).map((c) => c.key);

  const initialValue = useCallback((id: string, key: string): string => {
    const spec = specFor(id, key);
    const bill = billById.get(id);
    if (!spec || !bill) return '';
    if (spec.kind === 'mode') return bill.jobBillMode || bill.billType || '';
    const value = allRows.find((r) => r.id === id)?.row[key];
    return value === null || value === undefined ? '' : String(value);
  }, [billById, allRows, specFor]);

  function startEdit(id: string, key: string) {
    if (!canEdit || !specFor(id, key)) return;
    setEditing({ id, key });
    setDraft(initialValue(id, key));
    setCellErrors((prev) => {
      const next = { ...prev };
      delete next[cellId(id, key)];
      return next;
    });
  }

  async function commit(id: string, key: string, raw: string) {
    const spec = specFor(id, key);
    if (!spec || !onUpdateBill) return;
    const before = initialValue(id, key);
    let value: string | null = raw.trim();
    if (value === before.trim()) return;
    const cid = cellId(id, key);
    const fail = (message: string) => setCellErrors((prev) => ({ ...prev, [cid]: message }));
    if (spec.kind === 'number' || spec.kind === 'money') value = value.replace(/[\s$]/g, '').replace(',', '.');
    if (!value) {
      if (spec.required) return fail(fr ? 'Valeur obligatoire' : 'A value is required');
      value = null;
    } else if (spec.kind === 'number' && !NUMBER_RE.test(value)) {
      return fail(fr ? 'Nombre invalide (ex. 8.5)' : 'Enter a number (e.g. 8.5)');
    } else if (spec.kind === 'money' && !MONEY_RE.test(value)) {
      return fail(fr ? 'Montant invalide (ex. 95.00)' : 'Enter an amount (e.g. 95.00)');
    }
    const patch: JobBillPatch = { [spec.field]: value };
    if (spec.kind === 'mode' && value) {
      patch.billType = value;
      patch.quantityUnit = MODES.find((m) => m.value === value)?.unit ?? null;
    }
    setSaving((prev) => new Set(prev).add(cid));
    try {
      await onUpdateBill(id, patch);
      setSaved((prev) => new Set(prev).add(cid));
      window.setTimeout(() => setSaved((prev) => { const next = new Set(prev); next.delete(cid); return next; }), 1400);
    } catch (err) {
      fail(err instanceof Error && err.message ? err.message : fr ? 'Non enregistré' : 'Not saved');
    } finally {
      setSaving((prev) => { const next = new Set(prev); next.delete(cid); return next; });
    }
  }

  function onEditorBlur() {
    const cell = editing;
    const next = afterBlur.current;
    afterBlur.current = null;
    if (cell && next !== 'cancel') void commit(cell.id, cell.key, draft);
    if (next && next !== 'cancel') startEdit(next.id, next.key);
    else setEditing(null);
  }

  function onEditorKey(e: ReactKeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (!editing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      afterBlur.current = 'cancel';
      e.currentTarget.blur();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Enter saves and moves down one row, like a spreadsheet.
      const idx = rows.findIndex((r) => r.id === editing.id);
      const below = rows[idx + 1];
      afterBlur.current = below ? { id: below.id, key: editing.key } : null;
      e.currentTarget.blur();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const keys = editableKeysFor(editing.id);
      const idx = keys.indexOf(editing.key);
      const key = keys[idx + (e.shiftKey ? -1 : 1)];
      afterBlur.current = key ? { id: editing.id, key } : null;
      e.currentTarget.blur();
    }
  }

  useEffect(() => {
    if (!editMode) setEditing(null);
  }, [editMode]);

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

  // Headers: always capitals, larger, dark text on the workbook blue so they read clearly.
  const headCell = 'border-2 border-[#CCCCCC] bg-[#6D9EEB] px-2 py-2 text-left align-middle text-[12.5px] font-extrabold uppercase tracking-wide text-[#0B1F44] whitespace-normal leading-tight';
  const bodyCell = 'border border-[#D9D9D9] px-2 py-1 text-left whitespace-nowrap overflow-hidden text-ellipsis';
  const rowNumCell = 'sticky left-0 z-10 w-10 min-w-10 border border-[#D9D9D9] bg-[#F3F3F3] px-1 text-center text-[10px] text-zinc-500';
  const editorClass = 'block w-full min-w-0 bg-white px-2 py-1 text-[12px] text-black outline-none ring-2 ring-inset ring-[#2563EB]';

  return (
    // dp-no-stack: the spreadsheet keeps its Excel layout (sideways scroll) on phones too.
    <div className="dp-no-stack rounded-lg border border-[#BFBFBF] bg-white text-black shadow-sm">
      {/* Sheet toolbar: search with column category + edit toggle */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D9D9D9] bg-[#F8FAFC] px-2 py-2 rounded-t-lg text-xs">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchCol
              ? `${fr ? 'Rechercher dans' : 'Search in'} ${columns.find((c) => c.key === searchCol)?.header ?? ''}…`
              : fr ? 'Rechercher dans la feuille…' : 'Search the sheet…'}
            className="w-full rounded-md border border-[#BFBFBF] bg-white py-1.5 pl-8 pr-7 text-xs text-black placeholder:text-zinc-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
            aria-label={fr ? 'Rechercher dans la feuille' : 'Search the sheet'}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label={fr ? 'Effacer' : 'Clear search'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={searchCol}
          onChange={(e) => setSearchCol(e.target.value)}
          className="rounded-md border border-[#BFBFBF] bg-white px-2 py-1.5 text-xs text-black focus:border-[#2563EB] focus:outline-none cursor-pointer"
          aria-label={fr ? 'Catégorie de recherche' : 'Search category'}
        >
          <option value="">{fr ? 'Toutes les colonnes' : 'All columns'}</option>
          {searchable.map((c) => <option key={c.key} value={c.key}>{c.header}</option>)}
        </select>
        {q && <span className="text-[11px] text-zinc-500 whitespace-nowrap">{rows.length} / {allRows.length} {fr ? 'lignes' : 'rows'}</span>}
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            aria-pressed={editMode}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              editMode ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]' : 'border border-[#BFBFBF] bg-white text-zinc-800 hover:bg-[#DDE8FB]'
            }`}
          >
            {editMode ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
            {editMode ? (fr ? 'Terminer' : 'Done editing') : (fr ? 'Modifier' : 'Edit')}
          </button>
        )}
      </div>
      {canEdit && editMode && (
        <div className="border-b border-[#D9D9D9] bg-[#EEF4FF] px-3 py-1.5 text-[11px] text-[#1E3A8A]">
          {fr
            ? 'Cliquez sur une cellule pour la modifier · Entrée = enregistrer · Tab = cellule suivante · Échap = annuler. Les cellules grises sont calculées.'
            : 'Click a cell to edit it · Enter saves · Tab moves to the next cell · Esc cancels. Grey cells are calculated.'}
        </div>
      )}

      {overflowing && (
        <div className="flex items-center gap-1.5 border-b border-[#D9D9D9] bg-[#F3F3F3] px-1.5 py-1">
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
                  className={`${headCell} sticky top-0 ${i === 0 ? 'left-10 z-30' : 'z-20'} ${searchCol === column.key && q ? 'bg-[#FDE68A]' : ''}`}
                >
                  {column.header}
                </th>
              ))}
              {onDeleteBill && (
                <th scope="col" className={`${headCell} sticky top-0 z-20 w-[84px] min-w-[84px] text-center`}>{fr ? 'Supprimer' : 'Delete'}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, row }, index) => {
              return (
                <tr key={id} className="hover:[&>td]:brightness-95">
                  <td className={rowNumCell}>{index + 2}</td>
                  {columns.map((column, i) => {
                    const value = row[column.key];
                    const cid = cellId(id, column.key);
                    const editable = canEdit && Boolean(specFor(id, column.key));
                    const isEditing = editing?.id === id && editing.key === column.key;
                    const error = cellErrors[cid];
                    const bg = error
                      ? 'bg-red-50'
                      : saved.has(cid)
                        ? 'bg-emerald-50'
                        : cellMatches(column, value)
                          ? 'bg-[#FEF3C7]'
                          : editMode && !editable
                            ? 'bg-[#F5F5F5]'
                            : 'bg-white';
                    // DATE OF ENTRY stays visible while scrolling sideways.
                    const cellBase = `${bodyCell} ${bg} ${i === 0 ? 'sticky left-10 z-10' : ''}`;
                    if (isEditing) {
                      const spec = specFor(id, column.key)!;
                      return (
                        <td key={column.key} className={`${cellBase} !p-0 !overflow-visible`} style={{ maxWidth: px(column) }}>
                          {spec.kind === 'mode' ? (
                            <select autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={onEditorBlur} onKeyDown={onEditorKey} className={editorClass}>
                              {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                            </select>
                          ) : (
                            <input
                              autoFocus
                              type={spec.kind === 'date' ? 'date' : 'text'}
                              inputMode={spec.kind === 'number' || spec.kind === 'money' ? 'decimal' : undefined}
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onFocus={(e) => { if (spec.kind !== 'date') e.currentTarget.select(); }}
                              onBlur={onEditorBlur}
                              onKeyDown={onEditorKey}
                              className={editorClass}
                            />
                          )}
                        </td>
                      );
                    }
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
                        onClick={editMode && editable ? () => startEdit(id, column.key) : undefined}
                        onDoubleClick={editable && !editMode ? () => startEdit(id, column.key) : undefined}
                        className={`${cellBase} ${column.kind === 'money' ? 'font-medium' : ''} ${editMode && editable ? 'cursor-text hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-[#2563EB]/60' : ''}`}
                        style={{ maxWidth: px(column) }}
                        title={error ?? (text.length > 24 ? text : editable && !editMode ? (fr ? 'Double-cliquez pour modifier' : 'Double-click to edit') : undefined)}
                      >
                        <span className="inline-flex items-center gap-1 max-w-full">
                          {column.key === 'supplier' && row.partner && (
                            <span className="shrink-0 rounded bg-violet-100 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-violet-800" title={`${fr ? 'Travail du partenaire' : 'Partner work'}: ${row.partner}`}>
                              {fr ? 'Partenaire' : 'Partner'}
                            </span>
                          )}
                          <span className="truncate">{text}</span>
                          {saving.has(cid) && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#2563EB]" />}
                          {saved.has(cid) && <Check className="h-3 w-3 shrink-0 text-emerald-600" />}
                          {error && <X className="h-3 w-3 shrink-0 text-red-600" />}
                        </span>
                      </td>
                    );
                  })}
                  {onDeleteBill && (
                    <td className="border border-[#D9D9D9] bg-white px-2 py-1 text-center">
                      <button
                        type="button"
                        disabled={deletingId === id}
                        onClick={async () => {
                          setDeletingId(id);
                          try { await onDeleteBill(id); } finally { setDeletingId(null); }
                        }}
                        title={fr ? 'Supprimer cette facture' : 'Delete this bill'}
                        aria-label={fr ? `Supprimer la ligne ${index + 2}` : `Delete row ${index + 2}`}
                        className="inline-flex items-center justify-center rounded border border-red-300 bg-white p-1 text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td className={rowNumCell} />
                <td colSpan={columns.length + (onDeleteBill ? 1 : 0)} className="border border-[#D9D9D9] p-8 text-center text-zinc-500">
                  {q
                    ? (fr ? 'Aucune ligne ne correspond à la recherche.' : 'No rows match your search.')
                    : (fr ? 'Aucune facture pour ces filtres.' : 'No bills match these filters.')}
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
                {onDeleteBill && <td className="sticky bottom-0 z-20 border-t-2 border-[#6D9EEB] bg-[#DDE8FB]" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
