// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Vehicle Identification Number (VIN / "No de série") rules, ISO 3779 + North American check digit.
 * A VIN is 17 characters, digits and capital letters except I, O and Q.
 */

const TRANSLITERATION: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

/** Upper-case and drop spaces/dashes people type or paste from documents. */
export function normalizeVin(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '');
}

export function isVinFormatValid(vin: string): boolean {
  return VIN_RE.test(vin);
}

/** Expected 9th character, or null when the format is invalid. */
export function expectedVinCheckDigit(vin: string): string | null {
  if (!isVinFormatValid(vin)) return null;
  let sum = 0;
  for (let i = 0; i < 17; i += 1) {
    const c = vin[i]!;
    sum += (/\d/.test(c) ? Number(c) : TRANSLITERATION[c]!) * WEIGHTS[i]!;
  }
  const r = sum % 11;
  return r === 10 ? 'X' : String(r);
}

/**
 * North American vehicles carry a check digit in position 9; a mismatch almost always means a
 * mistyped character. Vehicles from other markets may not use it, so callers treat a mismatch as a
 * warning, not a hard error.
 */
export function vinCheckDigitOk(vin: string): boolean {
  const expected = expectedVinCheckDigit(vin);
  return expected !== null && vin[8] === expected;
}

export type VinIssue = 'length' | 'characters' | 'checkDigit';

export function vinIssues(raw: string): VinIssue[] {
  const vin = normalizeVin(raw);
  const issues: VinIssue[] = [];
  if (vin.length !== 17) issues.push('length');
  if (/[^A-HJ-NPR-Z0-9]/.test(vin)) issues.push('characters');
  if (issues.length === 0 && !vinCheckDigitOk(vin)) issues.push('checkDigit');
  return issues;
}

const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789';

/** Model year from position 10 (30-year cycle; resolved to the cycle nearest `referenceYear`). */
export function vinModelYear(vin: string, referenceYear = new Date().getUTCFullYear()): number | null {
  if (!isVinFormatValid(vin)) return null;
  const idx = YEAR_CODES.indexOf(vin[9]!);
  if (idx < 0) return null;
  const candidates = [1980 + idx, 2010 + idx, 2040 + idx];
  return candidates.filter((y) => y <= referenceYear + 1).sort((a, b) => b - a)[0] ?? null;
}
