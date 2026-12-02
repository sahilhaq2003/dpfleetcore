// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Paste a client's dispatch message (SMS / WhatsApp / email) → pre-filled New Job form values.
 *
 * Deterministic and rules-only: no LLM, no network. It is a thin adapter over the tested
 * rule engine in ../sms/extract.ts, which owns the regexes and dictionaries. This module:
 *  - matches the client against the tenant's real `clients` (name + aliases),
 *  - maps engine fields onto the job form (truck category, billing method, site label…),
 *  - turns engine statuses into high / medium / low confidence,
 *  - resolves relative dates ("demain") and missing years against ctx.today,
 *  - lists every fragment it did not use, so nothing is silently lost.
 * A field that is not clearly in the message stays null. Values are never guessed.
 * Pure TS, browser-safe (synced to frontend/src/shared).
 */
import { DEFAULT_DICTIONARIES, type ExtractionDictionaries } from '../sms/dictionaries.ts';
import { extractSms, type Field } from '../sms/extract.ts';
import { fold, type Span } from '../sms/text.ts';

export type Confidence = 'high' | 'medium' | 'low';

export interface FieldResult<T> {
  value: T | null;
  confidence: Confidence;
  /** [start, end) into the ORIGINAL pasted text. */
  source?: Span;
  /** i18n key */
  warning?: string;
}

export type JobBillingMethod = 'by_hour' | 'by_ton' | 'voyage';

export interface ParsedJobFields {
  clientId: FieldResult<string>;
  clientJobRef: FieldResult<string>;
  jobDate: FieldResult<string>;
  startTime: FieldResult<string>;
  truckQuantity: FieldResult<number>;
  truckType: FieldResult<string>;
  siteLocation: FieldResult<string>;
  siteContact: FieldResult<string>;
  pickupLocation: FieldResult<string>;
  material: FieldResult<string>;
  dumpLocation: FieldResult<string>;
  jobType: FieldResult<string>;
  billingMethod: FieldResult<JobBillingMethod>;
  instructions: FieldResult<string>;
}

export interface ParseResult {
  fields: ParsedJobFields;
  /** Client name seen in the message but not in master data (for "Create client « X »"). */
  detectedClientName: string | null;
  /** Fragments of the message that no field consumed. */
  unparsed: string[];
  /** i18n keys */
  warnings: string[];
}

export interface ParseContext {
  clients: readonly { id: string; name: string; aliases?: readonly string[] }[];
  /** YYYY-MM-DD in the company time zone. */
  today: string;
  timezone: string;
}

/**
 * Engine equipment id → fleet truck category shown on the job form.
 * PROVISIONAL (D-02 / D-30): "3ESS" vs "3 ess hybride" needs office confirmation. Edit here only.
 */
export const TRUCK_CATEGORY_BY_EQUIPMENT: Record<string, string> = {
  'eq-3ess-hyb': '3 essieux hybride',
  'eq-3ess': '3 essieux (3ESS)',
  'eq-2ss': 'Semi 2SS',
  'eq-4ss': 'Semi 4 Axle',
  'eq-flowboy': 'Flow Boy',
  'eq-10r': '10 roues',
  'eq-12r': '12 roues',
  'eq-toile': 'Toile',
};
export const TRUCK_CATEGORIES: readonly string[] = [...new Set(Object.values(TRUCK_CATEGORY_BY_EQUIPMENT))];

const BILLING_BY_BASIS: Record<string, JobBillingMethod> = { HOURLY: 'by_hour', PER_TONNE: 'by_ton', PER_TRIP: 'voyage' };

/** Words that carry no job data once the real fields are taken (courtesy, connectors). */
const FILLER = new Set([
  'merci', 'bonjour', 'bonsoir', 'salut', 'allo', 'svp', 'stp', 'thanks', 'thank', 'you', 'hi', 'hello', 'please', 'ok', 'bonne', 'journee',
  'job', 'jobs', 'pour', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'et', 'en', 'for', 'at', 'the', 'of', 'to', 'x',
  'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'contremaitre', 'foreman', 'vide', 'domper', 'dumper', 'decharger', 'chargement',
]);

const none = <T>(): FieldResult<T> => ({ value: null, confidence: 'high' });

/** NFC-normalises while keeping a map from each normalised index to its original index. */
function normalizeWithMap(original: string): { text: string; toOrig: number[] } {
  if (original.normalize('NFC') === original) return { text: original, toOrig: Array.from({ length: original.length + 1 }, (_, i) => i) };
  let text = '';
  const toOrig: number[] = [];
  for (const m of original.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const n = m[0].normalize('NFC');
    for (let k = 0; k < n.length; k++) toOrig.push(m.index);
    text += n;
  }
  toOrig.push(original.length);
  return { text, toOrig };
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const capFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function parseDispatchMessage(original: string, ctx: ParseContext): ParseResult {
  const { text, toOrig } = normalizeWithMap(original);
  const mapSpan = (s: Span): Span => ({ start: toOrig[s.start] ?? 0, end: toOrig[s.end] ?? original.length });
  const outer = (spans: readonly Span[]): Span | undefined =>
    spans.length ? mapSpan({ start: Math.min(...spans.map((s) => s.start)), end: Math.max(...spans.map((s) => s.end)) }) : undefined;

  const dictionaries: ExtractionDictionaries = {
    ...DEFAULT_DICTIONARIES,
    clients: ctx.clients.map((c) => ({ id: c.id, label: c.name, aliases: [c.name, ...(c.aliases ?? [])] })),
  };
  const d = extractSms(text, { dictionaries, receivedAt: Date.parse(`${ctx.today}T12:00:00Z`), timeZone: ctx.timezone });
  const warnings: string[] = [];

  /** Generic engine field → form field. A value with competing candidates is left blank. */
  function from<T, U>(f: Field<T>, map: (v: T) => U | null = (v) => v as unknown as U): FieldResult<U> {
    const warning = f.reasons[0];
    if (warning) warnings.push(...f.reasons);
    if (f.value === null) return { value: null, confidence: f.status === 'MISSING' ? 'high' : 'low', source: outer(f.spans), ...(warning ? { warning } : {}) };
    const confidence: Confidence = f.status === 'EXTRACTED' && f.certainty === 'exact' ? 'high' : 'medium';
    return { value: map(f.value), confidence, source: outer(f.spans), ...(warning ? { warning } : {}) };
  }

  // Date: the engine never sets inferred values. Here the dispatcher reviews the form, so a single
  // inferred candidate (nearest future year, "demain") is offered as medium/low confidence.
  let jobDate: FieldResult<string> = from(d.date);
  if (d.date.value === null && d.date.status !== 'MISSING') {
    const span = outer(d.date.spans);
    const reasons = d.date.reasons;
    let candidate: string | null = d.date.candidates.length === 1 ? d.date.candidates[0]! : null;
    if (reasons.includes('sms.reason.relativeDate') && span) {
      const word = fold(original.slice(span.start, span.end));
      candidate = /apres-demain/.test(word) ? addDays(ctx.today, 2) : /demain|tomorrow/.test(word) ? addDays(ctx.today, 1) : /aujourd|today|ce soir|tonight/.test(word) ? ctx.today : null;
    }
    // Weekday-only and multiple distinct dates stay blank: picking one would be a guess.
    if (reasons.includes('sms.reason.weekdayOnly') || reasons.includes('sms.reason.multipleDates')) candidate = null;
    const low = reasons.includes('sms.reason.weekdayMismatch') || reasons.includes('sms.reason.dayMonthOrder');
    jobDate = { value: candidate, confidence: candidate && !low ? 'medium' : 'low', ...(span ? { source: span } : {}), ...(jobDate.warning ? { warning: jobDate.warning } : {}) };
  }

  // Truck type + quantity: one equipment line maps cleanly; several different types stay blank.
  const eq = d.equipment.value ?? [];
  const categories = [...new Set(eq.map((l) => TRUCK_CATEGORY_BY_EQUIPMENT[l.equipmentId] ?? l.label))];
  const truckType: FieldResult<string> = categories.length === 1
    ? { value: categories[0]!, confidence: 'high', source: outer(d.equipment.spans) }
    : categories.length > 1 ? { value: null, confidence: 'low', source: outer(d.equipment.spans), warning: 'dispatchMessage.warning.multipleTruckTypes' } : none();
  if (categories.length > 1) warnings.push('dispatchMessage.warning.multipleTruckTypes');
  if (eq.some((l) => l.equipmentId === 'eq-3ess')) warnings.push('dispatchMessage.warning.truckMappingProvisional');

  // Site: optional site name line ("BOMBARDIER") + address.
  const site = from(d.site, (v) => v.text);
  const project = d.project.value ? d.project.value.replace(/\s+/g, ' ').trim() : null;
  const projectLabel = project && project === project.toUpperCase() ? project.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, p: string, c: string) => p + c.toUpperCase()) : project;
  const siteLocation: FieldResult<string> = projectLabel
    ? { ...site, value: site.value ? `${projectLabel}, ${site.value}` : projectLabel, confidence: site.value ? site.confidence : 'medium', source: outer([...d.project.spans, ...d.site.spans]) }
    : site;

  // Instructions: safety lines verbatim (without *** decoration) + leftover instructions.
  // A work type directly before an instruction ("POUR EXCAVATION DE AB / TRACÉ") stays with it.
  const instructionSpans: Span[] = [];
  const instructionTexts: string[] = [];
  for (const [i, s] of (d.safetyInstructions.value ?? []).entries()) {
    instructionTexts.push(s.replace(/^[*\s]+|[*\s]+$/g, ''));
    const sp = d.safetyInstructions.spans[i];
    if (sp) instructionSpans.push(sp);
  }
  for (const p of d.pendingInstructions) {
    let span = p.span;
    const wt = d.workType.spans.find((w) => w.end <= span.start && /^\s*(?:de|du|des|d'|pour|for|of)?\s*$/i.test(fold(text.slice(w.end, span.start))));
    if (wt) span = { start: wt.start, end: span.end };
    instructionSpans.push(span);
    instructionTexts.push(text.slice(span.start, span.end).trim());
  }
  const instructions: FieldResult<string> = instructionTexts.length
    ? { value: instructionTexts.join('\n'), confidence: d.pendingInstructions.length ? 'medium' : 'high', source: outer(instructionSpans) }
    : none();

  // Client: matched against master data only. Unknown signature → warn with the detected name.
  const client = from(d.client, (v) => v.id);
  let detectedClientName: string | null = null;
  const clientSpans = [...d.client.spans];
  if (client.value === null) {
    const sig = signatureLine(text);
    if (sig) {
      detectedClientName = sig.name;
      clientSpans.push(sig.span);
      warnings.push('dispatchMessage.warning.clientNotFound');
      client.warning = 'dispatchMessage.warning.clientNotFound';
      client.confidence = 'low';
      client.source = mapSpan(sig.span);
    }
  }

  // Site contact: an un-labelled capitalised name with no other role (Example B) → medium confidence.
  const siteContact = from(d.foreman, (v) => v.name);
  if (siteContact.value === null && d.foreman.status === 'NEEDS_CONFIRMATION' && d.foreman.candidates.length === 1) {
    siteContact.value = d.foreman.candidates[0]!.name;
    siteContact.confidence = 'medium';
  }

  const fields: ParsedJobFields = {
    clientId: client,
    clientJobRef: from(d.jobReference),
    jobDate,
    startTime: from(d.startTime),
    truckQuantity: from(d.numberOfTrucks),
    truckType,
    siteLocation,
    siteContact,
    pickupLocation: from(d.pickup, (v) => v.text),
    material: from(d.material, (v) => capFirst(v)),
    dumpLocation: from(d.dump, (v) => v.text),
    jobType: from(d.workType, (v) => v.label),
    billingMethod: from(d.billingBasis, (v) => BILLING_BY_BASIS[v] ?? null),
    instructions,
  };

  // Unparsed: everything not covered by a field span, minus filler words and punctuation.
  const used: Span[] = [
    ...clientSpans, ...d.jobReference.spans, ...d.project.spans, ...d.date.spans, ...d.startTime.spans, ...d.pickup.spans,
    ...d.site.spans, ...d.dump.spans, ...d.material.spans, ...d.workType.spans, ...d.equipment.spans, ...d.numberOfTrucks.spans,
    ...d.billingBasis.spans, ...d.foreman.spans, ...d.safetyInstructions.spans, ...instructionSpans, ...d.contacts.map((c) => c.span),
  ].sort((a, b) => a.start - b.start);
  const unparsed: string[] = [];
  let pos = 0;
  const flush = (end: number): void => {
    for (const piece of text.slice(pos, end).split(/[\n|;]+/)) {
      const clean = piece.replace(/[^\p{L}\p{N}'’\-/ ]+/gu, ' ').replace(/\s+/g, ' ').trim();
      const meaningful = fold(clean).split(/[\s'’/-]+/).filter((w) => w && !FILLER.has(w));
      if (meaningful.length) unparsed.push(clean);
    }
  };
  for (const s of used) {
    if (s.start > pos) flush(s.start);
    pos = Math.max(pos, s.end);
  }
  flush(text.length);

  return { fields, detectedClientName, unparsed, warnings: [...new Set(warnings)] };
}

/** Last line that looks like a sign-off company name: 1–3 letter-only words, no digits. */
function signatureLine(text: string): { name: string; span: Span } | null {
  const lines = [...text.matchAll(/[^\n]+/g)].reverse();
  for (const m of lines) {
    const raw = m[0];
    const t = raw.replace(/[^\p{L}\s'’-]/gu, '').trim();
    if (!t) continue;
    const words = t.split(/\s+/);
    if (/\d/.test(raw) || words.length > 3 || words.some((w) => FILLER.has(fold(w)))) return null;
    const start = m.index + raw.indexOf(t);
    return { name: t, span: { start, end: start + t.length } };
  }
  return null;
}
