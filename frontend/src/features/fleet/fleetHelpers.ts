import { findPartner, type FleetPartnersSetting, type PartnerColor } from '../../shared/fleet/partners.ts';

/** Card types offered on the gas-bill form, in matching priority ("TD VISA" before "VISA"). */
const CARD_TYPES: Array<[RegExp, string]> = [
  [/\bSUPER\s*PASS\b/i, 'SuperPass'],
  [/\bPETRO\b/i, 'PETRO'],
  [/\bAMEX\b/i, 'AMEX'],
  [/\bTD\s+VISA\b/i, 'TD VISA'],
  [/\bVISA\b/i, 'VISA'],
  [/\bMASTER\s*CARD\b/i, 'MasterCard'],
];

/**
 * Split a truck's saved fuel card ("PETRO #00056", "AMEX (92055)", "VISA (3143) / AMEX 069")
 * into the gas-bill form's card type + number. Nothing is dropped: when a truck lists several
 * cards, the first card's type is used and the number keeps the rest so the user can pick.
 */
export function parseFuelCardHint(hint: string | null | undefined): { cardType: string; cardNumber: string } | null {
  const raw = hint?.trim();
  if (!raw) return null;
  let first: { index: number; length: number; type: string } | null = null;
  for (const [re, type] of CARD_TYPES) {
    const m = re.exec(raw);
    if (m && (first === null || m.index < first.index)) first = { index: m.index, length: m[0].length, type };
  }
  if (!first) return { cardType: 'Other', cardNumber: raw };
  const rest = (raw.slice(0, first.index) + raw.slice(first.index + first.length)).trim();
  const cardNumber = rest.includes('/')
    ? rest.replace(/[()]/g, '').replace(/\s+/g, ' ').trim()
    : rest.replace(/[()#]/g, '').trim();
  return { cardType: first.type, cardNumber };
}

/** 'company' = no colour (company-owned, or the company has no fleet partners); else the partner's colour. */
export type OwnershipTone = PartnerColor | 'partner' | 'company';

/**
 * Row colour for the fleet list, from the company's own partner list (FMJ: Abdul red, Elie purple).
 * Companies without fleet partners switched on never get partner colours.
 */
export function ownershipTone(
  truck: { ownershipType?: string | null; businessPartnerName?: string | null },
  partners: FleetPartnersSetting | null | undefined,
): OwnershipTone {
  if (!partners?.enabled || truck.ownershipType !== 'PARTNER') return 'company';
  return findPartner(partners, truck.businessPartnerName)?.color ?? 'partner';
}

export const OWNERSHIP_ROW_CLASS: Record<OwnershipTone, string> = {
  red: 'bg-red-50 dark:bg-red-950/30 border-l-4 border-l-red-500',
  purple: 'bg-purple-50 dark:bg-purple-950/30 border-l-4 border-l-purple-500',
  amber: 'bg-amber-50/60 dark:bg-amber-950/20 border-l-4 border-l-amber-400',
  blue: 'bg-blue-50 dark:bg-blue-950/30 border-l-4 border-l-blue-500',
  green: 'bg-green-50 dark:bg-green-950/30 border-l-4 border-l-green-500',
  teal: 'bg-teal-50 dark:bg-teal-950/30 border-l-4 border-l-teal-500',
  pink: 'bg-pink-50 dark:bg-pink-950/30 border-l-4 border-l-pink-500',
  orange: 'bg-orange-50 dark:bg-orange-950/30 border-l-4 border-l-orange-500',
  partner: 'bg-amber-50/60 dark:bg-amber-950/20 border-l-4 border-l-amber-400',
  company: 'border-l-4 border-l-transparent',
};

export const OWNERSHIP_BADGE_CLASS: Record<OwnershipTone, string> = {
  red: 'border-red-300 bg-red-100 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200',
  purple: 'border-purple-300 bg-purple-100 text-purple-800 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-200',
  amber: 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
  blue: 'border-blue-300 bg-blue-100 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200',
  green: 'border-green-300 bg-green-100 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-200',
  teal: 'border-teal-300 bg-teal-100 text-teal-800 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-200',
  pink: 'border-pink-300 bg-pink-100 text-pink-800 dark:border-pink-800 dark:bg-pink-950 dark:text-pink-200',
  orange: 'border-orange-300 bg-orange-100 text-orange-800 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200',
  partner: 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
  company: 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]',
};
