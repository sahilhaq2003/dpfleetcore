import { PrismaClient } from '@prisma/client';

export const JOB_RECYCLE_RETENTION_DAYS = 30;

/**
 * Jobs in the recycle bin (deletedAt set) are hidden from every job read
 * unless the query explicitly filters on `deletedAt` (recycle bin views).
 */
function withoutDeletedJobs<T extends { where?: Record<string, unknown> }>(args: T): T {
  if (args.where && 'deletedAt' in args.where) return args;
  return { ...args, where: { ...(args.where ?? {}), deletedAt: null } };
}

const baseClient = new PrismaClient();

export const prisma = baseClient.$extends({
  query: {
    job: {
      findMany({ args, query }) { return query(withoutDeletedJobs(args)); },
      findFirst({ args, query }) { return query(withoutDeletedJobs(args)); },
      findFirstOrThrow({ args, query }) { return query(withoutDeletedJobs(args)); },
      count({ args, query }) { return query(withoutDeletedJobs(args)); },
      groupBy({ args, query }) { return query(withoutDeletedJobs(args as { where?: Record<string, unknown> }) as typeof args); },
      aggregate({ args, query }) { return query(withoutDeletedJobs(args)); },
    },
  },
});
