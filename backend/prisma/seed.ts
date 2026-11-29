import { PrismaClient, RoleKey, TruckStatus } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLES } from '../src/domain/rbac/permissions.ts';
import { DEFAULT_TICKET_TEMPLATE } from '../src/domain/export/tabular.ts';

try { process.loadEnvFile(); } catch { /* .env optional if env vars already set */ }

const prisma = new PrismaClient();

async function seedCore() {
  // 1. Roles
  const roleIdByKey = new Map<RoleKey, string>();
  for (const key of ROLES) {
    const role = await prisma.role.upsert({
      where: { key: key as RoleKey },
      update: {},
      create: { id: ulid(), key: key as RoleKey },
    });
    roleIdByKey.set(role.key, role.id);
  }

  // 2. Permissions
  const permIdByKey = new Map<string, string>();
  for (const key of PERMISSIONS) {
    const perm = await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { id: ulid(), key },
    });
    permIdByKey.set(perm.key, perm.id);
  }

  // 3. Role-Permission grants (provisional defaults D-07)
  for (const key of ROLES) {
    const roleId = roleIdByKey.get(key as RoleKey)!;
    for (const permKey of DEFAULT_ROLE_PERMISSIONS[key]) {
      const permissionId = permIdByKey.get(permKey)!;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }

  // 4. Billing methods
  const billingMethods = [
    { code: 'HOURLY', labelFr: 'À l’heure', labelEn: 'Hourly', unit: 'h' },
    { code: 'PER_TONNE', labelFr: 'À la tonne', labelEn: 'Per tonne', unit: 't' },
    { code: 'PER_TRIP', labelFr: 'Au voyage', labelEn: 'Per trip', unit: 'trip' },
  ];
  for (const bm of billingMethods) {
    await prisma.billingMethod.upsert({
      where: { code: bm.code },
      update: { labelFr: bm.labelFr, labelEn: bm.labelEn, unit: bm.unit },
      create: { id: ulid(), ...bm },
    });
  }

  // 5. Expense categories
  const expenseCategories = [
    { code: 'FUEL', labelFr: 'Carburant', labelEn: 'Fuel' },
    { code: 'TOLL', labelFr: 'Péage', labelEn: 'Toll' },
    { code: 'PARKING', labelFr: 'Stationnement', labelEn: 'Parking' },
    { code: 'WEIGHT_SLIP', labelFr: 'Billet de balance', labelEn: 'Weight slip' },
    { code: 'OTHER', labelFr: 'Autre', labelEn: 'Other' },
  ];
  for (const ec of expenseCategories) {
    await prisma.expenseCategory.upsert({
      where: { code: ec.code },
      update: { labelFr: ec.labelFr, labelEn: ec.labelEn },
      create: { id: ulid(), ...ec },
    });
  }

  // 6. Maintenance categories
  const maintenanceCategories = [
    { code: 'PREVENTIVE', labelFr: 'Entretien préventif', labelEn: 'Preventive maintenance' },
    { code: 'REPAIR', labelFr: 'Réparation mécanique', labelEn: 'Mechanical repair' },
    { code: 'INSPECTION', labelFr: 'Inspection SAAQ / ronde', labelEn: 'SAAQ / safety inspection' },
    { code: 'TIRES', labelFr: 'Pneus', labelEn: 'Tires' },
    { code: 'BRAKES', labelFr: 'Freins', labelEn: 'Brakes' },
    { code: 'OTHER', labelFr: 'Autre', labelEn: 'Other' },
  ];
  for (const mc of maintenanceCategories) {
    await prisma.maintenanceCategory.upsert({
      where: { code: mc.code },
      update: { labelFr: mc.labelFr, labelEn: mc.labelEn },
      create: { id: ulid(), ...mc },
    });
  }

  // 7. Equipment types (D-02)
  const equipmentTypes = [
    { code: '10R', labelFr: '10 roues', labelEn: '10-wheeler', aliases: ['10 roues', '10r'] },
    { code: '12R', labelFr: '12 roues', labelEn: '12-wheeler', aliases: ['12 roues', '12r'] },
    { code: 'SEMI_2SS', labelFr: 'Semi 2 essieux', labelEn: 'Semi 2-axle', aliases: ['2 essieux', '2ss'] },
    { code: 'SEMI_3SS', labelFr: 'Semi 3 essieux', labelEn: 'Semi 3-axle', aliases: ['3 essieux', '3ss', '3ess'] },
    { code: 'SEMI_4SS', labelFr: 'Semi 4 essieux', labelEn: 'Semi 4-axle', aliases: ['4 essieux', '4ss'] },
    { code: '3ESS_HYB', labelFr: '3 essieux hybride', labelEn: '3-axle hybrid', aliases: ['3ess hybride', 'hybride'] },
    { code: 'FLOW_BOY', labelFr: 'Flow Boy', labelEn: 'Flow Boy', aliases: ['flowboy', 'flow boy'] },
  ];
  for (const eq of equipmentTypes) {
    await prisma.equipmentType.upsert({
      where: { code: eq.code },
      update: { labelFr: eq.labelFr, labelEn: eq.labelEn, aliases: eq.aliases },
      create: { id: ulid(), ...eq },
    });
  }

  // 8. Work types
  const workTypes = [
    { code: 'TRANSPORT', labelFr: 'Transport en vrac', labelEn: 'Bulk transport', aliases: ['transport', 'vrac'] },
    { code: 'EXCAVATION', labelFr: 'Excavation', labelEn: 'Excavation', aliases: ['excavation'] },
    { code: 'PAVING', labelFr: 'Pavage / Asphalte', labelEn: 'Paving / Asphalt', aliases: ['pavage', 'asphalte'] },
    { code: 'SNOW', labelFr: 'Déneigement', labelEn: 'Snow removal', aliases: ['neige', 'deneigement'] },
  ];
  for (const wt of workTypes) {
    await prisma.workType.upsert({
      where: { code: wt.code },
      update: { labelFr: wt.labelFr, labelEn: wt.labelEn, aliases: wt.aliases },
      create: { id: ulid(), ...wt },
    });
  }

  // 9. Clients (D-03)
  const clients = [
    { name: 'Roxboro', aliases: ['roxboro', 'roxboro excavation'] },
    { name: 'Demix', aliases: ['demix', 'demix construction', 'demix agregats'] },
    { name: 'Dash', aliases: ['dash'] },
    { name: 'Darche', aliases: ['darche', 'construction darche'] },
    { name: 'Loiselle', aliases: ['loiselle', 'loiselle inc'] },
  ];
  for (const c of clients) {
    await prisma.client.upsert({
      where: { name: c.name },
      update: { aliases: c.aliases },
      create: { id: ulid(), ...c },
    });
  }

  // 10. Provisional system settings (D-01..D-20)
  const settings: Array<{ key: string; value: unknown }> = [
    { key: 'export.defaultTicketColumns', value: DEFAULT_TICKET_TEMPLATE },
    { key: 'paidTime.travelIsPaid', value: false },
    { key: 'breaks.autoDeductLunch', value: false },
    { key: 'gps.updateIntervalSeconds', value: 60 },
    { key: 'retention.gpsDays', value: null },
    { key: 'retention.documentDays', value: null },
    { key: 'timesheet.weekStartDay', value: 0 }, // Sunday (D-15)
    { key: 'locale.default', value: 'fr-CA' },
    { key: 'timezone.default', value: 'America/Toronto' },
    { key: 'tickets.duplicateScope', value: 'ISSUER' },
  ];
  for (const s of settings) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: {},
      create: { key: s.key, value: s.value as never, provisional: true },
    });
  }

  return roleIdByKey;
}

async function seedDemo(roleIdByKey: Map<RoleKey, string>) {
  const passwordHash = await argon2.hash('Veloce2026!', { type: argon2.argon2id });

  const demoUsers: Array<{ email: string; displayName: string; role: RoleKey }> = [
    { email: 'admin@veloce.local', displayName: 'Marc-André Dispatch (Demo)', role: 'DISPATCHER_ADMIN' },
    { email: 'office@veloce.local', displayName: 'Sophie Bureau (Demo)', role: 'OFFICE_STAFF' },
    { email: 'driver@veloce.local', displayName: 'Luc Chauffeur (Demo)', role: 'DRIVER' },
    { email: 'garage@veloce.local', displayName: 'Éric Garage (Demo)', role: 'GARAGE_SUPERVISOR' },
    { email: 'management@veloce.local', displayName: 'Claire Direction (Demo)', role: 'MANAGEMENT' },
  ];

  let driverUserId: string | null = null;

  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { displayName: u.displayName, active: true },
      create: {
        id: ulid(),
        email: u.email,
        emailVerifiedAt: new Date(),
        passwordHash,
        displayName: u.displayName,
        active: true,
      },
    });
    if (u.role === 'DRIVER') driverUserId = user.id;

    const roleId = roleIdByKey.get(u.role)!;
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId } },
      update: {},
      create: { userId: user.id, roleId },
    });

    await prisma.userPreference.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id, locale: 'fr_CA', timeZone: 'America/Toronto', theme: 'system' },
    });
  }

  // Demo driver profiles
  let primaryDriverId: string | null = null;
  if (driverUserId) {
    const d1 = await prisma.driver.upsert({
      where: { userId: driverUserId },
      update: {},
      create: {
        id: ulid(),
        userId: driverUserId,
        employeeNo: 'DRV-001',
        fullName: 'Luc Chauffeur (Demo)',
        phoneE164: '+15145550101',
        licenceClass: '1',
      },
    });
    primaryDriverId = d1.id;
  }

  const d2 = await prisma.driver.upsert({
    where: { employeeNo: 'DRV-002' },
    update: {},
    create: {
      id: ulid(),
      employeeNo: 'DRV-002',
      fullName: 'Marc Tremblay (Demo)',
      phoneE164: '+15145550102',
      licenceClass: '1',
    },
  });

  await prisma.driver.upsert({
    where: { employeeNo: 'DRV-003' },
    update: {},
    create: {
      id: ulid(),
      employeeNo: 'DRV-003',
      fullName: 'Julie Gagnon (Demo)',
      phoneE164: '+15145550103',
      licenceClass: '3',
    },
  });

  // Demo trucks (covering AVAILABLE, ASSIGNED, IN_GARAGE, OUT_OF_SERVICE)
  const eq3ss = await prisma.equipmentType.findUnique({ where: { code: 'SEMI_3SS' } });
  const eq12r = await prisma.equipmentType.findUnique({ where: { code: '12R' } });
  const eqFlow = await prisma.equipmentType.findUnique({ where: { code: 'FLOW_BOY' } });
  const eqHyb = await prisma.equipmentType.findUnique({ where: { code: '3ESS_HYB' } });

  let t101Id = '';
  let t102Id = '';
  let t103Id = '';

  if (eq3ss && eq12r && eqFlow && eqHyb) {
    const t1 = await prisma.truck.upsert({
      where: { unitNumber: 'T-101' },
      update: { status: TruckStatus.ASSIGNED },
      create: {
        id: ulid(),
        unitNumber: 'T-101',
        plate: 'LE49228',
        equipmentTypeId: eq3ss.id,
        make: 'Kenworth',
        model: 'T880 (Demo)',
        year: 2024,
        odometerKm: 84210,
        status: TruckStatus.ASSIGNED,
      },
    });
    t101Id = t1.id;

    const t2 = await prisma.truck.upsert({
      where: { unitNumber: 'T-102' },
      update: { status: TruckStatus.AVAILABLE },
      create: {
        id: ulid(),
        unitNumber: 'T-102',
        plate: 'LE49229',
        equipmentTypeId: eq12r.id,
        make: 'Western Star',
        model: '49X (Demo)',
        year: 2023,
        odometerKm: 112450,
        status: TruckStatus.AVAILABLE,
      },
    });
    t102Id = t2.id;

    const t3 = await prisma.truck.upsert({
      where: { unitNumber: 'T-103' },
      update: { status: TruckStatus.IN_GARAGE },
      create: {
        id: ulid(),
        unitNumber: 'T-103',
        plate: 'LE49230',
        equipmentTypeId: eqHyb.id,
        make: 'Peterbilt',
        model: '567 (Demo)',
        year: 2022,
        odometerKm: 158900,
        status: TruckStatus.IN_GARAGE,
      },
    });
    t103Id = t3.id;

    await prisma.truck.upsert({
      where: { unitNumber: 'T-104' },
      update: { status: TruckStatus.OUT_OF_SERVICE },
      create: {
        id: ulid(),
        unitNumber: 'T-104',
        plate: 'LE49231',
        equipmentTypeId: eqFlow.id,
        make: 'Mack',
        model: 'Granite (Demo)',
        year: 2021,
        odometerKm: 204300,
        status: TruckStatus.OUT_OF_SERVICE,
      },
    });
  }

  // Demo operational records (only if no jobs exist yet, so re-running seed stays idempotent)
  const existingJobs = await prisma.job.count();
  const adminUser = await prisma.user.findUnique({ where: { email: 'admin@veloce.local' } });
  const darche = await prisma.client.findUnique({ where: { name: 'Darche' } });
  const roxboro = await prisma.client.findUnique({ where: { name: 'Roxboro' } });
  const demix = await prisma.client.findUnique({ where: { name: 'Demix' } });

  if (existingJobs === 0 && adminUser && primaryDriverId && t101Id && t102Id && t103Id) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const tomorrowDate = new Date(todayDate.getTime() + 86400_000);
    const yesterdayDate = new Date(todayDate.getTime() - 86400_000);

    // 1. Active Job assigned to Luc Chauffeur (Demo) — ready for Driver PWA!
    const job1 = await prisma.job.create({
      data: {
        id: ulid(),
        jobNumber: 'VF-2026-00001',
        clientId: darche?.id ?? null,
        clientNameSnapshot: 'Darche (Demo)',
        clientReference: '26-076',
        projectName: 'ADM-STAT Charlie Dorval',
        serviceDate: todayDate,
        requestedStartAt: new Date(todayDate.getTime() + 11 * 3600_000),
        materialText: 'MG-20B',
        equipmentTypeId: eq3ss?.id ?? null,
        equipmentLabelSnapshot: 'Semi 3 essieux',
        trucksRequested: 2,
        foremanName: 'Alexis Gravel',
        foremanContact: '514-555-0148',
        safetyInstructions: 'Casque, bottes cap acier, dossard classe 2 obligatoires. Pas de chandail à capuchon.',
        status: 'ASSIGNED',
        createdById: adminUser.id,
        stops: {
          create: [
            { id: ulid(), sequence: 1, kind: 'PICKUP', addressText: 'Carrière DJL Laval, 3200 boul. Saint-Martin E, Laval, QC' },
            { id: ulid(), sequence: 2, kind: 'SITE', addressText: '400 boul. de la Côte-Vertu, Dorval, QC' },
            { id: ulid(), sequence: 3, kind: 'DUMP', addressText: 'DJL Carignan, 1450 ch. Chambly, Carignan, QC' },
          ],
        },
      },
    });

    await prisma.jobAssignment.create({
      data: {
        id: ulid(),
        jobId: job1.id,
        sequence: 1,
        driverId: primaryDriverId,
        truckId: t101Id,
        plannedStartAt: new Date(todayDate.getTime() + 11 * 3600_000),
        plannedEndAt: new Date(todayDate.getTime() + 19 * 3600_000),
        status: 'ASSIGNED',
      },
    });

    // 2. Upcoming job for tomorrow (Luc Chauffeur)
    const job2 = await prisma.job.create({
      data: {
        id: ulid(),
        jobNumber: 'VF-2026-00002',
        clientId: roxboro?.id ?? null,
        clientNameSnapshot: 'Roxboro (Demo)',
        clientReference: '26-106',
        projectName: 'Chantier Valleyfield',
        serviceDate: tomorrowDate,
        requestedStartAt: new Date(tomorrowDate.getTime() + 11.5 * 3600_000),
        materialText: 'Dolomite 100-200 mm',
        equipmentTypeId: eqFlow?.id ?? null,
        equipmentLabelSnapshot: 'Flow Boy',
        trucksRequested: 1,
        foremanName: 'Bruno Blais',
        foremanContact: '450-555-0182',
        safetyInstructions: 'Pas de chandail à capuchon.',
        status: 'ASSIGNED',
        createdById: adminUser.id,
        stops: {
          create: [
            { id: ulid(), sequence: 1, kind: 'PICKUP', addressText: 'Carrière Meloche, Salaberry-de-Valleyfield, QC' },
            { id: ulid(), sequence: 2, kind: 'SITE', addressText: 'Parc industriel Perron, Valleyfield, QC' },
          ],
        },
      },
    });

    await prisma.jobAssignment.create({
      data: {
        id: ulid(),
        jobId: job2.id,
        sequence: 1,
        driverId: primaryDriverId,
        truckId: t101Id,
        plannedStartAt: new Date(tomorrowDate.getTime() + 11.5 * 3600_000),
        plannedEndAt: new Date(tomorrowDate.getTime() + 19.5 * 3600_000),
        status: 'ASSIGNED',
      },
    });

    // 3. Completed job from yesterday with real time events + job ticket
    const job3 = await prisma.job.create({
      data: {
        id: ulid(),
        jobNumber: 'VF-2026-00003',
        clientId: demix?.id ?? null,
        clientNameSnapshot: 'Demix (Demo)',
        clientReference: '26-086',
        projectName: 'Bombardier Dorval',
        serviceDate: yesterdayDate,
        materialText: 'Pierre concassée 0-3/4',
        equipmentTypeId: eq12r?.id ?? null,
        equipmentLabelSnapshot: '12 roues',
        trucksRequested: 1,
        status: 'COMPLETED',
        createdById: adminUser.id,
      },
    });

    const completedAssign = await prisma.jobAssignment.create({
      data: {
        id: ulid(),
        jobId: job3.id,
        sequence: 1,
        driverId: primaryDriverId,
        truckId: t102Id,
        plannedStartAt: new Date(yesterdayDate.getTime() + 11 * 3600_000),
        plannedEndAt: new Date(yesterdayDate.getTime() + 20 * 3600_000),
        status: 'COMPLETED',
        netWorkSec: 8.5 * 3600,
        breakSec: 1800,
        actualTrips: 7,
        actualTonnes: 142.5,
      },
    });

    const startT = yesterdayDate.getTime() + 11 * 3600_000;
    await prisma.timeEvent.createMany({
      data: [
        { id: ulid(), idempotencyKey: ulid(), assignmentId: completedAssign.id, driverId: primaryDriverId, type: 'START_JOB', deviceAt: new Date(startT), permissionState: 'GRANTED', syncStatus: 'ONLINE' },
        { id: ulid(), idempotencyKey: ulid(), assignmentId: completedAssign.id, driverId: primaryDriverId, type: 'BREAK_START', deviceAt: new Date(startT + 4 * 3600_000), permissionState: 'GRANTED', syncStatus: 'ONLINE' },
        { id: ulid(), idempotencyKey: ulid(), assignmentId: completedAssign.id, driverId: primaryDriverId, type: 'BREAK_END', deviceAt: new Date(startT + 4.5 * 3600_000), permissionState: 'GRANTED', syncStatus: 'ONLINE' },
        { id: ulid(), idempotencyKey: ulid(), assignmentId: completedAssign.id, driverId: primaryDriverId, type: 'FINISH_JOB', deviceAt: new Date(startT + 9 * 3600_000), permissionState: 'GRANTED', syncStatus: 'ONLINE' },
      ],
    });

    // Demo Job Tickets (1 pending review, 1 verified)
    await prisma.jobTicket.createMany({
      data: [
        {
          id: ulid(),
          stableId: 'TKT-000001',
          assignmentId: completedAssign.id,
          issuerKey: 'FMJ',
          ticketNumber: '58751',
          ticketNumberNorm: '58751',
          documentIds: [],
          ticketDate: yesterdayDate,
          startLocal: '06:00',
          endLocal: '15:00',
          ticketHours: 8.5,
          breakHours: 0.5,
          totalTrips: 7,
          tonnes: 142.5,
          plate: 'LE49229',
          driverNameOnTicket: 'Luc Chauffeur (Demo)',
          signaturePresent: true,
          status: 'VERIFIED',
          verifiedById: adminUser.id,
          verifiedAt: new Date(),
        },
        {
          id: ulid(),
          stableId: 'TKT-000002',
          assignmentId: completedAssign.id,
          issuerKey: 'FMJ',
          ticketNumber: '58752',
          ticketNumberNorm: '58752',
          documentIds: [],
          ticketDate: todayDate,
          startLocal: '07:00',
          endLocal: '16:30',
          ticketHours: 9.5,
          totalTrips: 6,
          tonnes: 118.0,
          plate: 'LE49228',
          driverNameOnTicket: 'Luc Chauffeur (Demo)',
          signaturePresent: true,
          status: 'REVIEW_REQUIRED',
        },
      ],
    });

    // 4. Draft unassigned job (shows in Unassigned Queue on Dispatch Board)
    await prisma.job.create({
      data: {
        id: ulid(),
        jobNumber: 'VF-2026-00004',
        clientId: darche?.id ?? null,
        clientNameSnapshot: 'Darche (Demo)',
        clientReference: '26-099',
        projectName: 'Pont-Tunnel L.-H.-La Fontaine',
        serviceDate: todayDate,
        materialText: 'Asphalte ESG-10',
        equipmentTypeId: eq12r?.id ?? null,
        equipmentLabelSnapshot: '12 roues',
        trucksRequested: 2,
        status: 'DRAFT',
        createdById: adminUser.id,
      },
    });

    // Demo Fuel Receipts (CAD + USD)
    await prisma.fuelReceipt.createMany({
      data: [
        {
          id: ulid(),
          truckId: t101Id,
          driverId: primaryDriverId,
          supplier: 'Petro-Pass Laval (Demo)',
          receiptNumber: 'PP-90412',
          transactionDate: yesterdayDate,
          fuelType: 'DIESEL',
          litres: 285.4,
          unitPrice: 1.789,
          total: 510.58,
          currency: 'CAD',
          odometerKm: 84210,
          status: 'VERIFIED',
          verifiedById: adminUser.id,
          verifiedAt: new Date(),
        },
        {
          id: ulid(),
          truckId: t102Id,
          driverId: d2.id,
          supplier: 'Pilot Flying J Plattsburgh (Demo)',
          receiptNumber: 'PFJ-4410',
          transactionDate: todayDate,
          fuelType: 'DIESEL',
          litres: 310.0,
          unitPrice: 1.095,
          total: 339.45,
          currency: 'USD',
          odometerKm: 112450,
          status: 'DRAFT',
        },
      ],
    });

    // Demo Maintenance Work Orders (1 Completed awaiting explicit supervisor release on T-103!)
    await prisma.maintenanceWorkOrder.createMany({
      data: [
        {
          id: ulid(),
          number: 'WO-2026-0001',
          truckId: t103Id,
          enteredAt: yesterdayDate,
          odometerKm: 158900,
          reportedIssue: 'Remplacement garnitures de freins essieu #2 + inspection SAAQ (Demo)',
          workPerformed: 'Garnitures et tambours remplacés, test de freinage réussi — en attente de libération superviseur.',
          status: 'COMPLETED',
          completedAt: new Date(),
          totalCost: 1485.0,
          createdById: adminUser.id,
        },
        {
          id: ulid(),
          number: 'WO-2026-0002',
          truckId: t102Id,
          enteredAt: todayDate,
          odometerKm: 112450,
          reportedIssue: 'Changement huile moteur 15W-40 et filtres préventifs (Demo)',
          status: 'IN_PROGRESS',
          totalCost: 420.0,
          createdById: adminUser.id,
        },
      ],
    });

    // Initial audit events so Recent Activity shows real history
    await prisma.auditLog.createMany({
      data: [
        { actorId: adminUser.id, action: 'JOB_CREATED', entityType: 'Job', entityId: job1.id, correlationId: ulid(), reason: 'Demo dispatch seeded' },
        { actorId: adminUser.id, action: 'TICKET_VERIFIED', entityType: 'JobTicket', entityId: 'TKT-000001', correlationId: ulid(), reason: 'Verified against app hours' },
        { actorId: adminUser.id, action: 'WORK_ORDER_COMPLETED', entityType: 'MaintenanceWorkOrder', entityId: 'WO-2026-0001', correlationId: ulid(), reason: 'Awaiting supervisor truck release' },
      ],
    });
  }
}

async function main() {
  const roleIdByKey = await seedCore();
  console.log('Seeded core roles, permissions, master data, and provisional system settings.');

  if (process.env.NODE_ENV === 'development' && process.env.SEED_DEMO === 'true') {
    await seedDemo(roleIdByKey);
    console.log('Seeded development demo users, driver, and trucks (password: Veloce2026!).');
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
