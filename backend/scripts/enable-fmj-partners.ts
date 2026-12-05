/**
 * Switch "fleet partners" on for FMJ Transport ONLY (owner colours Abdul = red, Elie = purple,
 * partner ownership on trucks, partner SUPPLIER on job bills). Every other company keeps it off.
 *
 * Safety: the tenant is resolved through its company-scoped FMJ setting (the original email is
 * only a legacy fallback); dry-run by default; writing needs --apply --confirm=<companyId printed
 * by the dry-run>. Idempotent (re-running changes nothing).
 *
 *   npx tsx scripts/enable-fmj-partners.ts                                  # preview
 *   npx tsx scripts/enable-fmj-partners.ts --apply --confirm=<companyId>    # write
 */
import { PrismaClient } from '@prisma/client';
import { ulid } from 'ulid';
import { FLEET_PARTNERS_KEY, normalizeFleetPartners, type FleetPartnersSetting } from '../src/domain/fleet/partners.ts';
import { resolveFmjTenant } from './lib/fmjTenant.ts';

try { process.loadEnvFile(); } catch { /* environment may already be configured */ }

const FMJ_PARTNERS: FleetPartnersSetting = {
  enabled: true,
  partners: [
    { name: 'Abdul', color: 'red' },
    { name: 'Elie', color: 'purple' },
  ],
};

const prisma = new PrismaClient();

async function main() {
  const apply = process.argv.includes('--apply');
  const confirm = process.argv.find((a) => a.startsWith('--confirm='))?.slice('--confirm='.length);
  const { user, membership, company } = await resolveFmjTenant(prisma);
  console.log('Target tenant (resolved via admin account):');
  console.table([{ adminEmail: user.email, role: membership.roleKey, companyId: company.id, slug: company.slug, legalName: company.legalName, status: company.status }]);

  const current = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId: company.id, key: FLEET_PARTNERS_KEY } } });
  const before = normalizeFleetPartners(current?.value);
  const partnerTrucks = await prisma.truck.groupBy({ by: ['businessPartnerName'], where: { companyId: company.id, active: true, ownershipType: 'PARTNER' }, _count: { _all: true } });
  console.log(`Current setting: ${JSON.stringify(before)}`);
  console.log(`New setting:     ${JSON.stringify(FMJ_PARTNERS)}`);
  console.log(`Active partner trucks: ${JSON.stringify(partnerTrucks.map((g) => ({ partner: g.businessPartnerName, trucks: g._count._all })))}`);
  const unknown = partnerTrucks.filter((g) => !FMJ_PARTNERS.partners.some((p) => p.name.toLowerCase() === (g.businessPartnerName ?? '').toLowerCase()));
  if (unknown.length) console.log(`Note: partner names not in the list (shown without colour): ${unknown.map((g) => g.businessPartnerName).join(', ')}`);

  const others = await prisma.appSetting.count({ where: { key: FLEET_PARTNERS_KEY, companyId: { not: company.id } } });
  console.log(`Other companies with a ${FLEET_PARTNERS_KEY} setting: ${others} (left untouched).`);

  if (JSON.stringify(before) === JSON.stringify(FMJ_PARTNERS)) {
    console.log('\nAlready enabled with these partners — nothing to do.');
    return;
  }
  if (!apply) {
    console.log(`\nDRY-RUN — no data changed. To write: npx tsx scripts/enable-fmj-partners.ts --apply --confirm=${company.id}`);
    return;
  }
  if (confirm !== company.id) throw new Error(`--apply needs --confirm=${company.id} (the company id printed above).`);
  await prisma.appSetting.upsert({
    where: { companyId_key: { companyId: company.id, key: FLEET_PARTNERS_KEY } },
    create: { id: ulid(), companyId: company.id, key: FLEET_PARTNERS_KEY, value: FMJ_PARTNERS as object },
    update: { value: FMJ_PARTNERS as object },
  });
  console.log(`\nFleet partners enabled for ${company.slug} (${company.id}) only.`);
}

main()
  .catch((error) => { console.error(`\nStopped: ${error instanceof Error ? error.message : error}`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
