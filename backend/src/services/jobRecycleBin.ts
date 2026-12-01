import { JOB_RECYCLE_RETENTION_DAYS, prisma } from '../config/prisma.ts';

export function recycleCutoff(now = new Date()): Date {
  return new Date(now.getTime() - JOB_RECYCLE_RETENTION_DAYS * 24 * 3_600_000);
}

export function recycleDaysLeft(deletedAt: Date, now = new Date()): number {
  const expires = deletedAt.getTime() + JOB_RECYCLE_RETENTION_DAYS * 24 * 3_600_000;
  return Math.max(0, Math.ceil((expires - now.getTime()) / (24 * 3_600_000)));
}

/** Permanently removes jobs that have been in the recycle bin longer than the retention period. */
export async function purgeExpiredDeletedJobs(): Promise<number> {
  const expired = await prisma.job.findMany({ where: { deletedAt: { lt: recycleCutoff() } }, select: { id: true } });
  let purged = 0;
  for (const job of expired) {
    try {
      await prisma.job.delete({ where: { id: job.id } });
      purged += 1;
    } catch {
      /* keep it for the next run if related records still block deletion */
    }
  }
  return purged;
}

export function startJobRecycleBinPurge(): void {
  void purgeExpiredDeletedJobs().catch(() => undefined);
  setInterval(() => { void purgeExpiredDeletedJobs().catch(() => undefined); }, 6 * 60 * 60_000);
}
