// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Export row building and CSV/TSV serialization (R-XLS-01..06, MDP §27).
 * XLSX is produced by the API with ExcelJS from the same row model, so the
 * column template, verified-only filtering and formula guarding live here once.
 */

export const TICKET_COLUMNS = [
  'date', 'client', 'jobNo', 'ticketNo', 'driver', 'truck', 'plate', 'site', 'workType', 'billingBasis',
  'start', 'end', 'breakHours', 'ticketHours', 'tonnes', 'trips', 'rate', 'amount', 'status',
] as const;
export type TicketColumn = (typeof TICKET_COLUMNS)[number];

export type CellKind = 'text' | 'number' | 'date' | 'time';
export const TICKET_COLUMN_KINDS: Record<TicketColumn, CellKind> = {
  date: 'date', client: 'text', jobNo: 'text', ticketNo: 'text', driver: 'text', truck: 'text', plate: 'text',
  site: 'text', workType: 'text', billingBasis: 'text', start: 'time', end: 'time', breakHours: 'number',
  ticketHours: 'number', tonnes: 'number', trips: 'number', rate: 'number', amount: 'number', status: 'text',
};

/** Suggested order from the requirements doc — NOT confirmed (D-01); templates override it. */
export const DEFAULT_TICKET_TEMPLATE: readonly TicketColumn[] = TICKET_COLUMNS;

export interface ExportTemplate {
  columns: readonly TicketColumn[];
  /** Header labels per locale come from i18n keys `export.ticket.<column>`. */
}

export function validateTemplate(cols: readonly string[]): { ok: true; columns: TicketColumn[] } | { ok: false; unknown: string[]; duplicates: string[] } {
  const unknown = cols.filter((c) => !(TICKET_COLUMNS as readonly string[]).includes(c));
  const duplicates = cols.filter((c, i) => cols.indexOf(c) !== i);
  if (unknown.length || duplicates.length || cols.length === 0) return { ok: false, unknown, duplicates };
  return { ok: true, columns: cols as TicketColumn[] };
}

export type ExportRow = { stableId: string } & Partial<Record<TicketColumn, string | number | null>>;

/** One row per TICKET (never per image); verified-only unless explicitly widened (R-VER-05, R-XLS-03). */
export function selectRows<T extends { ticketId: string; verified: boolean }>(tickets: readonly T[], opts: { includeUnverified?: boolean } = {}): T[] {
  const seen = new Set<string>();
  return tickets.filter((t) => {
    if (seen.has(t.ticketId)) return false;
    seen.add(t.ticketId);
    return opts.includeUnverified ? true : t.verified;
  });
}

/**
 * Spreadsheet formula-injection guard (OWASP CSV injection).
 * Text cells starting with = + - @ TAB CR are prefixed with a single quote.
 * Numeric cells are emitted as numbers, so negative numbers are unaffected.
 */
export function guardText(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

function csvEscape(v: string, sep: string): string {
  return /["\r\n]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function cellToString(value: string | number | null | undefined, kind: CellKind): string {
  if (value === null || value === undefined) return '';
  if (kind === 'number') {
    const s = String(value);
    if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`Non-numeric value in numeric column: ${s}`);
    return s;
  }
  return guardText(String(value));
}

export function toDelimited(
  rows: readonly ExportRow[],
  columns: readonly TicketColumn[],
  headers: Readonly<Record<TicketColumn, string>>,
  opts: { separator?: ',' | '\t' | ';'; includeId?: boolean; idHeader?: string } = {},
): string {
  const sep = opts.separator ?? ',';
  const head = [...(opts.includeId === false ? [] : [opts.idHeader ?? 'ID']), ...columns.map((c) => headers[c])];
  const lines = [head.map((h) => csvEscape(guardText(h), sep)).join(sep)];
  for (const r of rows) {
    const cells = columns.map((c) => csvEscape(cellToString(r[c], TICKET_COLUMN_KINDS[c]), sep));
    lines.push([...(opts.includeId === false ? [] : [csvEscape(r.stableId, sep)]), ...cells].join(sep));
  }
  // CRLF per RFC 4180; BOM added by the API so Excel opens UTF-8 French accents correctly.
  return lines.join('\r\n') + '\r\n';
}
