export interface CurrencyOption {
  code: string;
  symbol: string;
  label: string;
}

export const CURRENCIES: readonly CurrencyOption[] = [
  { code: 'CAD', symbol: '$', label: 'CAD ($) — Canadian Dollar' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
  { code: 'LKR', symbol: 'Rs ', label: 'LKR (Rs) — Sri Lankan Rupee' },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$) — Australian Dollar' },
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'AED', symbol: 'AED ', label: 'AED — UAE Dirham' },
  { code: 'CHF', symbol: 'CHF ', label: 'CHF — Swiss Franc' },
] as const;

export function currencySymbol(code?: string | null): string {
  const c = (code || 'CAD').toUpperCase();
  return CURRENCIES.find((x) => x.code === c)?.symbol ?? `${c} `;
}

export function formatMoney(amount: number | string | null | undefined, code?: string | null, decimals = 2): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const sym = currencySymbol(code);
  return `${sym}${safe.toFixed(decimals)}`;
}
