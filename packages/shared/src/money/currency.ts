/**
 * Currency handling (R-FUEL-05). Original currency is always retained.
 * CAD figures are only produced from an APPROVED exchange-rate record.
 */
import { dec, mul, toFixed, type Dec } from './decimal.ts';

export const SUPPORTED_CURRENCIES = ['CAD', 'USD'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export interface ExchangeRate {
  id: string;
  from: Currency;
  to: Currency;
  /** Effective local date "YYYY-MM-DD". */
  effectiveDate: string;
  rate: string; // decimal string
  approved: boolean;
}

export type Conversion =
  | { status: 'SAME_CURRENCY'; amount: string }
  | { status: 'CONVERTED'; amount: string; rateId: string; rate: string }
  | { status: 'NOT_CONVERTED'; reason: 'NO_APPROVED_RATE' | 'UNKNOWN_CURRENCY' };

/**
 * Uses the most recent approved rate effective on or before the transaction date.
 * Never falls back to an unapproved or future rate, never assumes 1:1.
 */
export function convertToCad(amount: string, currency: string | null, transactionDate: string, rates: readonly ExchangeRate[]): Conversion {
  if (currency === null || !(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) {
    return { status: 'NOT_CONVERTED', reason: 'UNKNOWN_CURRENCY' };
  }
  if (currency === 'CAD') return { status: 'SAME_CURRENCY', amount: toFixed(dec(amount), 2) };
  const candidate = rates
    .filter((r) => r.approved && r.from === currency && r.to === 'CAD' && r.effectiveDate <= transactionDate)
    .sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1))[0];
  if (!candidate) return { status: 'NOT_CONVERTED', reason: 'NO_APPROVED_RATE' };
  const cad: Dec = mul(dec(amount), dec(candidate.rate));
  return { status: 'CONVERTED', amount: toFixed(cad, 2), rateId: candidate.id, rate: candidate.rate };
}
