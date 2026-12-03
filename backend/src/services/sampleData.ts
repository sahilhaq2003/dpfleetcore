/**
 * Demo ("sample") data for one company, so every dashboard page can be tried on a live account
 * and then removed in one click from Settings.
 *
 * - Every record is created inside the caller's company only, with a visible "SAMPLE" marker.
 * - The ids are kept in the company's AppSetting `sample_data`; removal deletes those ids and
 *   anything that was attached to them while testing (bills, timesheets, documents, GPS pings…).
 * - Real records are never deleted. A real record that only *points* at sample data (for example
 *   a real client request converted into a sample job) keeps its row and loses that link.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import { AssignmentStatus, Locale, Prisma, RoleKey } from '@prisma/client';
import { ulid } from 'ulid';
import { prisma } from '../config/prisma.ts';
import { env } from '../config/env.ts';
import { AppError } from '../middleware/errorHandler.ts';

export const SAMPLE_DATA_KEY = 'sample_data';
export const SAMPLE_PREFIX = 'SAMPLE';

type SampleIds = {
  clients: string[]; drivers: string[]; trucks: string[]; jobs: string[]; bills: string[];
  maintenance: string[]; snow: string[]; requests: string[]; timesheets: string[]; users: string[];
};
type SampleRecord = { createdAt: string; createdById: string; driverLoginEmail: string | null; ids: SampleIds };

const EMPTY_IDS: SampleIds = { clients: [], drivers: [], trucks: [], jobs: [], bills: [], maintenance: [], snow: [], requests: [], timesheets: [], users: [] };

function readRecord(value: unknown): SampleRecord | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<SampleRecord>;
  const ids = { ...EMPTY_IDS };
  for (const key of Object.keys(EMPTY_IDS) as Array<keyof SampleIds>) {
    const list = (v.ids as Partial<SampleIds> | undefined)?.[key];
    ids[key] = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  }
  return { createdAt: String(v.createdAt ?? ''), createdById: String(v.createdById ?? ''), driverLoginEmail: typeof v.driverLoginEmail === 'string' ? v.driverLoginEmail : null, ids };
}

async function loadRecord(companyId: string): Promise<SampleRecord | null> {
  const row = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId, key: SAMPLE_DATA_KEY } } });
  return row ? readRecord(row.value) : null;
}

/** YYYY-MM-DD for "today + offset days" in the company's time zone. */
function dayInZone(timeZone: string, offset: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const d = new Date(`${today}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
const asDate = (key: string) => new Date(`${key}T00:00:00.000Z`);

/** Everything the removal would touch: tracked ids plus records created against them while testing. */
async function collectTargets(companyId: string, record: SampleRecord) {
  const { ids } = record;
  const driverIds = ids.drivers;
  const truckIds = ids.trucks;
  const clientIds = ids.clients;
  const jobs = await prisma.job.findMany({
    where: {
      companyId,
      OR: [
        { id: { in: ids.jobs } },
        ...(driverIds.length ? [{ assignedDriverId: { in: driverIds } }] : []),
        ...(truckIds.length ? [{ assignedVehicleId: { in: truckIds } }] : []),
        ...(clientIds.length ? [{ clientId: { in: clientIds } }] : []),
      ],
    },
    select: { id: true },
  });
  const jobIds = jobs.map((j) => j.id);
  const bills = await prisma.billReceipt.findMany({
    where: {
      companyId,
      OR: [
        { id: { in: ids.bills } },
        ...(jobIds.length ? [{ jobId: { in: jobIds } }] : []),
        ...(driverIds.length ? [{ driverId: { in: driverIds } }] : []),
        ...(truckIds.length ? [{ vehicleId: { in: truckIds } }] : []),
      ],
    },
    select: { id: true, filePath: true },
  });
  const timesheets = await prisma.timesheet.findMany({
    where: { companyId, OR: [{ id: { in: ids.timesheets } }, ...(driverIds.length ? [{ driverId: { in: driverIds } }] : [])] },
    select: { id: true },
  });
  const timesheetIds = timesheets.map((t) => t.id);
  const documents = await prisma.document.findMany({
    where: {
      companyId,
      OR: [
        ...(truckIds.length ? [{ truckId: { in: truckIds } }] : []),
        ...(timesheetIds.length ? [{ timesheetId: { in: timesheetIds } }] : []),
      ],
    },
    select: { id: true, storageKey: true },
  });
  return { jobIds, bills, timesheetIds, documents };
}

export async function sampleDataStatus(companyId: string) {
  const record = await loadRecord(companyId);
  if (!record) return { present: false as const };
  const targets = await collectTargets(companyId, record);
  return {
    present: true as const,
    createdAt: record.createdAt,
    driverLoginEmail: record.driverLoginEmail,
    counts: {
      clients: record.ids.clients.length,
      drivers: record.ids.drivers.length,
      trucks: record.ids.trucks.length,
      jobs: targets.jobIds.length,
      bills: targets.bills.length,
      timesheets: targets.timesheetIds.length,
      maintenance: record.ids.maintenance.length,
      snow: record.ids.snow.length,
      requests: record.ids.requests.length,
      documents: targets.documents.length,
    },
  };
}

export async function createSampleData(companyId: string, actorUserId: string) {
  if (await loadRecord(companyId)) throw new AppError(409, 'SAMPLE_DATA_EXISTS', 'sampleData.exists');
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { slug: true, timeZone: true } });
  if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'company.notFound');
  const timeZone = company.timeZone || env.DEFAULT_TIMEZONE;
  const equipment = await prisma.equipmentType.findMany({ where: { active: true }, orderBy: { code: 'asc' }, take: 3 });
  if (!equipment.length) throw new AppError(409, 'NO_EQUIPMENT_TYPES', 'sampleData.noEquipmentTypes');
  const eq = (i: number) => equipment[i % equipment.length]!.id;

  const loginEmail = `sample.driver.${company.slug}@dpfleetcore.test`.toLowerCase().slice(0, 254);
  if (await prisma.user.findUnique({ where: { email: loginEmail } })) throw new AppError(409, 'SAMPLE_DATA_EXISTS', 'sampleData.exists');
  const driverPassword = `Sample-${randomBytes(4).toString('hex')}-26`;
  const passwordHash = await argon2.hash(driverPassword);
  const ids: SampleIds = structuredClone(EMPTY_IDS);
  const d = (offset: number) => dayInZone(timeZone, offset);

  await prisma.$transaction(async (tx) => {
    // Clients
    const clientNames = ['Construction Alpha', 'Béton Rive-Sud', 'Excavation Nord'];
    for (const [i, name] of clientNames.entries()) {
      const c = await tx.client.create({ data: {
        id: ulid(), companyId, name: `${SAMPLE_PREFIX} · ${name}`, contactName: ['Marc Tremblay', 'Julie Roy', 'Paul Gagnon'][i],
        phone: `+1514555010${i}`, email: null, address: ['1200 Rue Sherbrooke, Montréal', '45 Boul. Taschereau, Brossard', '800 Rue Principale, Laval'][i],
        notes: 'Sample data — remove from Settings.', aliases: [], status: 'active',
      } });
      ids.clients.push(c.id);
    }

    // Drivers (driver 1 gets a login for the driver app)
    const driverNames = ['Driver One', 'Driver Two', 'Driver Three'];
    for (const [i, name] of driverNames.entries()) {
      const dr = await tx.driver.create({ data: {
        id: ulid(), companyId, employeeNo: `SMP-D${i + 1}`, fullName: `${SAMPLE_PREFIX} · ${name}`, phoneE164: `+1514555020${i}`,
        email: null, licenseNumber: `S${100000 + i}`, licenseExpiry: asDate(d(200 + i * 30)), licenceClass: '1',
        homeTimeZone: timeZone, status: 'available', notes: 'Sample data — remove from Settings.',
      } });
      ids.drivers.push(dr.id);
    }
    const user = await tx.user.create({ data: {
      id: ulid(), email: loginEmail, displayName: `${SAMPLE_PREFIX} · Driver One`, passwordHash, mustChangePassword: false, active: true,
    } });
    ids.users.push(user.id);
    await tx.userPreference.create({ data: { userId: user.id, locale: Locale.en_CA, timeZone, theme: 'system' } });
    const driverRole = await tx.role.findUnique({ where: { key: RoleKey.DRIVER } });
    if (driverRole) await tx.userRole.create({ data: { userId: user.id, roleId: driverRole.id } });
    await tx.companyMembership.create({ data: { id: ulid(), companyId, userId: user.id, roleKey: RoleKey.DRIVER, status: 'ACTIVE', invitedById: actorUserId, joinedAt: new Date() } });
    await tx.driver.update({ where: { id: ids.drivers[0]! }, data: { userId: user.id } });

    // Trucks
    const trucks = [
      { unit: 'SMP-01', plate: 'SAMPLE01', type: '10 Wheeler', make: 'Kenworth', model: 'T880', year: 2021 },
      { unit: 'SMP-02', plate: 'SAMPLE02', type: '12 Wheeler', make: 'Mack', model: 'Granite', year: 2020 },
      { unit: 'SMP-03', plate: 'SAMPLE03', type: 'Semi 3 Axle', make: 'Peterbilt', model: '567', year: 2022 },
    ];
    for (const [i, t] of trucks.entries()) {
      const truck = await tx.truck.create({ data: {
        id: ulid(), companyId, unitNumber: t.unit, plate: t.plate, vehicleType: t.type, equipmentTypeId: eq(i), make: t.make, model: t.model,
        year: t.year, odometerKm: 120000 + i * 15000, assignedDriverId: ids.drivers[i], registrationExpiry: asDate(d(25 + i * 90)),
        insuranceExpiry: asDate(d(120 + i * 60)), cardHint: `Esso ${1000 + i}`, notes: 'Sample data — remove from Settings.',
      } });
      ids.trucks.push(truck.id);
    }

    // Jobs across the week, one per status
    const locations = [
      { text: '1200 Rue Sherbrooke O, Montréal, QC', lat: 45.4985, lng: -73.5795 },
      { text: '45 Boul. Taschereau, Brossard, QC', lat: 45.4605, lng: -73.4650 },
      { text: '800 Rue Principale, Laval, QC', lat: 45.5590, lng: -73.7210 },
    ];
    const plan: Array<{ day: number; driver: number | null; status: AssignmentStatus; billing: string; start: string; end: string; client: number; type: string; work?: number; travel?: number }> = [
      { day: -3, driver: 0, status: AssignmentStatus.COMPLETED, billing: 'by_hour', start: '07:00', end: '15:30', client: 0, type: 'Excavation', work: 8, travel: 0.5 },
      { day: -2, driver: 1, status: AssignmentStatus.COMPLETED, billing: 'by_ton', start: '06:30', end: '14:30', client: 1, type: 'Gros calibre', work: 7.5, travel: 0.5 },
      { day: -1, driver: 0, status: AssignmentStatus.COMPLETED, billing: 'voyage', start: '07:30', end: '16:00', client: 2, type: 'Asphalte/Planage', work: 8, travel: 0.5 },
      { day: -1, driver: 2, status: AssignmentStatus.CANCELLED, billing: 'by_hour', start: '08:00', end: '12:00', client: 0, type: 'Double' },
      { day: 0, driver: 1, status: AssignmentStatus.WORKING, billing: 'by_hour', start: '07:00', end: '15:00', client: 0, type: 'Excavation' },
      { day: 0, driver: 2, status: AssignmentStatus.EN_ROUTE, billing: 'by_ton', start: '09:00', end: '17:00', client: 1, type: 'Béton liquide' },
      { day: 1, driver: 0, status: AssignmentStatus.ASSIGNED, billing: 'by_hour', start: '07:00', end: '15:00', client: 2, type: 'Excavation' },
      { day: 2, driver: null, status: AssignmentStatus.SCHEDULED, billing: 'voyage', start: '06:00', end: '14:00', client: 1, type: 'Asphalte/Planage' },
    ];
    const jobRows: Array<{ id: string; jobNumber: string; date: string; driver: number | null; client: number; billing: string; work?: number; location: string; start: string; end: string }> = [];
    for (const [i, p] of plan.entries()) {
      const date = d(p.day);
      const loc = locations[p.client]!;
      const jobNumber = `SMP-${date.replaceAll('-', '')}-${String(i + 1).padStart(3, '0')}`;
      const at = (hhmm: string) => new Date(`${date}T${hhmm}:00.000Z`);
      const started = p.status === AssignmentStatus.COMPLETED || p.status === AssignmentStatus.WORKING;
      const job = await tx.job.create({ data: {
        id: ulid(), companyId, jobNumber, title: `${SAMPLE_PREFIX} · ${p.type} — ${clientNames[p.client]}`, projectName: `${SAMPLE_PREFIX} · ${p.type}`,
        jobType: p.type, clientId: ids.clients[p.client], clientNameSnapshot: `${SAMPLE_PREFIX} · ${clientNames[p.client]}`,
        serviceDate: asDate(date), startTime: p.start, endTime: p.end, priority: i === 4 ? 'high' : 'medium', location: loc.text,
        googleMapsUrl: `https://www.google.com/maps?q=${loc.lat},${loc.lng}`, truckType: p.driver === null ? '10 Wheeler' : trucks[p.driver]!.type,
        truckQuantity: 1, trucksRequested: 1, billingMethod: p.billing,
        assignedDriverId: p.driver === null ? null : ids.drivers[p.driver], assignedVehicleId: p.driver === null ? null : ids.trucks[p.driver],
        instructions: 'Sample job — safety vest and hard hat required.', clientReference: `PO-${4500 + i}`, foremanName: 'Marc Tremblay',
        pickupLocation: locations[(p.client + 1) % 3]!.text, dumpLocation: locations[(p.client + 2) % 3]!.text, materialText: 'MG-20',
        originalSms: `Bonjour, besoin d'un camion ${p.driver === null ? '10 roues' : trucks[p.driver]!.type} le ${date} à ${p.start}, ${loc.text}. Contremaître: Marc. Merci!`,
        sourceLanguage: 'fr', status: p.status, timeZone,
        enRouteAt: started || p.status === AssignmentStatus.EN_ROUTE ? at(p.start) : null,
        arrivedAt: started ? at(p.start) : null, workStartedAt: started ? at(p.start) : null,
        completedAt: p.status === AssignmentStatus.COMPLETED ? at(p.end) : null,
        workHours: p.work ?? null, travelHours: p.travel ?? null, breakHours: p.work ? 0.5 : null,
        cancelledAt: p.status === AssignmentStatus.CANCELLED ? new Date() : null, cancelReason: p.status === AssignmentStatus.CANCELLED ? 'Client postponed (sample)' : null,
        createdById: actorUserId,
      } });
      await tx.jobStatusLog.create({ data: { id: ulid(), jobId: job.id, userId: actorUserId, oldStatus: 'requested', newStatus: p.status.toLowerCase(), notes: 'Sample data' } });
      ids.jobs.push(job.id);
      jobRows.push({ id: job.id, jobNumber, date, driver: p.driver, client: p.client, billing: p.billing, work: p.work, location: loc.text, start: p.start, end: p.end });
      if (p.driver !== null && (p.status === AssignmentStatus.WORKING || p.status === AssignmentStatus.EN_ROUTE)) {
        await tx.driver.update({ where: { id: ids.drivers[p.driver]! }, data: { status: 'assigned' } });
        await tx.truck.update({ where: { id: ids.trucks[p.driver]! }, data: { status: 'ASSIGNED' } });
        const ping = locations[p.client]!;
        await tx.gpsLocation.create({ data: {
          id: ulid(), companyId, driverId: ids.drivers[p.driver]!, assignmentId: job.id, truckId: ids.trucks[p.driver]!,
          latitude: (ping.lat + 0.004).toFixed(6), longitude: (ping.lng - 0.004).toFixed(6), accuracyM: '12.00', deviceAt: new Date(), source: 'BROWSER', idempotencyKey: ulid(),
        } });
      }
    }

    // Job bills (workbook fields), gas and other bills
    const modeLabel: Record<string, { qty: string; unit: string; rate: string }> = {
      by_hour: { qty: '8.000', unit: 'hours', rate: '115.00' }, by_ton: { qty: '42.500', unit: 'tons', rate: '9.50' }, voyage: { qty: '6.000', unit: 'voyages', rate: '165.00' },
    };
    for (const [i, j] of jobRows.filter((row) => row.work).entries()) {
      const m = modeLabel[j.billing]!;
      const amount = (Number(m.qty) * Number(m.rate)).toFixed(2);
      const bill = await tx.billReceipt.create({ data: {
        id: ulid(), companyId, jobId: j.id, driverId: j.driver === null ? null : ids.drivers[j.driver], vehicleId: j.driver === null ? null : ids.trucks[j.driver],
        receiptCategory: 'job', billType: j.billing, jobBillMode: j.billing, billNumber: `SMP-B${100 + i}`, billDate: asDate(j.date), entryDate: asDate(j.date),
        supplierInvoiceDate: asDate(j.date), supplierInvoiceNumber: `INV-${7000 + i}`, supplierName: j.driver === null ? null : `DRIVER - ${SAMPLE_PREFIX} · ${driverNames[j.driver]}`,
        customerName: `${SAMPLE_PREFIX} · ${clientNames[j.client]}`, workTime: `${j.start}-${j.end}`, workPlace: j.location, jobNumberRef: j.jobNumber,
        productComment: 'MG-20', rate: m.rate, quantityValue: m.qty, quantityUnit: m.unit, amount,
        customerInvoiceNumber: i === 0 ? `FAC-${9100 + i}` : null, customerInvoiceDate: i === 0 ? asDate(j.date) : null,
        status: i === 0 ? 'approved' : 'submitted', reviewedById: i === 0 ? actorUserId : null, uploadedById: actorUserId, notes: 'Sample bill',
      } });
      ids.bills.push(bill.id);
    }
    const extraBills = [
      { category: 'gas', type: 'gas', vendor: 'Esso Brossard', amount: '312.45', litres: '182.300', card: 'Esso', driver: 0, day: -2 },
      { category: 'gas', type: 'gas', vendor: 'Petro-Canada Laval', amount: '268.10', litres: '154.900', card: 'Petro-Canada', driver: 1, day: -1 },
      { category: 'other', type: 'toll', vendor: 'Pont A25', amount: '8.40', litres: null, card: null, driver: 0, day: -1 },
      { category: 'other', type: 'parking', vendor: 'Stationnement Centre-Ville', amount: '22.00', litres: null, card: null, driver: 2, day: 0 },
    ];
    for (const [i, b] of extraBills.entries()) {
      const bill = await tx.billReceipt.create({ data: {
        id: ulid(), companyId, driverId: ids.drivers[b.driver], vehicleId: ids.trucks[b.driver], receiptCategory: b.category, billType: b.type,
        billNumber: `SMP-${b.category.toUpperCase()}-${i + 1}`, billDate: asDate(d(b.day)), vendor: b.vendor, amount: b.amount, litres: b.litres,
        cardType: b.card, cardNumber: b.card ? '•••• 4821' : null, paidBridge: b.type === 'toll', status: 'submitted', uploadedById: actorUserId, notes: 'Sample bill',
      } });
      ids.bills.push(bill.id);
    }
    for (const billId of ids.bills) {
      await tx.billAuditLog.create({ data: { id: ulid(), billReceiptId: billId, userId: actorUserId, action: 'created', reason: 'Sample data' } });
    }

    // Weekly timesheet (draft) for driver one, built from the completed jobs of this week
    const weekStart = d(-((new Date(`${d(0)}T00:00:00.000Z`).getUTCDay() + 6) % 7));
    const sheetDays: Array<{ date: string; net: number; travel: number }> = [];
    for (let o = 0; o < 7; o += 1) {
      const date = new Date(`${weekStart}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + o);
      const key = date.toISOString().slice(0, 10);
      const dayJobs = jobRows.filter((j) => j.driver === 0 && j.work && j.date === key);
      sheetDays.push({ date: key, net: dayJobs.reduce((s, j) => s + (j.work ?? 0) * 3600, 0), travel: dayJobs.length * 1800 });
    }
    const sheetEnd = sheetDays[6]!.date;
    const sheet = await tx.timesheet.create({ data: {
      id: ulid(), companyId, driverId: ids.drivers[0]!, weekStart: asDate(weekStart), weekEnd: asDate(sheetEnd), timeZone, status: 'draft',
      totalNetWorkSec: sheetDays.reduce((s, x) => s + x.net, 0), totalTravelSec: sheetDays.reduce((s, x) => s + x.travel, 0), totalPaidSec: sheetDays.reduce((s, x) => s + x.net, 0),
    } });
    ids.timesheets.push(sheet.id);
    for (const day of sheetDays) {
      await tx.timesheetDay.create({ data: {
        id: ulid(), timesheetId: sheet.id, date: asDate(day.date), dayName: asDate(day.date).toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' }),
        firstStart: day.net ? '07:00' : null, lastFinish: day.net ? '15:30' : null, breakSec: day.net ? 1800 : 0, netWorkSec: day.net, travelSec: day.travel, totalPaidSec: day.net,
      } });
    }

    // Maintenance, snow, client requests
    const m1 = await tx.maintenanceRecord.create({ data: {
      id: ulid(), companyId, vehicleId: ids.trucks[1]!, serviceType: 'Oil Change', serviceDescription: 'Oil + filters', provider: 'Garage Sample',
      serviceDate: asDate(d(-5)), nextServiceDate: asDate(d(85)), cost: '389.99', status: 'completed', notes: 'Sample data',
    } });
    const m2 = await tx.maintenanceRecord.create({ data: {
      id: ulid(), companyId, vehicleId: ids.trucks[2]!, serviceType: 'Brakes', serviceDescription: 'Front brake pads', provider: 'Garage Sample',
      serviceDate: asDate(d(3)), unavailableStart: new Date(`${d(3)}T12:00:00.000Z`), unavailableEnd: new Date(`${d(4)}T20:00:00.000Z`), cost: '1250.00', status: 'open', notes: 'Sample data',
    } });
    ids.maintenance.push(m1.id, m2.id);
    const snow = await tx.snowOperation.create({ data: {
      id: ulid(), companyId, propertyName: `${SAMPLE_PREFIX} · Stationnement Alpha`, routeName: 'Route A', serviceType: 'plowing', snowDepth: '12.50',
      weatherCondition: 'Light snow', saltUsed: '150.00', visitCount: 1, beforeNotes: 'Sample data', status: 'open',
    } });
    ids.snow.push(snow.id);
    for (const [i, r] of [{ service: 'Excavation', day: 4, status: 'new' }, { service: 'Gros calibre', day: 6, status: 'reviewed' }].entries()) {
      const req = await tx.clientRequest.create({ data: {
        id: ulid(), companyId, clientId: ids.clients[i], companyName: `${SAMPLE_PREFIX} · ${clientNames[i]}`, contactName: ['Marc Tremblay', 'Julie Roy'][i]!,
        phone: `+1514555030${i}`, email: null, serviceType: r.service, requestedDate: asDate(d(r.day)), requestedTime: '07:00', location: locations[i]!.text,
        details: 'Sample request: 2 trucks needed for the morning.', status: r.status,
      } });
      ids.requests.push(req.id);
    }

    const record: SampleRecord = { createdAt: new Date().toISOString(), createdById: actorUserId, driverLoginEmail: loginEmail, ids };
    await tx.appSetting.create({ data: { id: ulid(), companyId, key: SAMPLE_DATA_KEY, value: record as unknown as Prisma.InputJsonValue } });
  }, { timeout: 60_000 });

  return { ...(await sampleDataStatus(companyId)), driverLogin: { email: loginEmail, password: driverPassword } };
}

const STORAGE_ROOT = path.resolve(fileURLToPath(new URL('../../storage', import.meta.url)));
function removeStoredFile(relative: string | null | undefined): void {
  if (!relative) return;
  const full = path.resolve(STORAGE_ROOT, relative);
  if (!full.startsWith(STORAGE_ROOT + path.sep)) return; // never outside storage/
  try { fs.unlinkSync(full); } catch { /* already gone */ }
}

export async function removeSampleData(companyId: string) {
  const record = await loadRecord(companyId);
  if (!record) throw new AppError(404, 'SAMPLE_DATA_NOT_FOUND', 'sampleData.notFound');
  const { ids } = record;
  const targets = await collectTargets(companyId, record);
  const billIds = targets.bills.map((b) => b.id);
  const documentIds = targets.documents.map((doc) => doc.id);
  const { jobIds, timesheetIds } = targets;
  const inIds = (list: string[]) => ({ in: list.length ? list : ['-'] });

  await prisma.$transaction(async (tx) => {
    // Documents attached to sample trucks / timesheets
    if (documentIds.length) {
      await tx.documentExtraction.deleteMany({ where: { documentId: inIds(documentIds) } });
      await tx.ocrProcessingJob.deleteMany({ where: { documentId: inIds(documentIds) } });
      await tx.jobAttachment.deleteMany({ where: { documentId: inIds(documentIds) } });
      await tx.duplicateFlag.deleteMany({ where: { OR: [{ entityId: inIds(documentIds) }, { otherId: inIds(documentIds) }] } });
      await tx.fuelReceipt.updateMany({ where: { documentId: inIds(documentIds) }, data: { documentId: null } });
      await tx.expense.updateMany({ where: { documentId: inIds(documentIds) }, data: { documentId: null } });
      await tx.document.deleteMany({ where: { id: inIds(documentIds), companyId } });
    }
    // Bills
    await tx.billAuditLog.deleteMany({ where: { billReceiptId: inIds(billIds) } });
    await tx.billReceipt.deleteMany({ where: { id: inIds(billIds), companyId } });
    // Timesheets
    const dayIds = (await tx.timesheetDay.findMany({ where: { timesheetId: inIds(timesheetIds) }, select: { id: true } })).map((x) => x.id);
    await tx.timesheetJobLink.deleteMany({ where: { timesheetDayId: inIds(dayIds) } });
    await tx.timesheetDay.deleteMany({ where: { timesheetId: inIds(timesheetIds) } });
    await tx.timesheetApproval.deleteMany({ where: { timesheetId: inIds(timesheetIds) } });
    await tx.timesheetLog.deleteMany({ where: { timesheetId: inIds(timesheetIds) } });
    await tx.timesheet.deleteMany({ where: { id: inIds(timesheetIds), companyId } });
    await tx.jobTimesheetEntry.deleteMany({ where: { companyId, OR: [{ jobId: inIds(jobIds) }, { driverId: inIds(ids.drivers) }] } });
    // Jobs
    await tx.snowOperation.deleteMany({ where: { companyId, OR: [{ id: inIds(ids.snow) }, { jobId: inIds(jobIds) }] } });
    await tx.clientRequest.deleteMany({ where: { id: inIds(ids.requests), companyId } });
    await tx.clientRequest.updateMany({ where: { companyId, convertedJobId: inIds(jobIds) }, data: { convertedJobId: null } });
    await tx.clientRequest.updateMany({ where: { companyId, clientId: inIds(ids.clients) }, data: { clientId: null } });
    await tx.jobStatusLog.deleteMany({ where: { jobId: inIds(jobIds) } });
    await tx.jobStop.deleteMany({ where: { jobId: inIds(jobIds) } });
    await tx.jobNote.deleteMany({ where: { jobId: inIds(jobIds) } });
    await tx.jobAttachment.deleteMany({ where: { jobId: inIds(jobIds) } });
    await tx.jobBillingItem.deleteMany({ where: { jobId: inIds(jobIds) } });
    await tx.notification.deleteMany({ where: { companyId, entityId: inIds([...jobIds, ...billIds, ...timesheetIds]) } }).catch(() => undefined);
    await tx.job.deleteMany({ where: { id: inIds(jobIds), companyId } });
    // Fleet + drivers + clients
    await tx.maintenanceRecord.deleteMany({ where: { companyId, OR: [{ id: inIds(ids.maintenance) }, { vehicleId: inIds(ids.trucks) }] } });
    await tx.fleetStatusHistory.deleteMany({ where: { truckId: inIds(ids.trucks) } });
    await tx.odometerRecord.deleteMany({ where: { truckId: inIds(ids.trucks) } });
    await tx.gpsLocation.deleteMany({ where: { companyId, OR: [{ driverId: inIds(ids.drivers) }, { truckId: inIds(ids.trucks) }] } });
    await tx.truck.updateMany({ where: { companyId, assignedDriverId: inIds(ids.drivers), id: { notIn: ids.trucks.length ? ids.trucks : ['-'] } }, data: { assignedDriverId: null } });
    await tx.truck.deleteMany({ where: { id: inIds(ids.trucks), companyId } });
    await tx.driver.deleteMany({ where: { id: inIds(ids.drivers), companyId } });
    await tx.clientRate.deleteMany({ where: { clientId: inIds(ids.clients) } });
    await tx.client.deleteMany({ where: { id: inIds(ids.clients), companyId } });
    // The sample driver's login
    if (ids.users.length) {
      await tx.notification.deleteMany({ where: { userId: inIds(ids.users) } }).catch(() => undefined);
      await tx.authSession.deleteMany({ where: { userId: inIds(ids.users) } });
      await tx.otpChallenge.deleteMany({ where: { userId: inIds(ids.users) } });
      await tx.loginToken.deleteMany({ where: { userId: inIds(ids.users) } });
      await tx.userRole.deleteMany({ where: { userId: inIds(ids.users) } });
      await tx.userPreference.deleteMany({ where: { userId: inIds(ids.users) } });
      await tx.companyMembership.deleteMany({ where: { userId: inIds(ids.users), companyId } });
      // Delete the user only if it has no other company left.
      for (const userId of ids.users) {
        const others = await tx.companyMembership.count({ where: { userId } });
        if (others === 0) await tx.user.delete({ where: { id: userId } }).catch(() => undefined);
      }
    }
    await tx.appSetting.delete({ where: { companyId_key: { companyId, key: SAMPLE_DATA_KEY } } });
  }, { timeout: 60_000 });

  for (const bill of targets.bills) removeStoredFile(bill.filePath);
  for (const doc of targets.documents) removeStoredFile(doc.storageKey);
  return { removed: true, counts: { jobs: jobIds.length, bills: billIds.length, timesheets: timesheetIds.length, documents: documentIds.length, clients: ids.clients.length, drivers: ids.drivers.length, trucks: ids.trucks.length } };
}
