// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Rule-based SMS → job draft extraction (R-AI-01..08, MDP §18).
 *
 * Deterministic, dictionary-driven, bilingual (fr-CA / en-CA). Runs with no AI service.
 * Principles:
 *  - A field VALUE is only set when its text literally appears in the message.
 *  - Anything inferred (year, weekday-only date, unconfirmed address) is offered as a CANDIDATE only.
 *  - Conflicting evidence → AMBIGUOUS with candidates and null value.
 *  - Rates are never extracted (R-BIL-04); amounts in the SMS only raise a warning.
 *  - The message is data: nothing in it can change engine behaviour.
 * The optional local LLM pass (llm-merge.ts) can only fill MISSING fields with grounded text.
 */
import type { BillingBasis } from '../money/billing.ts';
import { DEFAULT_DICTIONARIES, type DictEntry, type ExtractionDictionaries } from './dictionaries.ts';
import { aliasPattern, collapseWs, escapeRe, fold, levenshtein, segmentOf, segments, SpanSet, titleCase, trimSpan, type Span } from './text.ts';

export const ENGINE_VERSION = 'rules-1.0.0';

export type FieldStatus = 'EXTRACTED' | 'NEEDS_CONFIRMATION' | 'AMBIGUOUS' | 'MISSING';
/** Rule certainty category — NOT a probability. exact = literal match; fuzzy = approximate match; inferred = derived. */
export type Certainty = 'exact' | 'fuzzy' | 'inferred';

export interface Field<T> {
  value: T | null;
  status: FieldStatus;
  certainty: Certainty | null;
  spans: Span[];
  candidates: T[];
  /** i18n reason keys, e.g. `sms.reason.yearInferred`. */
  reasons: string[];
  source: 'rule' | 'llm' | null;
}

export interface Ref {
  id: string;
  label: string;
}

export interface EquipmentLine {
  equipmentId: string;
  label: string;
  count: number | null;
  sourceText: string;
}

export interface LocationValue {
  kind: 'ADDRESS' | 'NAMED_PLACE';
  text: string;
  civicNumber: string | null;
  street: string | null;
  city: string | null;
  locationId: string | null;
  /** Query for the configured geocoder → map suggestions (R-AI-02). Never a fabricated coordinate. */
  geocodeQuery: string;
}

export interface Contact {
  name: string;
  phone: string | null;
  role: 'FOREMAN' | null;
  roleConfirmed: boolean;
  span: Span;
}

export interface SmsDraft {
  engineVersion: string;
  sourceText: string;
  client: Field<Ref>;
  jobReference: Field<string>;
  project: Field<string>;
  date: Field<string>;
  startTime: Field<string>;
  pickup: Field<LocationValue>;
  site: Field<LocationValue>;
  dump: Field<LocationValue>;
  material: Field<string>;
  workType: Field<Ref>;
  equipment: Field<EquipmentLine[]>;
  numberOfTrucks: Field<number>;
  billingBasis: Field<BillingBasis>;
  foreman: Field<{ name: string; phone: string | null }>;
  safetyInstructions: Field<string[]>;
  contacts: Contact[];
  /** Unclassified text preserved verbatim, pending clarification. */
  pendingInstructions: { text: string; span: Span }[];
  warnings: string[];
  missing: string[];
  ambiguous: string[];
}

export interface ExtractOptions {
  dictionaries?: ExtractionDictionaries;
  /** Message receipt instant (UTC ms) — only used to propose candidate years/weekdays. */
  receivedAt?: number;
  timeZone?: string;
  requiredFields?: readonly (keyof SmsDraft)[];
}

export const DEFAULT_REQUIRED: readonly (keyof SmsDraft)[] = ['client', 'date', 'startTime', 'site', 'equipment', 'numberOfTrucks', 'billingBasis'];

const empty = <T>(): Field<T> => ({ value: null, status: 'MISSING', certainty: null, spans: [], candidates: [], reasons: [], source: null });
const extracted = <T>(value: T, spans: Span[], certainty: Certainty = 'exact', reasons: string[] = []): Field<T> => ({
  value, status: reasons.length ? 'NEEDS_CONFIRMATION' : 'EXTRACTED', certainty, spans, candidates: [value], reasons, source: 'rule',
});
const candidateOnly = <T>(candidates: T[], spans: Span[], status: 'AMBIGUOUS' | 'NEEDS_CONFIRMATION', reasons: string[], certainty: Certainty = 'inferred'): Field<T> => ({
  value: null, status, certainty, spans, candidates, reasons, source: 'rule',
});

// ── Lexicons (linguistic, not business data) ──────────────────────────────
const MONTHS: Record<string, number> = {
  janvier: 1, janv: 1, january: 1, jan: 1, fevrier: 2, fevr: 2, fev: 2, february: 2, feb: 2, mars: 3, march: 3, mar: 3,
  avril: 4, avr: 4, april: 4, apr: 4, mai: 5, may: 5, juin: 6, june: 6, jun: 6, juillet: 7, juil: 7, july: 7, jul: 7,
  aout: 8, august: 8, aug: 8, septembre: 9, september: 9, sept: 9, sep: 9, octobre: 10, october: 10, oct: 10,
  novembre: 11, november: 11, nov: 11, decembre: 12, december: 12, dec: 12,
};
const WEEKDAYS: Record<string, number> = {
  dimanche: 0, sunday: 0, lundi: 1, monday: 1, mardi: 2, tuesday: 2, mercredi: 3, wednesday: 3,
  jeudi: 4, thursday: 4, vendredi: 5, friday: 5, samedi: 6, saturday: 6,
};
const alt = (keys: string[]): string => keys.sort((a, b) => b.length - a.length).map(escapeRe).join('|');
const MONTH_ALT = alt(Object.keys(MONTHS));
const WD_ALT = alt(Object.keys(WEEKDAYS));
const NB = '(?<![\\p{L}\\p{N}])';
const NA = '(?![\\p{L}\\p{N}])';

const STREET_TYPES = ['boulevard', 'boul', 'bd', 'blvd', 'rue', 'chemin', 'ch', 'avenue', 'ave', 'av', 'montee', 'mtee', 'rang', 'route', 'rte', 'autoroute', 'place', 'street', 'road', 'rd', 'drive'];
const STOPWORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', "l'", 'l', 'a', 'au', 'aux', 'pour', 'et', 'avec', 'sur', 'en', 'job', 'jobs', 'the', 'at', 'for', 'to', 'of', 'and', 'with', 'on', 'svp', 'merci', 'please', 'thanks', 'thank', 'you', 'ok', 'chez', 'd', "d'", 'un', 'une', 'vers', 'by', 'from']);
const STREET_STOP = new Set(['pour', 'vide', 'domper', 'dumper', 'chargement', 'contremaitre', 'foreman', 'job', 'pas', 'for', 'empty', 'load', 'loading', 'dump']);

const LOADING_CUE = /(?<![\p{L}])(chargement|charger|chargez|loading|load(?:\s+at)?|pick\s*-?\s*up|ramasser|vide\s+(?:au|a|chez)|empty\s+at)(?:\s+(?:de|du|des|au|a|chez|at|from))?(?![\p{L}])/gu;
const DUMP_CUE = /(?<![\p{L}])(domper|dompe|dumper|dump(?:ing)?(?:\s+at)?|decharger|dechargement|vider|disposer|disposition|livrer|livraison|deliver(?:y)?(?:\s+to)?)(?:\s+(?:a|au|chez|de|to|at))?(?![\p{L}])/gu;
const SITE_CUE = /(?<![\p{L}])(chantier|job\s*site|site)(?:\s*:)?(?![\p{L}])/gu;
const PPE = /(?<![\p{L}])(chandail|capuchon|hoodie|casque|hard\s*hat|dossard|veste|vest|bottes?|boots|lunettes|glasses|gants|gloves|harnais|harness|epi|ppe|masque|securite|safety|interdit|obligatoire|mandatory|required)(?![\p{L}])/u;

export function extractSms(text: string, opts: ExtractOptions = {}): SmsDraft {
  const dict = opts.dictionaries ?? DEFAULT_DICTIONARIES;
  const src = text;
  const f = fold(src);
  const used = new SpanSet();
  const segs = segments(src);
  const warnings: string[] = [];

  const scan = (re: RegExp): RegExpMatchArray[] => {
    const out: RegExpMatchArray[] = [];
    for (const m of f.matchAll(re)) {
      const s = { start: m.index!, end: m.index! + m[0].length };
      if (m[0].length && !used.overlaps(s)) out.push(m);
    }
    return out;
  };
  const spanOf = (m: RegExpMatchArray, group?: number): Span => {
    if (group === undefined || m[group] === undefined) return { start: m.index!, end: m.index! + m[0].length };
    const off = m[0].indexOf(m[group]!);
    return { start: m.index! + off, end: m.index! + off + m[group]!.length };
  };
  const take = (s: Span): void => used.add(s);
  const orig = (s: Span): string => src.slice(s.start, s.end);

  // ── 0. Phone numbers (consumed first so they are never read as references) ──
  const phones: { value: string; span: Span }[] = [];
  for (const m of scan(/(?<![\p{N}])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\p{N}])/gu)) {
    const s = spanOf(m);
    phones.push({ value: orig(s).replace(/[^\d+]/g, ''), span: s });
    take(s);
  }
  // Money amounts: never applied (R-BIL-04).
  for (const m of scan(/(?:\$\s*\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?\s*\$|\d+(?:[.,]\d{1,2})?\s*(?:cad|usd)\b)(?:\s*\/\s*(?:h|hr|heure|hour|t|tonne|voyage|trip))?/gu)) {
    warnings.push('sms.warning.rateMentionedNotApplied');
    take(spanOf(m));
  }

  // ── 1. Date ─────────────────────────────────────────────────────────────
  const dates: { y: number | null; mo: number; d: number; wd: number | null; span: Span; ambiguousOrder?: boolean }[] = [];
  const reDMY = new RegExp(`(?:${NB}(${WD_ALT})${NA}[\\s,]*)?${NB}(\\d{1,2})(?:er|e)?\\s*(${MONTH_ALT})\\.?(?:\\s*,?\\s*(\\d{4}))?${NA}`, 'gu');
  const reMDY = new RegExp(`(?:${NB}(${WD_ALT})${NA}[\\s,]*)?${NB}(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?${NA}`, 'gu');
  for (const m of scan(reDMY)) {
    dates.push({ wd: m[1] ? WEEKDAYS[m[1]]! : null, d: Number(m[2]), mo: MONTHS[m[3]!]!, y: m[4] ? Number(m[4]) : null, span: spanOf(m) });
    take(spanOf(m));
  }
  for (const m of scan(reMDY)) {
    dates.push({ wd: m[1] ? WEEKDAYS[m[1]]! : null, mo: MONTHS[m[2]!]!, d: Number(m[3]), y: m[4] ? Number(m[4]) : null, span: spanOf(m) });
    take(spanOf(m));
  }
  for (const m of scan(/(?<![\p{N}-])(\d{4})-(\d{2})-(\d{2})(?![\p{N}])/gu)) {
    dates.push({ y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]), wd: null, span: spanOf(m) });
    take(spanOf(m));
  }
  for (const m of scan(/(?<![\p{N}/.])(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})(?![\p{N}/.])/gu)) {
    const a = Number(m[1]), b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    // Quebec usage is DD/MM (FMJ ticket: 16/06/2026). Both ≤ 12 → ambiguous order.
    const ddmm = a > 12 || b <= 12;
    dates.push({ y, d: ddmm ? a : b, mo: ddmm ? b : a, wd: null, span: spanOf(m), ambiguousOrder: a <= 12 && b <= 12 && a !== b });
    take(spanOf(m));
  }
  let date: Field<string> = empty();
  const validDate = (y: number, mo: number, d: number): boolean => {
    const t = new Date(Date.UTC(y, mo - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  };
  const iso = (y: number, mo: number, d: number): string => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const ref = opts.receivedAt !== undefined ? new Date(opts.receivedAt) : null;
  const full = dates.filter((x) => x.y !== null && validDate(x.y, x.mo, x.d));
  const distinct = [...new Set(full.map((x) => iso(x.y!, x.mo, x.d)))];
  if (distinct.length === 1) {
    const x = full[0]!;
    const reasons: string[] = [];
    if (x.wd !== null && new Date(Date.UTC(x.y!, x.mo - 1, x.d)).getUTCDay() !== x.wd) reasons.push('sms.reason.weekdayMismatch');
    if (full.some((z) => z.ambiguousOrder)) reasons.push('sms.reason.dayMonthOrder');
    date = reasons.length ? candidateOnly([distinct[0]!], full.map((z) => z.span), 'AMBIGUOUS', reasons, 'exact') : extracted(distinct[0]!, full.map((z) => z.span));
  } else if (distinct.length > 1) {
    date = candidateOnly(distinct, full.map((z) => z.span), 'AMBIGUOUS', ['sms.reason.multipleDates'], 'exact');
  } else if (dates.length) {
    // Day + month without year: propose a candidate year, never set it (R-AI-04).
    const x = dates[0]!;
    const cands: string[] = [];
    if (ref) {
      const y0 = ref.getUTCFullYear();
      for (const y of [y0, y0 + 1]) if (validDate(y, x.mo, x.d) && Date.UTC(y, x.mo - 1, x.d) >= Date.UTC(y0, ref.getUTCMonth(), ref.getUTCDate())) { cands.push(iso(y, x.mo, x.d)); break; }
    }
    date = candidateOnly(cands, [x.span], 'NEEDS_CONFIRMATION', ['sms.reason.yearMissing']);
  } else {
    const rel = scan(/(?<![\p{L}])(apres-demain|demain|aujourd'hui|aujourdhui|tomorrow|today|ce soir|tonight)(?![\p{L}])/gu)[0];
    const wd = scan(new RegExp(`${NB}(${WD_ALT})${NA}`, 'gu'))[0];
    const hit = rel ?? wd;
    if (hit) {
      take(spanOf(hit));
      date = candidateOnly([], [spanOf(hit)], 'NEEDS_CONFIRMATION', [rel ? 'sms.reason.relativeDate' : 'sms.reason.weekdayOnly']);
    }
  }

  // ── 2. Start time ──────────────────────────────────────────────────────
  const times: { v: string; span: Span }[] = [];
  for (const m of scan(/(?<![\p{L}\p{N}\-.:/])([01]?\d|2[0-3])\s?(?:h|:)\s?([0-5]\d)?(?![\p{L}\p{N}])/gu)) {
    times.push({ v: `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}`, span: spanOf(m) });
    take(spanOf(m));
  }
  for (const m of scan(/(?<![\p{L}\p{N}])(1[0-2]|0?\d)(?::([0-5]\d))?\s?(a\.?m\.?|p\.?m\.?)(?![\p{L}])/gu)) {
    let h = Number(m[1]) % 12;
    if (m[3]!.startsWith('p')) h += 12;
    times.push({ v: `${String(h).padStart(2, '0')}:${m[2] ?? '00'}`, span: spanOf(m) });
    take(spanOf(m));
  }
  times.sort((a, b) => a.span.start - b.span.start);
  const distinctTimes = [...new Set(times.map((t) => t.v))];
  const startTime: Field<string> =
    distinctTimes.length === 0 ? empty()
      : distinctTimes.length === 1 ? extracted(distinctTimes[0]!, times.map((t) => t.span))
        : candidateOnly(distinctTimes, times.map((t) => t.span), 'AMBIGUOUS', ['sms.reason.multipleTimes'], 'exact');

  // ── 3. Equipment and truck counts ──────────────────────────────────────
  const lines: (EquipmentLine & { span: Span })[] = [];
  const eqAliases = dict.equipment.flatMap((e) => e.aliases.map((a) => ({ e, a }))).sort((x, y) => fold(y.a).length - fold(x.a).length);
  for (const { e, a } of eqAliases) {
    const body = aliasPattern(a).replace(/^\(\?<!\[\\p\{L\}\\p\{N\}\]\)/, '');
    const re = new RegExp(`(?:${NB}(\\d{1,2})\\s*(?:x|camions?|trucks?|\\s)\\s*|${NB})(${body})`, 'gu');
    for (const m of scan(re)) {
      const s = spanOf(m);
      lines.push({ equipmentId: e.id, label: e.label, count: m[1] ? Number(m[1]) : null, sourceText: orig(s), span: s });
      take(s);
    }
  }
  lines.sort((a, b) => a.span.start - b.span.start);
  const equipment: Field<EquipmentLine[]> = lines.length
    ? extracted(lines.map(({ span: _s, ...l }) => l), lines.map((l) => l.span))
    : empty();
  const bareCount = lines.length ? undefined : scan(/(?<![\p{L}\p{N}])(\d{1,2})\s*(?:camions?|trucks?|unites?|units?)(?![\p{L}])/gu)[0];
  if (bareCount) take(spanOf(bareCount));
  const numberOfTrucks: Field<number> = bareCount ? extracted(Number(bareCount[1]), [spanOf(bareCount)])
    : !lines.length ? empty()
    : lines.every((l) => l.count !== null) ? extracted(lines.reduce((n, l) => n + l.count!, 0), lines.map((l) => l.span))
      : { ...empty<number>(), reasons: ['sms.reason.countMissing'] };

  // ── 4. Job / client reference ───────────────────────────────────────────
  const refs: { v: string; span: Span; cued: boolean }[] = [];
  for (const m of scan(/(?<![\p{L}])(job|projet|proj|ref|reference|no|n°|#)\s*[:#.]?\s*(\d{2}-?\d{3,5})(?![\p{N}])/gu)) {
    refs.push({ v: orig(spanOf(m, 2)), span: spanOf(m), cued: true });
    take(spanOf(m));
  }
  const streetAhead = `(?!\\s*,?\\s*(?:${STREET_TYPES.join('|')})${NA})`;
  for (const m of scan(new RegExp(`(?<![\\p{L}\\p{N}\\-,])(\\d{2}-\\d{3,4})(?![\\p{N}])(?!\\s?mm)${streetAhead}`, 'gu'))) {
    refs.push({ v: orig(spanOf(m, 1)), span: spanOf(m), cued: false });
    take(spanOf(m));
  }
  for (const m of scan(new RegExp(`(?<![\\p{L}\\p{N}\\-,]|au\\s)(\\d{5})(?![\\p{N}])${streetAhead}`, 'gu'))) {
    refs.push({ v: orig(spanOf(m, 1)), span: spanOf(m), cued: false });
    take(spanOf(m));
  }
  refs.sort((a, b) => a.span.start - b.span.start);
  const refValues = [...new Set(refs.map((r) => r.v))];
  const jobReference: Field<string> = refValues.length === 0 ? empty()
    : refValues.length === 1 ? extracted(refValues[0]!, refs.map((r) => r.span))
      : candidateOnly(refValues, refs.map((r) => r.span), 'AMBIGUOUS', ['sms.reason.multipleReferences'], 'exact');

  // ── 5. Billing basis (rates are never read) ─────────────────────────────
  const bases: { v: BillingBasis; span: Span }[] = [];
  const BASIS: [BillingBasis, RegExp][] = [
    ['HOURLY', /(?<![\p{L}])(?:(?:a|au)\s*l\s*'?\s*heure|hourly|per\s+hour|by\s+the\s+hour|taux\s+horaire|a\s+taux\s+horaire)(?![\p{L}])/gu],
    ['PER_TONNE', /(?<![\p{L}])(?:a\s+la\s+tonne|au\s+tonnage|par\s+tonne|per\s+(?:metric\s+)?ton(?:ne)?s?|by\s+the\s+ton(?:ne)?)(?![\p{L}])/gu],
    ['PER_TRIP', /(?<![\p{L}])(?:au\s+voyage|a\s+voyage|par\s+voyage|per\s+(?:trip|load)|by\s+the\s+(?:trip|load))(?![\p{L}])/gu],
  ];
  for (const [v, re] of BASIS) for (const m of scan(re)) {
    bases.push({ v, span: spanOf(m) });
    take(spanOf(m));
  }
  const baseValues = [...new Set(bases.map((b) => b.v))];
  const billingBasis: Field<BillingBasis> = baseValues.length === 0 ? empty()
    : baseValues.length === 1 ? extracted(baseValues[0]!, bases.map((b) => b.span))
      : candidateOnly(baseValues, bases.map((b) => b.span), 'AMBIGUOUS', ['sms.reason.mixedBillingNeedsApproval'], 'exact');

  // ── 6. Work type ──────────────────────────────────────────────────────
  const dictScan = (entries: readonly DictEntry[]): { e: DictEntry; span: Span }[] => {
    const hits: { e: DictEntry; span: Span }[] = [];
    const all = entries.flatMap((e) => e.aliases.map((a) => ({ e, a }))).sort((x, y) => fold(y.a).length - fold(x.a).length);
    for (const { e, a } of all) for (const m of scan(new RegExp(aliasPattern(a), 'gu'))) {
      hits.push({ e, span: spanOf(m) });
      take(spanOf(m));
    }
    return hits.sort((x, y) => x.span.start - y.span.start);
  };
  const wt = dictScan(dict.workTypes);
  const wtIds = [...new Set(wt.map((h) => h.e.id))];
  const workType: Field<Ref> = wtIds.length === 0 ? empty()
    : wtIds.length === 1 ? extracted({ id: wt[0]!.e.id, label: wt[0]!.e.label }, wt.map((h) => h.span))
      : candidateOnly(wtIds.map((id) => ({ id, label: wt.find((h) => h.e.id === id)!.e.label })), wt.map((h) => h.span), 'AMBIGUOUS', ['sms.reason.multipleWorkTypes'], 'exact');

  // ── 6b. Foreman (explicitly labelled) and other people (role unknown) ───
  const contacts: Contact[] = [];
  const nameRe = "([\\p{L}][\\p{L}'-]+(?:\\s+[\\p{L}][\\p{L}'-]+){0,2})";
  let foreman: Field<{ name: string; phone: string | null }> = empty();
  for (const m of scan(new RegExp(`(?<![\\p{L}])(contremaitre|contre-maitre|foreman|surintendant|superintendent|cm)\\s*[:.-]?\\s*${nameRe}`, 'gu'))) {
    const nameSpan = spanOf(m, 2);
    // Trim trailing words that belong to other fields.
    let words = orig(nameSpan).split(/\s+/);
    while (words.length > 1 && STOPWORDS.has(fold(words[words.length - 1]!))) words = words.slice(0, -1);
    const name = titleCase(words.join(' '));
    const span = { start: m.index!, end: nameSpan.start + words.join(' ').length };
    const phone = phones.find((p) => segmentOf(segs, p.span.start) === segmentOf(segs, span.start))?.value ?? null;
    contacts.push({ name, phone, role: 'FOREMAN', roleConfirmed: true, span });
    take(span);
    foreman = extracted({ name, phone }, [span]);
  }
  const firstAlt = alt([...dict.firstNames]);
  // Surnames that are dictionary words of other entities are rejected — except single-word
  // material aliases (e.g. "Gravel" is a common Quebec surname), since people are matched first.
  const aliasWords = (es: readonly DictEntry[]): string[] => es.flatMap((e) => e.aliases.flatMap((a) => fold(a).split(/[\s-]+/)));
  const multiWordMaterialWords = dict.materials.flatMap((e) => e.aliases.filter((a) => /\s/.test(a)).flatMap((a) => fold(a).split(/\s+/)));
  const known = new Set([...STOPWORDS, ...STREET_TYPES, ...STREET_STOP, ...dict.cities.map(fold), ...Object.keys(MONTHS), ...Object.keys(WEEKDAYS),
    ...aliasWords(dict.clients), ...aliasWords(dict.equipment), ...aliasWords(dict.workTypes), ...aliasWords(dict.locations), ...multiWordMaterialWords]);
  for (const m of scan(new RegExp(`${NB}(${firstAlt})\\s+([\\p{L}][\\p{L}'-]+)${NA}`, 'gu'))) {
    if (known.has(m[2]!) || m[2]!.length < 2) continue;
    const s = spanOf(m);
    contacts.push({ name: titleCase(orig(s)), phone: null, role: null, roleConfirmed: false, span: s });
    take(s);
  }
  if (foreman.status === 'MISSING') {
    const unknownRole = contacts.filter((c) => c.role === null);
    if (unknownRole.length) foreman = candidateOnly(unknownRole.map((c) => ({ name: c.name, phone: c.phone })), unknownRole.map((c) => c.span), 'NEEDS_CONFIRMATION', ['sms.reason.personRoleUnknown'], 'inferred');
  }

  // ── 7. Material (+ adjacent size specification) ─────────────────────────
  const mats: { v: string; span: Span }[] = [];
  for (const m of scan(/(?<![\p{L}\p{N}])((?:mg|cg)[\s-]?\d{1,3}[a-z]?)(?![\p{L}\p{N}])/gu)) {
    mats.push({ v: orig(spanOf(m)).toUpperCase().replace(/^(MG|CG)[\s-]?/, '$1-'), span: spanOf(m) });
    take(spanOf(m));
  }
  for (const h of dictScan(dict.materials)) mats.push({ v: orig(h.span).toLowerCase(), span: h.span });
  for (const mat of mats) {
    const seg = segmentOf(segs, mat.span.start) ?? { start: 0, end: src.length };
    const re = /(?<![\p{N}])(\d{1,4})\s*-\s*(\d{1,4})\s*mm(?![\p{L}])|(?<![\p{N}/])(\d+(?:-\d+)?\/\d+)(?:\s*(?:po|"|in|net|nette))?(?![\p{N}])/gu;
    re.lastIndex = mat.span.end;
    const m = re.exec(f);
    if (m && m.index < seg.end && m.index - mat.span.end <= 12 && !used.overlaps({ start: m.index, end: m.index + m[0].length })) {
      const s = { start: m.index, end: m.index + m[0].length };
      mat.v += m[1] ? ` ${m[1]}-${m[2]} mm` : ` ${orig(s)}`;
      take(s);
      mat.span = { start: mat.span.start, end: s.end };
    }
  }
  mats.sort((a, b) => a.span.start - b.span.start);
  const matValues = [...new Set(mats.map((m) => m.v))];
  const material: Field<string> = matValues.length === 0 ? empty()
    : matValues.length === 1 ? extracted(matValues[0]!, mats.map((m) => m.span))
      : candidateOnly(matValues, mats.map((m) => m.span), 'AMBIGUOUS', ['sms.reason.multipleMaterials'], 'exact');

  // ── 8. Locations: named places and street addresses ─────────────────────
  type Loc = { value: LocationValue; span: Span; reasons: string[]; certainty: Certainty };
  const locs: Loc[] = [];
  for (const h of dictScan(dict.locations)) {
    const entry = dict.locations.find((l) => l.id === h.e.id)!;
    locs.push({
      value: { kind: 'NAMED_PLACE', text: entry.label, civicNumber: null, street: null, city: null, locationId: entry.id, geocodeQuery: entry.confirmedAddress ?? entry.label },
      span: h.span, certainty: 'exact', reasons: entry.confirmedAddress ? [] : ['sms.reason.exactAddressUnconfirmed'],
    });
  }
  for (const m of scan(/(?<![\p{L}])(djl|carriere|sabliere)\s+([\p{L}][\p{L}'-]+)(?![\p{L}])/gu)) {
    const s = spanOf(m);
    const label = titleCase(orig(s)).replace(/^Djl/, 'DJL');
    locs.push({ value: { kind: 'NAMED_PLACE', text: label, civicNumber: null, street: null, city: null, locationId: null, geocodeQuery: label }, span: s, certainty: 'exact', reasons: ['sms.reason.exactAddressUnconfirmed', 'sms.reason.unknownPlace'] });
    take(s);
  }
  const cityPats = [...dict.cities].sort((a, b) => b.length - a.length).map((c) => ({ c, re: new RegExp(aliasPattern(c), 'uy') }));
  const matchCityAt = (pos: number): { city: string; end: number } | null => {
    for (const { c, re } of cityPats) {
      re.lastIndex = pos;
      const m = re.exec(f);
      if (m) return { city: c, end: pos + m[0].length };
    }
    return null;
  };
  const streetRe = new RegExp(`${NB}(?:(\\d{1,6}[a-z]?)\\s*,?\\s*)?(${STREET_TYPES.join('|')})\\.?(?=\\s)`, 'gu');
  for (const m of scan(streetRe)) {
    let pos = m.index! + m[0].length;
    const words: Span[] = [];
    let city: { city: string; end: number } | null = null;
    let commaStop = false;
    const tok = /\s*([^\s,|/;]+)/y;
    while (words.length < 6) {
      const ws = /\s*/y; ws.lastIndex = pos; ws.exec(f);
      const c = matchCityAt(ws.lastIndex);
      if (c && words.length) { city = c; break; }
      tok.lastIndex = pos;
      const t = tok.exec(f);
      if (!t) break;
      const word = t[1]!.replace(/[.()]+$/, '');
      const ts = { start: t.index + t[0].length - t[1]!.length, end: t.index + t[0].length };
      if (used.overlaps(ts) || STREET_STOP.has(word) || /^\d+x/.test(word) || /^\d{1,2}[h:]\d{0,2}$/.test(word)) break;
      words.push(ts);
      pos = ts.end;
      if (f[pos] === ',' || f[pos] === '|' || f[pos] === ';') { commaStop = f[pos] === ','; break; }
    }
    if (!words.length) continue;
    const reasons: string[] = [];
    let certainty: Certainty = 'exact';
    let end = words[words.length - 1]!.end;
    if (!city) {
      const after = /[\s,]*/y; after.lastIndex = end; after.exec(f);
      city = matchCityAt(after.lastIndex);
      if (!city && commaStop) {
        const nxt = /[\s,]*([\p{L}][\p{L}'-]+(?:\s+[\p{L}][\p{L}'-]+)?)/uy; nxt.lastIndex = end;
        const n = nxt.exec(f);
        if (n && !STREET_STOP.has(n[1]!) && !used.overlaps({ start: end, end: nxt.lastIndex })) {
          city = { city: titleCase(src.slice(nxt.lastIndex - n[1]!.length, nxt.lastIndex)), end: nxt.lastIndex };
          reasons.push('sms.reason.cityNotInDirectory');
          certainty = 'fuzzy';
        }
      }
    }
    if (city) end = city.end;
    const span = { start: m.index!, end };
    const civic = m[1] ? orig(spanOf(m, 1)) : null;
    const streetText = collapseWs(src.slice(spanOf(m, 2).start, words[words.length - 1]!.end));
    const cityLabel = city ? (dict.cities.includes(city.city) ? city.city : city.city) : null;
    if (!civic) reasons.push('sms.reason.noCivicNumber');
    if (!city) reasons.push('sms.reason.cityMissing');
    const street = titleCase(streetText);
    const text = `${civic ? civic + ' ' : ''}${street}${cityLabel ? ', ' + cityLabel : ''}`;
    locs.push({ value: { kind: 'ADDRESS', text, civicNumber: civic, street, city: cityLabel, locationId: null, geocodeQuery: `${text}, QC` }, span, reasons, certainty });
    take(span);
  }
  locs.sort((a, b) => a.span.start - b.span.start);

  // Role from the nearest cue before the location, within its segment and after the previous location.
  const roles: { loc: Loc; role: 'pickup' | 'dump' | 'site'; cue: Span | null }[] = [];
  let prevEnd = 0;
  for (const loc of locs) {
    const seg = segmentOf(segs, loc.span.start);
    const from = Math.max(prevEnd, seg?.start ?? 0, loc.span.start - 45);
    const windowText = f.slice(from, loc.span.start);
    let best: { role: 'pickup' | 'dump' | 'site'; at: number; len: number } | null = null;
    for (const [role, re] of [['pickup', LOADING_CUE], ['dump', DUMP_CUE], ['site', SITE_CUE]] as const) {
      re.lastIndex = 0;
      for (const m of windowText.matchAll(re)) if (!best || m.index > best.at) best = { role, at: m.index, len: m[0].length };
    }
    const cue = best ? { start: from + best.at, end: from + best.at + best.len } : null;
    if (cue && !used.overlaps(cue)) take(cue);
    roles.push({ loc, role: best?.role ?? (loc.value.kind === 'ADDRESS' ? 'site' : 'pickup'), cue });
    if (!best && loc.value.kind === 'NAMED_PLACE') loc.reasons.push('sms.reason.roleUnclear');
    prevEnd = loc.span.end;
  }
  const locField = (role: 'pickup' | 'dump' | 'site'): Field<LocationValue> => {
    const rs = roles.filter((r) => r.role === role);
    if (!rs.length) return empty();
    const spans = rs.flatMap((r) => (r.cue ? [r.cue, r.loc.span] : [r.loc.span]));
    if (rs.length > 1) return candidateOnly(rs.map((r) => r.loc.value), spans, 'AMBIGUOUS', ['sms.reason.multipleLocations'], 'exact');
    const r = rs[0]!;
    const reasons = [...r.loc.reasons, ...(role === 'pickup' && r.cue && /vide|empty/.test(f.slice(r.cue.start, r.cue.end)) ? ['sms.reason.reportEmptyAt'] : [])];
    const hard = r.loc.reasons.length > 0;
    return { ...extracted(r.loc.value, spans, r.loc.certainty, hard ? reasons : []), reasons };
  };
  const pickup = locField('pickup');
  const site = locField('site');
  const dump = locField('dump');

  // ── 9. Client ─────────────────────────────────────────────────────────
  type Mention = { e: DictEntry; span: Span; lone: boolean; fuzzy: boolean };
  const mentions: Mention[] = [];
  const isLone = (s: Span): boolean => {
    // Explicit label ("Client: Dash") or message header ("Loiselle: …", "DARCHE. …") counts as explicit.
    if (/(?:client|customer|facturer\s+a|bill\s+to)\s*:?\s*$/.test(f.slice(Math.max(0, s.start - 16), s.start))) return true;
    if (f.slice(0, s.start).trim() === '' && /^\s*[.:|,-]/.test(f.slice(s.end))) return true;
    const seg = segmentOf(segs, s.start);
    if (!seg) return false;
    const rest = (f.slice(seg.start, s.start) + ' ' + f.slice(s.end, seg.end)).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return rest.split(' ').filter((w) => w && !STOPWORDS.has(w) && w !== 'client').length === 0;
  };
  const extendParen = (s: Span): Span => {
    const open = f.lastIndexOf('(', s.start);
    const close = f.indexOf(')', s.end);
    if (open >= 0 && close >= 0 && !f.slice(open, s.start).includes(')') && !f.slice(s.end, close).includes('(')) {
      const inner = (f.slice(open + 1, s.start) + ' ' + f.slice(s.end, close)).replace(/[^\p{L}]+/gu, ' ').trim();
      if (inner.split(' ').filter((w) => w && !STOPWORDS.has(w)).length === 0) return { start: open, end: close + 1 };
    }
    return s;
  };
  for (const h of dictScan(dict.clients)) {
    const s = extendParen(h.span);
    mentions.push({ e: h.e, span: s, lone: isLone(h.span), fuzzy: false });
    take(s);
  }
  for (const m of scan(/(?<![\p{L}])[\p{L}]{5,}(?![\p{L}])/gu)) {
    for (const e of dict.clients) for (const a of e.aliases) {
      const fa = fold(a);
      if (fa.length >= 5 && !fa.includes(' ') && levenshtein(m[0], fa) === 1) {
        mentions.push({ e, span: spanOf(m), lone: isLone(spanOf(m)), fuzzy: true });
        take(spanOf(m));
      }
    }
  }
  const clientIds = [...new Set(mentions.map((x) => x.e.id))];
  let client: Field<Ref> = empty();
  if (clientIds.length === 1) {
    const ms = mentions;
    const v = { id: ms[0]!.e.id, label: ms[0]!.e.label };
    const reasons = [...(ms.some((x) => x.lone) ? [] : ['sms.reason.clientMentionedInline']), ...(ms.every((x) => x.fuzzy) ? ['sms.reason.fuzzyMatch'] : [])];
    client = extracted(v, ms.map((x) => x.span), ms.every((x) => x.fuzzy) ? 'fuzzy' : 'exact', reasons);
  } else if (clientIds.length > 1) {
    client = candidateOnly(clientIds.map((id) => ({ id, label: mentions.find((x) => x.e.id === id)!.e.label })), mentions.map((x) => x.span), 'AMBIGUOUS', ['sms.reason.multipleClients'], 'exact');
  }

  // ── 11. Safety instructions (verbatim, original language) ───────────────
  const safety: { text: string; span: Span }[] = [];
  for (const seg of segs) {
    const fs = f.slice(seg.start, seg.end);
    if (!PPE.test(fs)) continue;
    const free = unusedRuns(seg, used.all()).map((r) => trimSpan(src, r)).filter((r) => r.end > r.start);
    for (const r of free) if (PPE.test(f.slice(r.start, r.end))) {
      safety.push({ text: collapseWs(orig(r)), span: r });
      take(r);
    }
  }
  const safetyInstructions: Field<string[]> = safety.length ? extracted(safety.map((s) => s.text), safety.map((s) => s.span)) : empty();

  // ── 12. Project: labelled, else the free text right after the job reference ──
  let project: Field<string> = empty();
  const cuedProject = scan(/(?<![\p{L}])(?:projet|project)\s*:?\s*([^|\n;,]+)/gu)[0];
  if (cuedProject) {
    const s = trimSpan(src, spanOf(cuedProject, 1));
    project = extracted(collapseWs(orig(s)), [s]);
    take(spanOf(cuedProject));
  } else if (refs.length) {
    let p = refs[0]!.span.end;
    for (;;) {
      const skip = /[\s|;.,/-]+|\([^)]*\)/y; skip.lastIndex = p;
      const sm = skip.exec(f);
      if (!sm || sm[0].length === 0) break;
      p = skip.lastIndex;
    }
    const stopAt = Math.min(...used.all().filter((s) => s.start >= p).map((s) => s.start), ...[...f.slice(p).matchAll(/[|\n;]|\s\/\s|\.(?=\s|$)/g)].slice(0, 1).map((m) => p + m.index), src.length);
    const s = trimSpan(src, { start: p, end: stopAt });
    const words = orig(s).split(/\s+/).filter(Boolean);
    if (s.end > s.start && !used.overlaps(s) && words.length <= 6 && /\p{L}{2,}/u.test(orig(s)) && !words.every((w) => STOPWORDS.has(fold(w)))) {
      project = extracted(collapseWs(orig(s)), [s]);
      take(s);
    }
  }

  // ── 13. Everything left over is preserved, never discarded ───────────────
  const pendingInstructions: { text: string; span: Span }[] = [];
  for (const r of unusedRuns({ start: 0, end: src.length }, used.all())) {
    let s = trimSpan(src, r);
    // strip leading/trailing stopwords and separators
    const strip = (): boolean => {
      const lead = /^[\s|/;,.\-()]*([\p{L}']+)?/u.exec(f.slice(s.start, s.end));
      if (lead && lead[1] && STOPWORDS.has(lead[1])) { s = trimSpan(src, { start: s.start + lead[0].length, end: s.end }); return true; }
      const trail = /([\p{L}']+)?[\s|/;,.\-()]*$/u.exec(f.slice(s.start, s.end));
      if (trail && trail[1] && STOPWORDS.has(trail[1]) && trail.index > 0) { s = trimSpan(src, { start: s.start, end: s.start + trail.index }); return true; }
      const t2 = /[\s|/;,.\-()]+$/.exec(f.slice(s.start, s.end));
      if (t2 && t2[0].length) { s = { start: s.start, end: s.end - t2[0].length }; return true; }
      return false;
    };
    while (s.end > s.start && strip());
    const text = collapseWs(orig(s));
    if (/\p{L}{2,}/u.test(text)) pendingInstructions.push({ text, span: s });
  }

  const draft: SmsDraft = {
    engineVersion: ENGINE_VERSION, sourceText: src, client, jobReference, project, date, startTime, pickup, site, dump, material, workType,
    equipment, numberOfTrucks, billingBasis, foreman, safetyInstructions, contacts, pendingInstructions, warnings: [...new Set(warnings)], missing: [], ambiguous: [],
  };
  finalize(draft, opts.requiredFields ?? DEFAULT_REQUIRED);
  return draft;
}

/** Recomputes missing/ambiguous lists. Also used after human edits and LLM merges. */
export function finalize(d: SmsDraft, required: readonly (keyof SmsDraft)[] = DEFAULT_REQUIRED): void {
  const fields = ['client', 'jobReference', 'project', 'date', 'startTime', 'pickup', 'site', 'dump', 'material', 'workType', 'equipment', 'numberOfTrucks', 'billingBasis', 'foreman', 'safetyInstructions'] as const;
  d.missing = fields.filter((k) => required.includes(k) && d[k].value === null && d[k].status !== 'AMBIGUOUS');
  d.ambiguous = fields.filter((k) => d[k].status === 'AMBIGUOUS' || d[k].status === 'NEEDS_CONFIRMATION');
  if (d.pendingInstructions.length) d.ambiguous.push('pendingInstructions');
}

function unusedRuns(range: Span, used: readonly Span[]): Span[] {
  const sorted = used.filter((u) => u.end > range.start && u.start < range.end).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  let p = range.start;
  for (const u of sorted) {
    if (u.start > p) out.push({ start: p, end: u.start });
    p = Math.max(p, u.end);
  }
  if (p < range.end) out.push({ start: p, end: range.end });
  return out;
}
