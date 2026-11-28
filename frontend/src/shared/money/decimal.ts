// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Decimal-safe arithmetic for money, litres and tonnes (MDP §22, §30).
 * Values are BigInt scaled by 10^SCALE. No binary floating point is used.
 * Strings in, strings out; matches MySQL DECIMAL semantics.
 */

const SCALE = 8;
const FACTOR = 10n ** BigInt(SCALE);

export type Dec = { readonly raw: bigint };

const DEC_RE = /^([+-])?(\d+)(?:[.,](\d+))?$/;

export function dec(value: string | number | bigint): Dec {
  if (typeof value === 'bigint') return { raw: value * FACTOR };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite number');
    if (!Number.isInteger(value)) throw new Error('Pass non-integer amounts as strings to avoid float error');
    return { raw: BigInt(value) * FACTOR };
  }
  const s = value.trim().replace(/\s/g, '');
  const m = DEC_RE.exec(s);
  if (!m) throw new Error(`Invalid decimal: "${value}"`);
  const frac = (m[3] ?? '').slice(0, SCALE).padEnd(SCALE, '0');
  const extra = (m[3] ?? '').slice(SCALE);
  let raw = BigInt(m[2]!) * FACTOR + BigInt(frac || '0');
  if (extra && Number(extra[0]) >= 5) raw += 1n;
  return { raw: m[1] === '-' ? -raw : raw };
}

export function tryDec(value: string | null | undefined): Dec | null {
  if (value === null || value === undefined || value.trim() === '') return null;
  try {
    return dec(value);
  } catch {
    return null;
  }
}

export const ZERO: Dec = { raw: 0n };
export const add = (a: Dec, b: Dec): Dec => ({ raw: a.raw + b.raw });
export const sub = (a: Dec, b: Dec): Dec => ({ raw: a.raw - b.raw });
export const neg = (a: Dec): Dec => ({ raw: -a.raw });
export const cmp = (a: Dec, b: Dec): -1 | 0 | 1 => (a.raw < b.raw ? -1 : a.raw > b.raw ? 1 : 0);
export const isZero = (a: Dec): boolean => a.raw === 0n;

/** Half-away-from-zero division of bigints. */
function divRound(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (r === 0n) return q;
  const twice = (r < 0n ? -r : r) * 2n;
  const dd = d < 0n ? -d : d;
  if (twice >= dd) return q + ((n < 0n) !== (d < 0n) ? -1n : 1n);
  return q;
}

export const mul = (a: Dec, b: Dec): Dec => ({ raw: divRound(a.raw * b.raw, FACTOR) });

export function div(a: Dec, b: Dec): Dec {
  if (b.raw === 0n) throw new Error('Division by zero');
  return { raw: divRound(a.raw * FACTOR, b.raw) };
}

export function sum(values: readonly Dec[]): Dec {
  return values.reduce(add, ZERO);
}

/** Round to `places` (half away from zero) and render as plain string. */
export function toFixed(a: Dec, places = 2): string {
  const step = 10n ** BigInt(SCALE - places);
  const rounded = divRound(a.raw, step);
  const negative = rounded < 0n;
  const abs = negative ? -rounded : rounded;
  const p = 10n ** BigInt(places);
  const int = abs / p;
  const frac = places > 0 ? '.' + (abs % p).toString().padStart(places, '0') : '';
  return `${negative && abs !== 0n ? '-' : ''}${int}${frac}`;
}

/** Hours from integer seconds as Dec (exact up to SCALE). */
export function hoursFromSeconds(sec: number): Dec {
  return { raw: divRound(BigInt(Math.round(sec)) * FACTOR, 3600n) };
}
