/**
 * Maps a ParseResult onto the New Job form. Pure (no React) so it can be unit-tested.
 * Rule: a field the dispatcher already edited is never overwritten silently; it is returned
 * in `conflicts` and the caller asks before replacing it.
 */
import type { Confidence, ParseResult } from '../../shared/dispatch-message/parse.ts';
import type { Span } from '../../shared/sms/text.ts';
import fr from '../../locales/fr-CA.json' with { type: 'json' };
import en from '../../locales/en-CA.json' with { type: 'json' };

export type FormField =
  | 'clientId' | 'clientReference' | 'jobDate' | 'startTime' | 'truckQuantity' | 'truckType' | 'location' | 'foremanName'
  | 'pickupLocation' | 'materialText' | 'dumpLocation' | 'jobType' | 'billingMethod' | 'instructions';

export type FormValues = Record<FormField, string | number>;

/** Parser field → form field. */
const FIELD_MAP: Record<keyof ParseResult['fields'], FormField> = {
  clientId: 'clientId', clientJobRef: 'clientReference', jobDate: 'jobDate', startTime: 'startTime', truckQuantity: 'truckQuantity',
  truckType: 'truckType', siteLocation: 'location', siteContact: 'foremanName', pickupLocation: 'pickupLocation', material: 'materialText',
  dumpLocation: 'dumpLocation', jobType: 'jobType', billingMethod: 'billingMethod', instructions: 'instructions',
};

export interface FillPlan {
  values: Partial<FormValues>;
  confidence: Partial<Record<FormField, Confidence>>;
  sources: Partial<Record<FormField, Span>>;
  /** Dirty fields whose current value differs from the parsed one. */
  conflicts: FormField[];
}

export function dirtyFields(current: FormValues, baseline: FormValues): Set<FormField> {
  return new Set((Object.keys(current) as FormField[]).filter((k) => String(current[k]) !== String(baseline[k])));
}

export function planFill(result: ParseResult, current: FormValues, dirty: ReadonlySet<FormField>, opts: { jobTypes: readonly string[] }): FillPlan {
  const plan: FillPlan = { values: {}, confidence: {}, sources: {}, conflicts: [] };
  for (const [key, field] of Object.entries(FIELD_MAP) as [keyof ParseResult['fields'], FormField][]) {
    const r = result.fields[key];
    if (r.value === null || r.value === '') continue;
    if (field === 'jobType' && !opts.jobTypes.includes(String(r.value))) continue;
    plan.values[field] = r.value;
    plan.confidence[field] = r.confidence;
    if (r.source) plan.sources[field] = r.source;
    if (dirty.has(field) && String(current[field]) !== String(r.value)) plan.conflicts.push(field);
  }
  return plan;
}

/** Drops the conflicting fields from a plan (dispatcher declined the overwrite). */
export function withoutConflicts(plan: FillPlan): FillPlan {
  const values = { ...plan.values };
  const confidence = { ...plan.confidence };
  for (const f of plan.conflicts) {
    delete values[f];
    delete confidence[f];
  }
  return { ...plan, values, confidence, conflicts: [] };
}

type Catalogue = Record<string, unknown>;
/** Lookup in the shared fr-CA / en-CA catalogues ({{var}} interpolation). */
export function tr(locale: string, key: string, vars: Record<string, string | number> = {}): string {
  let node: unknown = locale === 'fr-CA' ? (fr as Catalogue) : (en as Catalogue);
  for (const part of key.split('.')) node = node && typeof node === 'object' ? (node as Catalogue)[part] : undefined;
  const text = typeof node === 'string' ? node : key;
  return text.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(vars[k] ?? ''));
}
