import { RoleKey, type PrismaClient } from '@prisma/client';

/** FMJ-only scripts act on exactly one tenant: the company this admin account owns/administers. */
export const FMJ_ADMIN_EMAIL = 'pro@fmjtransport.ca';
const ADMIN_ROLES: RoleKey[] = [RoleKey.COMPANY_OWNER, RoleKey.COMPANY_ADMIN, RoleKey.ADMIN];

/**
 * Resolve the FMJ company strictly through its admin account: the user must have exactly one
 * ACTIVE owner/admin membership, in an ACTIVE company. Anything else stops the script.
 */
export async function resolveFmjTenant(prisma: PrismaClient) {
  const user = await prisma.user.findUnique({
    where: { email: FMJ_ADMIN_EMAIL },
    include: { memberships: { include: { company: true } } },
  });
  if (!user) throw new Error(`Target admin ${FMJ_ADMIN_EMAIL} was not found.`);
  const adminMemberships = user.memberships.filter((m) => m.status === 'ACTIVE' && ADMIN_ROLES.includes(m.roleKey));
  if (adminMemberships.length === 0) throw new Error(`${FMJ_ADMIN_EMAIL} has no ACTIVE owner/admin membership.`);
  if (adminMemberships.length > 1) {
    throw new Error(`${FMJ_ADMIN_EMAIL} is an active admin of ${adminMemberships.length} companies (${adminMemberships.map((m) => m.company.slug).join(', ')}); refusing to guess.`);
  }
  const membership = adminMemberships[0]!;
  if (membership.company.status !== 'ACTIVE') throw new Error(`Company ${membership.company.slug} is ${membership.company.status}, not ACTIVE.`);
  return { user, membership, company: membership.company };
}
