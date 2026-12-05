import { RoleKey, type PrismaClient } from '@prisma/client';
import { FMJ_JOB_NUMBER_FORMAT, JOB_NUMBER_FORMAT_KEY, usesFmjJobNumbers } from '../../src/services/jobNumber.ts';

/** Legacy identifier used only to bootstrap older databases before the company setting exists. */
export const FMJ_ADMIN_EMAIL = 'pro@fmjtransport.ca';
const ADMIN_ROLES: RoleKey[] = [RoleKey.COMPANY_OWNER, RoleKey.COMPANY_ADMIN, RoleKey.ADMIN];

/**
 * Resolve FMJ through its immutable company feature setting. The legacy email is only a safe
 * bootstrap fallback, so changing the administrator's login never breaks later maintenance runs.
 */
export async function resolveFmjTenant(prisma: PrismaClient) {
  const configured = await prisma.companySetting.findMany({
    where: { key: JOB_NUMBER_FORMAT_KEY },
    include: { company: true },
  });
  const fmjSettings = configured.filter((setting) => usesFmjJobNumbers(setting.value));
  if (fmjSettings.length > 1) {
    throw new Error(`${FMJ_JOB_NUMBER_FORMAT} job numbering is enabled for multiple companies; refusing to guess.`);
  }
  if (fmjSettings.length === 1) {
    const company = fmjSettings[0]!.company;
    if (company.status !== 'ACTIVE') throw new Error(`Company ${company.slug} is ${company.status}, not ACTIVE.`);
    const membership = await prisma.companyMembership.findFirst({
      where: { companyId: company.id, status: 'ACTIVE', roleKey: { in: ADMIN_ROLES } },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!membership) throw new Error(`Company ${company.slug} has no ACTIVE owner/admin membership.`);
    return { user: membership.user, membership, company };
  }

  const user = await prisma.user.findUnique({ where: { email: FMJ_ADMIN_EMAIL }, include: { memberships: { include: { company: true } } } });
  if (!user) throw new Error(`FMJ company setting and legacy admin ${FMJ_ADMIN_EMAIL} were not found.`);
  const adminMemberships = user.memberships.filter((m) => m.status === 'ACTIVE' && ADMIN_ROLES.includes(m.roleKey));
  if (adminMemberships.length === 0) throw new Error(`${FMJ_ADMIN_EMAIL} has no ACTIVE owner/admin membership.`);
  if (adminMemberships.length > 1) {
    throw new Error(`${FMJ_ADMIN_EMAIL} is an active admin of ${adminMemberships.length} companies (${adminMemberships.map((m) => m.company.slug).join(', ')}); refusing to guess.`);
  }
  const membership = adminMemberships[0]!;
  if (membership.company.status !== 'ACTIVE') throw new Error(`Company ${membership.company.slug} is ${membership.company.status}, not ACTIVE.`);
  return { user, membership, company: membership.company };
}
