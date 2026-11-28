/**
 * Duplicate detection keys (R-VER-03, MDP §21).
 * - File level: SHA-256 of bytes (computed in the API with node:crypto) → unique index.
 * - Near-duplicate images: 64-bit difference hash computed by the OCR service; compared by Hamming distance.
 * - Ticket level: normalized ticket number scoped to the issuer (pre-printed ticket books
 *   such as FMJ's are numbered by the carrier, not the client) — see requirements-analysis §12.
 * - Receipt level: supplier + receipt number + date + total.
 */

export function normalizeTicketNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = raw.toUpperCase().trim().replace(/^(?:N[O°º]\.?\s*(?:DE\s+)?(?:BILLET|TICKET)?|BILLET|TICKET|#)\s*[:#]?\s*/i, '').replace(/[\s.\-_/]/g, '');
  // Common OCR confusions in numeric ticket numbers.
  const fixed = /^[0-9OIlSB]+$/.test(n) && /\d/.test(n) ? n.replace(/O/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8') : n;
  return fixed.length ? fixed : null;
}

export function ticketDuplicateKey(issuerId: string, ticketNumber: string | null): string | null {
  const n = normalizeTicketNumber(ticketNumber);
  return n ? `${issuerId}:${n}` : null;
}

export function receiptDuplicateKey(r: { supplier: string | null; receiptNumber: string | null; date: string | null; total: string | null }): string | null {
  if (!r.receiptNumber || !r.date) return null;
  const sup = (r.supplier ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '');
  return `${sup}:${r.receiptNumber.replace(/\s/g, '')}:${r.date}:${r.total ?? ''}`;
}

/** Hamming distance between two 16-hex-char perceptual hashes. */
export function hammingHex(a: string, b: string): number {
  if (a.length !== b.length) throw new Error('Hash length mismatch');
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let d = 0;
  while (x) {
    d += Number(x & 1n);
    x >>= 1n;
  }
  return d;
}

export const NEAR_DUPLICATE_MAX_DISTANCE = 6;
