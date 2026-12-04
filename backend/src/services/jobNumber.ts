import { prisma } from '../config/prisma.ts';

const FMJ_ADMIN_EMAIL = 'pro@fmjtransport.ca';
const FMJ_ADMIN_ROLES = ['COMPANY_OWNER', 'COMPANY_ADMIN', 'ADMIN'] as const;

/** Compact daily dispatch prefix: 2026-11-30 -> VF-261130-. */
export function compactJobNumberPrefix(serviceDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(serviceDate);
  if (!match) throw new Error(`Invalid service date: ${serviceDate}`);
  return `VF-${match[1]!.slice(2)}${match[2]}${match[3]}-`;
}

/** FMJ convention: two-digit year plus a three-digit running sequence (for example 26106). */
export function nextFmjJobNumber(serviceDate: string, existingNumbers: readonly string[]): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(serviceDate);
  if (!match) throw new Error(`Invalid service date: ${serviceDate}`);
  const year = match[1]!.slice(2);
  // FMJ's established 2026 register continues at 106. Later years start at 001.
  const registerFloor = year === '26' ? 105 : 0;
  const highest = existingNumbers.reduce((max, number) => {
    const sequence = new RegExp(`^${year}(\\d{3})$`).exec(number)?.[1];
    return sequence ? Math.max(max, Number(sequence)) : max;
  }, registerFloor);
  return `${year}${String(highest + 1).padStart(3, '0')}`;
}

/**
 * A five-digit FMJ reference pasted on its own line is the actual job number. It must agree with
 * the service year (26106 for 2026) and occur verbatim in the original dispatch message.
 */
export function fmjJobNumberFromMessage(serviceDate: string, parsedReference: string | null | undefined, originalMessage: string | null | undefined): string | null {
  const year = /^(\d{4})-\d{2}-\d{2}$/.exec(serviceDate)?.[1]?.slice(2);
  const reference = parsedReference?.trim() ?? '';
  if (!year || !new RegExp(`^${year}\\d{3}$`).test(reference) || !originalMessage) return null;
  const escaped = reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\d])${escaped}([^\\d]|$)`).test(originalMessage) ? reference : null;
}

/**
 * Generate a short, human-readable number such as VF-261130-001.
 * Existing long-format numbers remain unchanged so links and audit history stay valid.
 */
export async function nextCompactJobNumber(
  companyId: string,
  serviceDate: string,
  parsedReference?: string | null,
  originalMessage?: string | null,
): Promise<string> {
  const fmjMembership = await prisma.companyMembership.findFirst({
    where: {
      companyId,
      status: 'ACTIVE',
      roleKey: { in: [...FMJ_ADMIN_ROLES] },
      user: { email: FMJ_ADMIN_EMAIL },
    },
    select: { id: true },
  });
  if (fmjMembership) {
    const fromMessage = fmjJobNumberFromMessage(serviceDate, parsedReference, originalMessage);
    if (fromMessage) {
      const duplicate = await prisma.job.findFirst({ where: { companyId, jobNumber: fromMessage, deletedAt: undefined }, select: { id: true } });
      if (!duplicate) return fromMessage;
    }
    const year = serviceDate.slice(2, 4);
    const existing = await prisma.job.findMany({
      where: { companyId, jobNumber: { startsWith: year }, deletedAt: undefined }, // recycle-bin jobs keep their numbers
      select: { jobNumber: true },
      take: 2000,
    });
    return nextFmjJobNumber(serviceDate, existing.map((job) => job.jobNumber));
  }

  const prefix = compactJobNumberPrefix(serviceDate);
  const existing = await prisma.job.findMany({
    where: { companyId, jobNumber: { startsWith: prefix }, deletedAt: undefined }, // recycle-bin jobs keep their numbers
    select: { jobNumber: true },
    take: 2000,
  });
  const highest = existing.reduce((max, job) => {
    const sequence = Number(job.jobNumber.slice(prefix.length));
    return Number.isInteger(sequence) && sequence > max ? sequence : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(3, '0')}`;
}
