/**
 * Safe non-destructive migration & bootstrap script:
 * 1. Creates default tenant `veloce-transport` for existing single-company records.
 * 2. Backfills `companyId` on all existing operational rows where `companyId IS NULL`.
 * 3. Creates `CompanyMembership` rows for existing users.
 * 4. Bootstraps the Platform Super Administrator (`superadmin@veloce.local` / `VeloceAdmin2026!`)
 *    and seeds a demo pending company application (`VF-APP-2026-000001`) in development.
 */
import { PrismaClient, RoleKey } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { sha256Hex } from '../src/utils/jwt.ts';

try { process.loadEnvFile(); } catch { /* ignore */ }

const prisma = new PrismaClient();

async function main() {
  // 1. Ensure default company for existing single-company data
  const company = await prisma.company.upsert({
    where: { slug: 'veloce-transport' },
    update: {},
    create: {
      id: ulid(),
      legalName: 'Veloce Transport Inc.',
      tradingName: 'Veloce Transport',
      slug: 'veloce-transport',
      registrationNumber: 'NEQ-1174829012',
      businessType: 'Bulk & Dump Trucking',
      country: 'CA',
      provinceOrState: 'QC',
      city: 'Laval',
      address: '2450 boul. Industriel',
      postalCode: 'H7S 1P5',
      email: 'dispatch@veloce.local',
      phone: '+15145550100',
      status: 'ACTIVE',
      approvedAt: new Date(),
      activatedAt: new Date(),
    },
  });

  await prisma.companyEntitlement.upsert({
    where: { companyId: company.id },
    update: {},
    create: { id: ulid(), companyId: company.id, planName: 'Enterprise', maxTrucks: null, maxDrivers: null, maxUsers: null },
  });

  await prisma.companyOnboardingProgress.upsert({
    where: { companyId: company.id },
    update: {},
    create: { id: ulid(), companyId: company.id, currentStep: 7, completedSteps: [1, 2, 3, 4, 5, 6, 7], completedAt: new Date() },
  });

  // 2. Non-destructive backfill of companyId on all operational tables
  const backfillCounts = await Promise.all([
    prisma.client.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.driver.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.truck.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.job.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.jobAssignment.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.timeEvent.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.gpsLocation.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.document.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.jobTicket.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.fuelReceipt.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.expense.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.timesheet.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.maintenanceWorkOrder.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.auditLog.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.exportHistory.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
    prisma.notification.updateMany({ where: { companyId: null }, data: { companyId: company.id } }),
  ]);
  const totalBackfilled = backfillCounts.reduce((s, r) => s + r.count, 0);
  console.log(`Tenant "${company.slug}" (${company.id}) ready; backfilled ${totalBackfilled} existing rows.`);

  // 3. Ensure CompanyMembership for every existing non-platform user
  const users = await prisma.user.findMany({
    where: { isPlatformAdmin: false },
    include: { roles: { include: { role: true } } },
  });
  for (const u of users) {
    const primaryRole = u.roles[0]?.role.key ?? RoleKey.DISPATCHER_ADMIN;
    const mappedRole = primaryRole === RoleKey.DISPATCHER_ADMIN && u.email === 'admin@veloce.local'
      ? RoleKey.COMPANY_OWNER
      : primaryRole;
    await prisma.companyMembership.upsert({
      where: { companyId_userId: { companyId: company.id, userId: u.id } },
      update: {},
      create: {
        id: ulid(),
        companyId: company.id,
        userId: u.id,
        roleKey: mappedRole,
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    });
  }
  console.log(`Ensured CompanyMembership for ${users.length} existing company users.`);

  // 4. Bootstrap Platform Super Administrator
  const superPass = await argon2.hash(process.env.PLATFORM_ADMIN_PASSWORD ?? 'VeloceAdmin2026!', { type: argon2.argon2id });
  const superAdmin = await prisma.user.upsert({
    where: { email: 'superadmin@veloce.local' },
    update: { isPlatformAdmin: true, active: true },
    create: {
      id: ulid(),
      email: 'superadmin@veloce.local',
      emailVerifiedAt: new Date(),
      passwordHash: superPass,
      displayName: 'Platform Super Admin',
      isPlatformAdmin: true,
      active: true,
    },
  });
  console.log(`Platform Super Admin ready: ${superAdmin.email}`);

  // 5. Seed 1 realistic pending company application for Platform Admin review (dev only)
  const existingApp = await prisma.companyApplication.findUnique({ where: { applicationReference: 'VF-APP-2026-000001' } });
  if (!existingApp) {
    const appId = ulid();
    await prisma.companyApplication.create({
      data: {
        id: appId,
        applicationReference: 'VF-APP-2026-000001',
        legalName: 'Transport Nord-Sud Ltée',
        tradingName: 'Nord-Sud Vrac',
        registrationNumber: 'NEQ-1182930441',
        businessType: 'Excavation & Bulk Hauling',
        country: 'CA',
        provinceOrState: 'QC',
        city: 'Terrebonne',
        address: '890 rue de l’Industrie',
        postalCode: 'J6Y 1V2',
        companyEmail: 'info@nordsud-demo.ca',
        companyPhone: '+14505550190',
        fleetInformation: {
          trucks: 18,
          drivers: 22,
          officeStaff: 4,
          locations: 2,
          activities: ['Excavation', 'Asphalte', 'Transport en vrac'],
          regions: ['Grand Montréal', 'Laurentides', 'Lanaudière'],
          currentMethod: 'SMS + paper tickets + Excel',
        },
        proposedOwnerFirstName: 'Patrick',
        proposedOwnerLastName: 'Lavoie',
        proposedOwnerTitle: 'Directeur des opérations',
        proposedOwnerEmail: 'patrick@nordsud-demo.ca',
        proposedOwnerPhone: '+14505550191',
        preferredLanguage: 'fr_CA',
        emailVerified: true,
        statusTokenHash: sha256Hex('demo-status-token-001'),
        status: 'PENDING_REVIEW',
        statusHistory: {
          create: [
            { id: ulid(), fromStatus: null, toStatus: 'EMAIL_VERIFICATION_PENDING', note: 'Application submitted' },
            { id: ulid(), fromStatus: 'EMAIL_VERIFICATION_PENDING', toStatus: 'PENDING_REVIEW', note: 'Applicant email verified' },
          ],
        },
      },
    });
    console.log('Seeded sample pending application VF-APP-2026-000001 (Transport Nord-Sud Ltée).');
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
