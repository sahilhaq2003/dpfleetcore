// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Time-zone utilities built on the platform Intl API (IANA identifiers).
 * All persisted instants are UTC epoch milliseconds / ISO strings.
 * Local wall-clock values are only produced for display and day grouping.
 */

export interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  second: number;
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = dtfCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    dtfCache.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of a UTC instant in the given zone. */
export function toLocalParts(utcMs: number, timeZone: string): LocalParts {
  const parts = partsFormatter(timeZone).formatToParts(new Date(utcMs));
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** Offset (ms) of the zone from UTC at the given instant. Toronto in winter = -5h. */
export function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const p = toLocalParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

export type LocalResolution = 'exact' | 'ambiguous' | 'nonexistent';

export interface LocalToUtcResult {
  utcMs: number;
  resolution: LocalResolution;
}

/**
 * Converts a local wall-clock time to UTC.
 * - DST fall-back (ambiguous hour): returns the EARLIER instant and flags `ambiguous`.
 * - DST spring-forward gap (nonexistent): shifts forward by the gap and flags `nonexistent`.
 * Callers must surface non-exact resolutions for human confirmation.
 */
export function localToUtc(p: LocalParts, timeZone: string): LocalToUtcResult {
  const naive = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const candidates = new Set<number>();
  for (const probe of [naive - 36e5 * 14, naive, naive + 36e5 * 14]) {
    const off = zoneOffsetMs(probe, timeZone);
    candidates.add(naive - off);
  }
  const matches = [...candidates]
    .filter((utc) => {
      const q = toLocalParts(utc, timeZone);
      return (
        q.year === p.year && q.month === p.month && q.day === p.day &&
        q.hour === p.hour && q.minute === p.minute && q.second === p.second
      );
    })
    .sort((a, b) => a - b);
  if (matches.length === 1) return { utcMs: matches[0]!, resolution: 'exact' };
  if (matches.length > 1) return { utcMs: matches[0]!, resolution: 'ambiguous' };
  // Nonexistent: use the offset in effect before the gap, which lands after the gap.
  const before = zoneOffsetMs(naive - 36e5 * 3, timeZone);
  return { utcMs: naive - before, resolution: 'nonexistent' };
}

/** "YYYY-MM-DD" local calendar date of a UTC instant. */
export function localDateKey(utcMs: number, timeZone: string): string {
  const p = toLocalParts(utcMs, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** 24-hour "HH:MM" local time. */
export function formatLocalTime(utcMs: number, timeZone: string): string {
  const p = toLocalParts(utcMs, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) throw new Error(`Invalid date key: ${key}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/** Pure calendar arithmetic on date keys (no zone involved). */
export function addDays(key: string, days: number): string {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(key: string): number {
  const { year, month, day } = parseDateKey(key);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
