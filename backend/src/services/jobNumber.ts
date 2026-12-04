import { prisma } from '../config/prisma.ts';

/** Compact daily dispatch prefix: 2026-11-30 -> VF-261130-. */
export function compactJobNumberPrefix(serviceDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(serviceDate);
  if (!match) throw new Error(`Invalid service date: ${serviceDate}`);
  return `VF-${match[1]!.slice(2)}${match[2]}${match[3]}-`;
}

/**
 * Generate a short, human-readable number such as VF-261130-001.
 * Existing long-format numbers remain unchanged so links and audit history stay valid.
 */
export async function nextCompactJobNumber(companyId: string, serviceDate: string): Promise<string> {
  const prefix = compactJobNumberPrefix(serviceDate);
  const existing = await prisma.job.findMany({
    where: { companyId, jobNumber: { startsWith: prefix } },
    select: { jobNumber: true },
    take: 2000,
  });
  const highest = existing.reduce((max, job) => {
    const sequence = Number(job.jobNumber.slice(prefix.length));
    return Number.isInteger(sequence) && sequence > max ? sequence : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(3, '0')}`;
}
