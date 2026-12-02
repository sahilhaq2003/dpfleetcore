/**
 * Comprehensive development demo seed for Veloce Fleet.
 * Strictly dev-only: refuses to run when NODE_ENV === 'production'.
 * Usage: npx tsx scripts/seed-full-demo.ts
 */
import { AssignmentStatus, Locale, PrismaClient, RoleKey, TruckStatus } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import '../src/config/env.ts';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data in production.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const company = await prisma.company.findUnique({ where: { slug: 'veloce-transport' } });
  if (!company) {
    throw new Error('Default company "veloce-transport" not found. Run prisma seed first.');
  }
  const companyId = company.id;
  const adminUser = await prisma.user.findUnique({ where: { email: 'admin@veloce.local' } });
  if (!adminUser) throw new Error('admin@veloce.local not found.');
  const adminUserId = adminUser.id;

  const demoPassHash = await argon2.hash('Veloce2026!', { type: argon2.argon2id });

  // 1. Ensure extra demo users (client portal + 2nd driver)
  async function ensureUser(email: string, displayName: string, roleKey: RoleKey) {
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: { id: ulid(), email, displayName, passwordHash: demoPassHash, active: true, emailVerifiedAt: new Date() },
      });
      await prisma.userPreference.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id, locale: Locale.en_CA, timeZone: 'America/Toronto', theme: 'system' },
      });
    }
    await prisma.companyMembership.upsert({
      where: { companyId_userId: { companyId, userId: user.id } },
      update: { status: 'ACTIVE', roleKey },
      create: { id: ulid(), companyId, userId: user.id, roleKey, status: 'ACTIVE', joinedAt: new Date() },
    });
    return user;
  }

  const clientPortalUser = await ensureUser('client@veloce.local', 'Claire Darche (Client)', RoleKey.CLIENT);
  const driver2User = await ensureUser('driver2@veloce.local', 'Marc-Olivier Tremblay', RoleKey.DRIVER);
  const driver1User = await ensureUser('driver@veloce.local', 'Jean-Luc Gagnon', RoleKey.DRIVER);

  // 2. Equipment types & Clients
  const eqTypes = await prisma.equipmentType.findMany({ orderBy: { code: 'asc' } });
  if (eqTypes.length === 0) throw new Error('No equipment types found.');
  const eqByIdx = (i: number) => eqTypes[i % eqTypes.length]!;

  const clientNames = [
    { name: 'Darche', notes: 'Net 30 · PO required on all excavation jobs', userId: clientPortalUser.id },
    { name: 'Demix', notes: 'Hourly & per-tonne rates · Laval quarry', userId: null },
    { name: 'Roxboro', notes: 'Asphalt & planing contracts · Greater Montreal', userId: null },
    { name: 'Loiselle', notes: 'Heavy aggregate & highway projects', userId: null },
    { name: 'Construction Pomerleau', notes: 'Commercial sites · Dorval & Downtown', userId: null },
  ];
  const clients: Array<{ id: string; name: string }> = [];
  for (const c of clientNames) {
    const existing = await prisma.client.findFirst({ where: { companyId, name: c.name } });
    if (existing) {
      if (c.userId && !existing.userId) {
        await prisma.client.update({ where: { id: existing.id }, data: { userId: c.userId } });
      }
      clients.push({ id: existing.id, name: existing.name });
    } else {
      const created = await prisma.client.create({
        data: { id: ulid(), companyId, name: c.name, billingNotes: c.notes, aliases: [], userId: c.userId },
      });
      clients.push({ id: created.id, name: created.name });
    }
  }

  // 3. Trucks (Fleet)
  const truckSpecs = [
    { unitNumber: 'T-101', plate: 'LE49228', make: 'Kenworth', model: 'T880', year: 2023, odometerKm: 142500, status: TruckStatus.ASSIGNED, eqIdx: 0 },
    { unitNumber: 'T-102', plate: 'LE49229', make: 'Peterbilt', model: '567', year: 2022, odometerKm: 198300, status: TruckStatus.ASSIGNED, eqIdx: 1 },
    { unitNumber: 'T-103', plate: 'LE49230', make: 'Western Star', model: '49X', year: 2024, odometerKm: 64200, status: TruckStatus.AVAILABLE, eqIdx: 2 },
    { unitNumber: 'T-104', plate: 'LE49231', make: 'Mack', model: 'Granite', year: 2021, odometerKm: 235100, status: TruckStatus.IN_GARAGE, eqIdx: 0 },
    { unitNumber: 'T-105', plate: 'LE49232', make: 'Freightliner', model: '114SD', year: 2023, odometerKm: 110400, status: TruckStatus.AVAILABLE, eqIdx: 1 },
    { unitNumber: 'T-106', plate: 'LE49233', make: 'Volvo', model: 'VHD', year: 2020, odometerKm: 289000, status: TruckStatus.OUT_OF_SERVICE, eqIdx: 2 },
  ];
  const trucks: Array<{ id: string; unitNumber: string }> = [];
  for (const ts of truckSpecs) {
    const existing = await prisma.truck.findFirst({ where: { companyId, unitNumber: ts.unitNumber } });
    if (existing) {
      trucks.push({ id: existing.id, unitNumber: existing.unitNumber });
    } else {
      const created = await prisma.truck.create({
        data: {
          id: ulid(),
          companyId,
          unitNumber: ts.unitNumber,
          plate: ts.plate,
          equipmentTypeId: eqByIdx(ts.eqIdx).id,
          make: ts.make,
          model: ts.model,
          year: ts.year,
          odometerKm: ts.odometerKm,
          status: ts.status,
        },
      });
      trucks.push({ id: created.id, unitNumber: created.unitNumber });
    }
  }

  // 4. Drivers
  const driverSpecs = [
    { fullName: 'Jean-Luc Gagnon', employeeNo: 'DRV-001', phoneE164: '+15145550101', licenceClass: '1', userId: driver1User.id, status: 'assigned' },
    { fullName: 'Marc-Olivier Tremblay', employeeNo: 'DRV-002', phoneE164: '+15145550102', licenceClass: '1', userId: driver2User.id, status: 'assigned' },
    { fullName: 'Sophie Bouchard', employeeNo: 'DRV-003', phoneE164: '+15145550103', licenceClass: '1', userId: null, status: 'available' },
    { fullName: 'Éric Lavoie', employeeNo: 'DRV-004', phoneE164: '+15145550104', licenceClass: '3', userId: null, status: 'available' },
  ];
  const drivers: Array<{ id: string; fullName: string }> = [];
  for (const ds of driverSpecs) {
    let existing = await prisma.driver.findFirst({
      where: {
        companyId,
        OR: [
          ...(ds.userId ? [{ userId: ds.userId }] : []),
          { employeeNo: ds.employeeNo },
        ],
      },
    });
    if (existing && ds.userId && !existing.userId) {
      existing = await prisma.driver.update({ where: { id: existing.id }, data: { userId: ds.userId } });
    }
    if (!existing) {
      existing = await prisma.driver.create({
        data: {
          id: ulid(),
          companyId,
          userId: ds.userId,
          fullName: ds.fullName,
          employeeNo: ds.employeeNo,
          phoneE164: ds.phoneE164,
          licenceClass: ds.licenceClass,
          status: ds.status,
          homeTimeZone: 'America/Toronto',
        },
      });
    }
    drivers.push({ id: existing.id, fullName: existing.fullName });
  }

  // 5. Jobs across the 11-state lifecycle (with real Greater Montreal Google Maps coordinates)
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);

  const jobSpecs = [
    {
      jobNumber: 'VF-DEMO-001',
      title: 'Bombardier Dorval — Excavation MG-20',
      client: clients[0]!,
      jobType: 'Excavation',
      date: today,
      startTime: '06:30',
      endTime: '15:00',
      priority: 'high',
      status: AssignmentStatus.WORKING,
      location: '400 Boul. Côte-Vertu, Dorval, QC',
      googleMapsUrl: 'https://maps.google.com/@45.4765,-73.7497,15z',
      truckType: 'Semi 3SS',
      truckQuantity: 2,
      billingMethod: 'by_hour',
      driverId: drivers[0]!.id,
      vehicleId: trucks[0]!.id,
      travelHours: '0.65',
      workHours: '5.50',
      instructions: 'Entrée porte Nord. Casque, dossard et bottes requis.',
    },
    {
      jobNumber: 'VF-DEMO-002',
      title: 'Autoroute 15 Laval — Asphalte / Planage',
      client: clients[2]!,
      jobType: 'Asphalte/Planage',
      date: today,
      startTime: '07:00',
      endTime: '16:30',
      priority: 'urgent',
      status: AssignmentStatus.EN_ROUTE,
      location: '3200 Boul. Saint-Martin O, Laval, QC',
      googleMapsUrl: 'https://maps.google.com/@45.5601,-73.7482,15z',
      truckType: '12 roues',
      truckQuantity: 1,
      billingMethod: 'by_ton',
      driverId: drivers[1]!.id,
      vehicleId: trucks[1]!.id,
      travelHours: '0.45',
      workHours: null,
      instructions: 'Contacter le contremaître à l’arrivée au poste de pesée.',
    },
    {
      jobNumber: 'VF-DEMO-003',
      title: 'Chantier REM Brossard — Gros calibre',
      client: clients[1]!,
      jobType: 'Gros calibre',
      date: today,
      startTime: '15:30',
      endTime: '20:00',
      priority: 'medium',
      status: AssignmentStatus.ASSIGNED,
      location: '9000 Boul. Leduc, Brossard, QC',
      googleMapsUrl: 'https://maps.google.com/@45.4487,-73.4418,15z',
      truckType: 'Semi 3SS',
      truckQuantity: 1,
      billingMethod: 'voyage',
      driverId: drivers[0]!.id,
      vehicleId: trucks[2]!.id,
      travelHours: null,
      workHours: null,
      instructions: 'Chargement carrière Demix, livraison secteur C.',
    },
    {
      jobNumber: 'VF-DEMO-004',
      title: 'Port de Montréal — Transport vrac',
      client: clients[3]!,
      jobType: 'Double',
      date: tomorrow,
      startTime: '07:00',
      endTime: '15:30',
      priority: 'medium',
      status: AssignmentStatus.SCHEDULED,
      location: '2100 Ave Pierre-Dupuy, Montréal, QC',
      googleMapsUrl: 'https://maps.google.com/@45.5017,-73.5415,15z',
      truckType: 'Semi 4SS',
      truckQuantity: 2,
      billingMethod: 'by_ton',
      driverId: drivers[2]!.id,
      vehicleId: trucks[4]!.id,
      travelHours: null,
      workHours: null,
      instructions: 'Carte d’accès portuaire requise.',
    },
    {
      jobNumber: 'VF-DEMO-005',
      title: 'Parc Industriel Longueuil — Béton liquide',
      client: clients[4]!,
      jobType: 'Béton liquide',
      date: yesterday,
      startTime: '06:00',
      endTime: '14:30',
      priority: 'high',
      status: AssignmentStatus.COMPLETED,
      location: '1500 Rue de Coulomb, Boucherville, QC',
      googleMapsUrl: 'https://maps.google.com/@45.5877,-73.4316,15z',
      truckType: '10 roues',
      truckQuantity: 1,
      billingMethod: 'by_hour',
      driverId: drivers[0]!.id,
      vehicleId: trucks[0]!.id,
      travelHours: '0.50',
      workHours: '8.00',
      instructions: 'Billet signé par le surintendant.',
    },
    {
      jobNumber: 'VF-DEMO-006',
      title: 'Déneigement Centre-Ville — Quart nuit',
      client: clients[0]!,
      jobType: 'Neige',
      date: yesterday,
      startTime: '20:00',
      endTime: '23:30',
      priority: 'low',
      status: AssignmentStatus.APPROVED,
      location: '1000 Rue de la Gauchetière O, Montréal, QC',
      googleMapsUrl: 'https://maps.google.com/@45.4985,-73.5664,15z',
      truckType: 'Semi 3SS',
      truckQuantity: 1,
      billingMethod: 'by_hour',
      driverId: drivers[1]!.id,
      vehicleId: trucks[1]!.id,
      travelHours: '0.40',
      workHours: '3.50',
      instructions: 'Dépôt neige site Saint-Michel.',
    },
  ];

  const createdJobs: Array<{ id: string; jobNumber: string }> = [];
  for (const js of jobSpecs) {
    let job = await prisma.job.findFirst({ where: { companyId, jobNumber: js.jobNumber } });
    if (!job) {
      job = await prisma.job.create({
        data: {
          id: ulid(),
          companyId,
          jobNumber: js.jobNumber,
          title: js.title,
          projectName: js.title,
          clientId: js.client.id,
          clientNameSnapshot: js.client.name,
          jobType: js.jobType,
          serviceDate: new Date(`${js.date}T00:00:00.000Z`),
          startTime: js.startTime,
          endTime: js.endTime,
          priority: js.priority,
          status: js.status,
          location: js.location,
          googleMapsUrl: js.googleMapsUrl,
          truckType: js.truckType,
          truckQuantity: js.truckQuantity,
          trucksRequested: js.truckQuantity,
          billingMethod: js.billingMethod,
          assignedDriverId: js.driverId,
          assignedVehicleId: js.vehicleId,
          travelHours: js.travelHours,
          workHours: js.workHours,
          instructions: js.instructions,
          createdById: adminUser.id,
        },
      });
      await prisma.jobStatusLog.create({
        data: {
          id: ulid(),
          jobId: job.id,
          userId: adminUser.id,
          oldStatus: 'requested',
          newStatus: js.status.toLowerCase(),
          notes: 'Demo seed status initialized',
        },
      });
    }
    createdJobs.push({ id: job.id, jobNumber: job.jobNumber });
  }

  // 6. Client Requests
  const existingReqs = await prisma.clientRequest.count({ where: { companyId } });
  if (existingReqs === 0) {
    await prisma.clientRequest.createMany({
      data: [
        {
          id: ulid(),
          companyId,
          clientId: clients[0]!.id,
          companyName: 'Darche',
          contactName: 'Claire Darche',
          phone: '+15145550201',
          email: 'client@veloce.local',
          serviceType: 'Excavation',
          requestedDate: new Date(`${tomorrow}T00:00:00.000Z`),
          requestedTime: '06:30',
          location: '5500 Boul. Henri-Bourassa, Saint-Laurent, QC',
          googleMapsUrl: 'https://maps.google.com/@45.5123,-73.7124,15z',
          details: 'Besoin de 2 semi 3 essieux pour chargement pierre concassée.',
          status: 'new',
        },
        {
          id: ulid(),
          companyId,
          clientId: clients[2]!.id,
          companyName: 'Roxboro',
          contactName: 'Martin Pelletier',
          phone: '+15145550202',
          email: 'mpelletier@roxboro.test',
          serviceType: 'Asphalte/Planage',
          requestedDate: new Date(`${tomorrow}T00:00:00.000Z`),
          requestedTime: '07:00',
          location: 'Autoroute 40 Sortie 60, Kirkland, QC',
          details: 'Planage voie de droite, 1 camion 12 roues.',
          status: 'reviewed',
          availabilityNote: 'T-103 disponible dès 06h30',
          dispatcherResponse: 'Confirmé en cours de planification.',
        },
      ],
    });
  }

  // 7. Bill Receipts (Job / Gas / Other)
  const existingBills = await prisma.billReceipt.count({ where: { companyId } });
  if (existingBills === 0) {
    const billsData = [
      { receiptCategory: 'job', billType: 'by_hour', jobBillMode: 'by_hour', billNumber: 'TKT-2026-410', vendor: 'Darche', amount: '1062.50', quantityValue: '8.500', quantityUnit: 'hours', status: 'submitted', jobId: createdJobs[0]!.id, driverId: drivers[0]!.id, vehicleId: trucks[0]!.id },
      { receiptCategory: 'job', billType: 'by_ton', jobBillMode: 'by_ton', billNumber: 'TKT-2026-411', vendor: 'Roxboro', amount: '1480.00', quantityValue: '42.300', quantityUnit: 'tons', status: 'approved', jobId: createdJobs[1]!.id, driverId: drivers[1]!.id, vehicleId: trucks[1]!.id },
      { receiptCategory: 'job', billType: 'voyage', jobBillMode: 'voyage', billNumber: 'TKT-2026-412', vendor: 'Demix', amount: '920.00', quantityValue: '4.000', quantityUnit: 'voyages', status: 'submitted', jobId: createdJobs[4]!.id, driverId: drivers[0]!.id, vehicleId: trucks[0]!.id },
      { receiptCategory: 'gas', billType: 'gas', billNumber: 'FUEL-9910', vendor: 'Petro-Pass Laval', amount: '318.45', litres: '185.200', cardType: 'SuperPass', cardNumber: 'SP-4410', status: 'approved', jobId: createdJobs[0]!.id, driverId: drivers[0]!.id, vehicleId: trucks[0]!.id },
      { receiptCategory: 'gas', billType: 'gas', billNumber: 'FUEL-9911', vendor: 'Ultramar Dorval', amount: '264.80', litres: '154.000', cardType: 'PETRO', cardNumber: 'PT-8821', status: 'submitted', jobId: createdJobs[1]!.id, driverId: drivers[1]!.id, vehicleId: trucks[1]!.id },
      { receiptCategory: 'other', billType: 'toll', billNumber: 'A30-8831', vendor: 'Autoroute 30 Express', amount: '24.60', paidBridge: true, status: 'approved', jobId: createdJobs[4]!.id, driverId: drivers[0]!.id, vehicleId: trucks[0]!.id },
      { receiptCategory: 'other', billType: 'parking', billNumber: 'PRK-210', vendor: 'Stationnement Port MTL', amount: '32.00', paidBridge: false, status: 'submitted', jobId: createdJobs[5]!.id, driverId: drivers[1]!.id, vehicleId: trucks[1]!.id },
    ];
    for (const b of billsData) {
      const created = await prisma.billReceipt.create({
        data: {
          id: ulid(),
          companyId,
          billDate: new Date(`${today}T00:00:00.000Z`),
          uploadedById: adminUser.id,
          ...b,
        },
      });
      await prisma.billAuditLog.create({
        data: { id: ulid(), billReceiptId: created.id, userId: adminUser.id, action: 'created', newValues: { billNumber: b.billNumber, status: b.status } },
      });
    }
  }

  // 8. Weekly Timesheets
  const monday = new Date();
  const day = monday.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day;
  monday.setUTCDate(monday.getUTCDate() + diff);
  monday.setUTCHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const prevMonday = new Date(monday);
  prevMonday.setUTCDate(monday.getUTCDate() - 7);
  const prevSunday = new Date(prevMonday);
  prevSunday.setUTCDate(prevMonday.getUTCDate() + 6);

  async function seedWeek(driverId: string, start: Date, end: Date, status: string, dailyHours: number[]) {
    const existing = await prisma.timesheet.findUnique({ where: { driverId_weekStart: { driverId, weekStart: start } } });
    if (existing) return;
    const totalSec = dailyHours.reduce((s, h) => s + Math.round(h * 3600), 0);
    const travelSec = Math.round(dailyHours.filter((h) => h > 0).length * 0.5 * 3600);
    const sheet = await prisma.timesheet.create({
      data: {
        id: ulid(),
        companyId,
        driverId,
        weekStart: start,
        weekEnd: end,
        timeZone: 'America/Toronto',
        status,
        totalNetWorkSec: totalSec,
        totalTravelSec: travelSec,
        totalPaidSec: totalSec,
        submittedById: status !== 'draft' ? adminUserId : null,
        submittedAt: status !== 'draft' ? new Date() : null,
        reviewedById: status === 'approved' ? adminUserId : null,
        reviewedAt: status === 'approved' ? new Date() : null,
      },
    });
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(start);
      d.setUTCDate(start.getUTCDate() + i);
      const hrs = dailyHours[i] ?? 0;
      const netWorkSec = Math.round(hrs * 3600);
      await prisma.timesheetDay.create({
        data: {
          id: ulid(),
          timesheetId: sheet.id,
          date: d,
          dayName: d.toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' }),
          firstStart: hrs > 0 ? '06:30' : null,
          lastFinish: hrs > 0 ? '15:30' : null,
          breakSec: hrs > 0 ? 1800 : 0,
          netWorkSec,
          travelSec: hrs > 0 ? 1800 : 0,
          totalPaidSec: netWorkSec,
        },
      });
    }
  }

  await seedWeek(drivers[0]!.id, monday, sunday, 'submitted', [8.5, 9.0, 8.0, 8.5, 7.5, 0, 0]);
  await seedWeek(drivers[0]!.id, prevMonday, prevSunday, 'approved', [8.0, 8.5, 9.0, 8.5, 8.0, 0, 0]);
  await seedWeek(drivers[1]!.id, prevMonday, prevSunday, 'approved', [9.0, 8.5, 8.0, 9.0, 8.5, 4.0, 0]);

  // 9. Snow Operations
  const existingSnow = await prisma.snowOperation.count({ where: { companyId } });
  if (existingSnow === 0) {
    await prisma.snowOperation.createMany({
      data: [
        { id: ulid(), companyId, jobId: createdJobs[5]!.id, propertyName: 'Complexe Desjardins — Secteur Sud', routeName: 'Route Centre-01', serviceType: 'plowing', snowDepth: '18', weatherCondition: 'Snowfall / Chute de neige', saltUsed: '450', visitCount: 2, status: 'open' },
        { id: ulid(), companyId, propertyName: 'Parc Industriel Dorval Nord', routeName: 'Route Ouest-04', serviceType: 'salting', snowDepth: '6', weatherCondition: 'Freezing Rain / Verglas', saltUsed: '620', visitCount: 3, status: 'completed' },
        { id: ulid(), companyId, propertyName: 'Terminus Longueuil — Quais', routeName: 'Route RiveSud-02', serviceType: 'loader', snowDepth: '24', weatherCondition: 'Blizzard / Tempête', saltUsed: '300', visitCount: 1, status: 'open' },
      ],
    });
  }

  // 10. Maintenance Records
  const existingMaint = await prisma.maintenanceRecord.count({ where: { companyId } });
  if (existingMaint === 0) {
    await prisma.maintenanceRecord.createMany({
      data: [
        {
          id: ulid(),
          companyId,
          vehicleId: trucks[3]!.id,
          serviceType: 'Brake Service',
          provider: 'Atelier Mécanique Laval',
          serviceDate: new Date(`${today}T00:00:00.000Z`),
          unavailableStart: new Date(`${today}T00:00:00.000Z`),
          unavailableEnd: new Date(`${tomorrow}T23:59:00.000Z`),
          cost: '1240.00',
          notes: 'Remplacement tambours et sabots essieu arrière.',
          status: 'open',
        },
        {
          id: ulid(),
          companyId,
          vehicleId: trucks[0]!.id,
          serviceType: 'Preventive Inspection (SAAQ)',
          provider: 'Centre Inspection Poids Lourds MTL',
          serviceDate: new Date(`${yesterday}T00:00:00.000Z`),
          cost: '485.00',
          notes: 'Inspection semestrielle réussie — conforme.',
          status: 'completed',
        },
      ],
    });
  }

  // 11. App Settings
  const defaultSettings: Record<string, unknown> = {
    app_name: 'Veloce Fleet',
    tagline: 'Quebec Trucking & Fleet Operations Platform',
    weekly_start_day: 1,
    timezone: 'America/Toronto',
    support_email: 'dispatch@veloce.local',
    company_yard: '100 Rue Principale, Montréal, QC (45.5017, -73.5673)',
  };
  for (const [key, value] of Object.entries(defaultSettings)) {
    await prisma.appSetting.upsert({
      where: { companyId_key: { companyId, key } },
      update: {},
      create: { id: ulid(), companyId, key, value: value as never },
    });
  }

  console.log('Full demo data seeded successfully for company:', company.slug);
  console.log('Demo logins (password: Veloce2026!):');
  console.log('  - Admin/Dispatch: admin@veloce.local');
  console.log('  - Driver 1 PWA:   driver@veloce.local');
  console.log('  - Driver 2 PWA:   driver2@veloce.local');
  console.log('  - Client Portal:  client@veloce.local');
  console.log('  - Platform Admin: superadmin@veloce.local (VeloceAdmin2026!)');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
