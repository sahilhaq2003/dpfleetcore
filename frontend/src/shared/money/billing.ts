// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Billing quantities and approved-rate revenue estimates (R-BIL-01..04, R-DASH-03/04).
 * Quantities per basis are kept apart; nothing ever sums hours with tonnes or trips.
 */
import { add, dec, hoursFromSeconds, mul, toFixed, tryDec, ZERO, type Dec } from './decimal.ts';

export const BILLING_BASES = ['HOURLY', 'PER_TONNE', 'PER_TRIP'] as const;
export type BillingBasis = (typeof BILLING_BASES)[number];

export interface BillableRecord {
  basis: BillingBasis | null;
  billableSec: number;
  tonnes: string | null;
  trips: number | null;
  /** Rate is only usable when approved by office (never inferred from SMS). */
  rate: string | null;
  rateApproved: boolean;
  verified: boolean;
}

export interface Estimate {
  quantity: string | null;
  unit: 'h' | 't' | 'trip' | null;
  amount: string | null;
  reason?: 'NO_BASIS' | 'NO_APPROVED_RATE' | 'NO_QUANTITY';
}

export function estimateRevenue(r: BillableRecord): Estimate {
  if (!r.basis) return { quantity: null, unit: null, amount: null, reason: 'NO_BASIS' };
  let q: Dec | null;
  let unit: Estimate['unit'];
  if (r.basis === 'HOURLY') {
    q = hoursFromSeconds(r.billableSec);
    unit = 'h';
  } else if (r.basis === 'PER_TONNE') {
    q = tryDec(r.tonnes);
    unit = 't';
  } else {
    q = r.trips === null ? null : dec(r.trips);
    unit = 'trip';
  }
  const quantity = q === null ? null : toFixed(q, unit === 't' ? 3 : 2);
  if (q === null) return { quantity, unit, amount: null, reason: 'NO_QUANTITY' };
  const rate = r.rateApproved ? tryDec(r.rate) : null;
  if (rate === null) return { quantity, unit, amount: null, reason: 'NO_APPROVED_RATE' };
  return { quantity, unit, amount: toFixed(mul(q, rate), 2) };
}

export interface BasisTotals {
  hourly: { hours: string; records: number };
  perTonne: { tonnes: string; records: number };
  perTrip: { trips: number; records: number };
  /** Revenue from records that had an approved rate only; count of excluded records reported. */
  estimatedRevenueCad: string;
  recordsWithoutApprovedRate: number;
}

/** Dashboard/report totals; verified-only by default (R-VER-05). */
export function totalsByBasis(records: readonly BillableRecord[], opts: { includeUnverified?: boolean } = {}): BasisTotals {
  let hours: Dec = ZERO;
  let tonnes: Dec = ZERO;
  let trips = 0;
  let revenue: Dec = ZERO;
  let noRate = 0;
  const counts = { HOURLY: 0, PER_TONNE: 0, PER_TRIP: 0 };
  for (const r of records) {
    if (!r.verified && !opts.includeUnverified) continue;
    if (!r.basis) continue;
    counts[r.basis] += 1;
    if (r.basis === 'HOURLY') hours = add(hours, hoursFromSeconds(r.billableSec));
    if (r.basis === 'PER_TONNE') tonnes = add(tonnes, tryDec(r.tonnes) ?? ZERO);
    if (r.basis === 'PER_TRIP') trips += r.trips ?? 0;
    const e = estimateRevenue(r);
    if (e.amount !== null) revenue = add(revenue, dec(e.amount));
    else noRate += 1;
  }
  return {
    hourly: { hours: toFixed(hours, 2), records: counts.HOURLY },
    perTonne: { tonnes: toFixed(tonnes, 3), records: counts.PER_TONNE },
    perTrip: { trips, records: counts.PER_TRIP },
    estimatedRevenueCad: toFixed(revenue, 2),
    recordsWithoutApprovedRate: noRate,
  };
}
