// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/** Text utilities for SMS extraction. All spans are [start, end) offsets into the ORIGINAL text. */

export interface Span {
  start: number;
  end: number;
}

/**
 * Length-preserving fold: lower-case, strip accents, unify apostrophes/dashes.
 * Index i in the folded string corresponds to index i in the original.
 */
export function fold(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    let f: string;
    if (c === '’' || c === '‘' || c === '`' || c === '´') f = "'";
    else if (c === '–' || c === '—' || c === '−') f = '-';
    else if (c === ' ') f = ' ';
    else {
      const base = c.normalize('NFD')[0] ?? c;
      const lower = base.toLowerCase();
      f = lower.length === 1 ? lower : base;
    }
    out += f;
  }
  return out;
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds a tolerant regex source for a dictionary alias: flexible spaces/hyphens, word-bounded. */
export function aliasPattern(alias: string): string {
  const parts = fold(alias).trim().split(/[\s-]+/).map(escapeRe);
  return `(?<![\\p{L}\\p{N}])${parts.join('[\\s-]*')}(?![\\p{L}\\p{N}])`;
}

export class SpanSet {
  private spans: Span[] = [];
  add(s: Span): void {
    this.spans.push(s);
  }
  overlaps(s: Span): boolean {
    return this.spans.some((x) => x.start < s.end && s.start < x.end);
  }
  all(): readonly Span[] {
    return this.spans;
  }
}

/** `|`, newline, `;`, spaced slash, or a sentence period (not after street/title abbreviations). */
export const SEPARATOR_RE = /[|\n;]|\s[\/\u2013\u2014-]\s|(?<!\b(?:boul|bd|blvd|av|ave|ch|st|ste|no|mtee|rte|rd|dr|mr|mme|nov|dec|oct|sept|janv|fev|avr|juil|aout))\.(?=\s|$)/gi;

/** Splits into segments on explicit separators, keeping offsets. */
export function segments(text: string): Span[] {
  const out: Span[] = [];
  let last = 0;
  for (const m of text.matchAll(SEPARATOR_RE)) {
    out.push({ start: last, end: m.index });
    last = m.index + m[0].length;
  }
  out.push({ start: last, end: text.length });
  return out.filter((s) => text.slice(s.start, s.end).trim().length > 0).map((s) => trimSpan(text, s));
}

export function trimSpan(text: string, s: Span): Span {
  let { start, end } = s;
  while (start < end && /[\s,.:()]/.test(text[start]!)) start++;
  while (end > start && /[\s,.:()]/.test(text[end - 1]!)) end--;
  return { start, end };
}

export function segmentOf(segs: readonly Span[], pos: number): Span | undefined {
  return segs.find((s) => pos >= s.start && pos < s.end);
}

export function collapseWs(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** "BOUL DES ÉRABLES" → "Boul Des Érables"; keeps all-caps tokens with digits/short codes as written. */
export function titleCase(s: string): string {
  return collapseWs(s)
    .toLowerCase()
    .replace(/(^|[\s\-'(])(\p{L})/gu, (_m, p: string, c: string) => p + c.toUpperCase())
    .replace(/\b(De|Du|Des|La|Le|Les|Au|Aux|Sur|En|Et)\b/g, (w) => w.toLowerCase())
    .replace(/^(\p{L})/u, (c) => c.toUpperCase());
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}
