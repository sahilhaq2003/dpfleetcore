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

export type OwnershipTone = 'abdul' | 'elie' | 'partner' | 'company';

/**
 * Row colour for the fleet list: Abdul's partner trucks red, Elie's purple, other partners amber,
 * company-owned neutral. Matching ignores case, accents and extra words ("Élie", "abdul ").
 */
export function ownershipTone(truck: { ownershipType?: string | null; businessPartnerName?: string | null }): OwnershipTone {
  if (truck.ownershipType !== 'PARTNER') return 'company';
  const name = (truck.businessPartnerName ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/\babdul\b/.test(name)) return 'abdul';
  if (/\belie\b/.test(name)) return 'elie';
  return 'partner';
}

export const OWNERSHIP_ROW_CLASS: Record<OwnershipTone, string> = {
  abdul: 'bg-red-50 dark:bg-red-950/30 border-l-4 border-l-red-500',
  elie: 'bg-purple-50 dark:bg-purple-950/30 border-l-4 border-l-purple-500',
  partner: 'bg-amber-50/60 dark:bg-amber-950/20 border-l-4 border-l-amber-400',
  company: 'border-l-4 border-l-transparent',
};

export const OWNERSHIP_BADGE_CLASS: Record<OwnershipTone, string> = {
  abdul: 'border-red-300 bg-red-100 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200',
  elie: 'border-purple-300 bg-purple-100 text-purple-800 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-200',
  partner: 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
  company: 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]',
};
