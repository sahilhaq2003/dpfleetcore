import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { AssignmentStatus, Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import multer from 'multer';
import { ulid } from 'ulid';
import { z } from 'zod';
import { JOB_RECYCLE_RETENTION_DAYS, prisma } from '../config/prisma.ts';
import { recycleCutoff, recycleDaysLeft } from '../services/jobRecycleBin.ts';
import { requireAbility, requireAuth, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { canTransitionBill, canTransitionRequest, type BillStatus, type ClientRequestStatus } from '../domain/status/business.ts';
import { coordinatesFromGoogleMapsUrl, mapsNavigationUrl } from '../domain/map/coordinates.ts';
import { createNotification, writeAudit } from '../services/audit.ts';
import { sendTestEmail } from '../services/email.ts';
import { acceptJobActions, broadcastLiveLocation, notifyCompanyStaff, notifyDriverById } from '../services/notifications.ts';
import { emailJobToDriver, type JobEmailResult } from '../services/jobEmail.ts';
import { assignmentsLocked, autoAssignStatus, canReassign, driverNextStatus, driverPrevStatus, transitionJob, type JobActor, type JobStatus } from '../domain/status/job.ts';
import { canTransitionWeek, financialPeriodLocked, weeklyEditableByDriver, type WeeklyTimesheetStatus } from '../domain/status/business.ts';
import { weekStartFor } from '../domain/timesheet/weekly.ts';
import { jobBillColumnsFor, jobBillRowWithTaxes, normalizeJobBillTaxes, type JobBillTaxSettings } from '../domain/export/jobBillsSheet.ts';
import { parseDispatchMessage } from '../domain/dispatch-message/parse.ts';
import { FLEET_PARTNERS_KEY, findPartner, normalizeFleetPartners } from '../domain/fleet/partners.ts';
import { autoBillToMerge, fillJobBillsFromDispatch, syncJobBillOnCompletion, syncJobBillOnReopen } from '../services/jobBillAutoFill.ts';
import { nextCompactJobNumber } from '../services/jobNumber.ts';
import { libreTranslateClient, myMemoryClient, translateParsedMessage } from '../services/translation.ts';
import { env } from '../config/env.ts';

export const operationsRouter = Router();

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const MAX_BILL_ATTACHMENTS = 20;
const uploadFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

type BillAttachmentRow = {
  id: string;
  billReceiptId: string;
  originalName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  createdAt: Date;
};

async function billAttachments(billIds: string[]): Promise<BillAttachmentRow[]> {
  if (!billIds.length) return [];
  return prisma.$queryRaw<BillAttachmentRow[]>`
    SELECT id, billReceiptId, originalName, filePath, mimeType, fileSize, createdAt
    FROM bill_receipt_attachments
    WHERE billReceiptId IN (${Prisma.join(billIds)})
    ORDER BY createdAt ASC
  `;
}

function formatCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number>>): string {
  const esc = (v: string | number) => {
    const raw = String(v ?? '');
    const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
}

const id = z.string().min(1).max(64);
/** How long a driver may undo "completed" (afterwards only an admin / dispatcher can). */
const DRIVER_UNDO_WINDOW_MS = 30 * 60_000;
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeOnly = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const JOB_STATUS_DB: Readonly<Record<JobStatus, AssignmentStatus>> = {
  requested: AssignmentStatus.REQUESTED, scheduled: AssignmentStatus.SCHEDULED, assigned: AssignmentStatus.ASSIGNED,
  accepted: AssignmentStatus.ACCEPTED, en_route: AssignmentStatus.EN_ROUTE, arrived: AssignmentStatus.ARRIVED,
  working: AssignmentStatus.WORKING, completed: AssignmentStatus.COMPLETED, approved: AssignmentStatus.APPROVED,
  on_break: AssignmentStatus.ON_BREAK, closed: AssignmentStatus.CLOSED, cancelled: AssignmentStatus.CANCELLED,
};
const DB_JOB_STATUS: Partial<Record<AssignmentStatus, JobStatus>> = Object.fromEntries(
  Object.entries(JOB_STATUS_DB).map(([key, value]) => [value, key]),
) as Partial<Record<AssignmentStatus, JobStatus>>;

function toPublicJobStatus(status: AssignmentStatus): JobStatus {
  const mapped = DB_JOB_STATUS[status];
  if (mapped) return mapped;
  const raw = String(status).toUpperCase();
  if (raw === 'DRAFT' || raw === 'UNASSIGNED') return 'requested';
  if (raw === 'DISPATCHED') return 'assigned';
  if (raw === 'ON_BREAK') return 'on_break';
  if (raw === 'IN_PROGRESS') return 'working';
  return 'requested';
}

function actorFor(role: string, status: JobStatus): JobActor {
  if (role === 'super_admin') return 'super_admin';
  if (role === 'driver') return 'driver';
  if (status === 'completed' || status === 'approved') return 'management';
  return 'staff';
}

function intervalsOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function scheduleRange(date: string, start: string, end: string): { start: Date; end: Date } {
  const rangeStart = new Date(`${date}T${start}:00.000Z`);
  const rangeEnd = new Date(`${date}T${end}:00.000Z`);
  if (rangeEnd <= rangeStart) rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1);
  return { start: rangeStart, end: rangeEnd };
}

/** A job is created with a start time only; the driver enters the end time on the bill. Until then the
 * job is treated as a point at its start (it clashes with a job covering that moment, or starting then). */
function openEnd(start: string, end: string | null | undefined): string {
  if (end) return end;
  const next = timeMinutes(start) + 1;
  return `${String(Math.floor(next / 60) % 24).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

/** "07:00–15:30", or just "07:00" while the end time is not known yet. */
function timeLabel(start: string | null | undefined, end: string | null | undefined): string {
  return [start, end].filter(Boolean).join('–');
}

function datedIntervalsOverlap(
  a: { date: string; start: string; end: string },
  b: { date: string; start: string; end: string },
): boolean {
  const first = scheduleRange(a.date, a.start, a.end);
  const second = scheduleRange(b.date, b.start, b.end);
  return first.start < second.end && second.start < first.end;
}

function dayKey(value: Date): string { return value.toISOString().slice(0, 10); }
function addUtcDays(value: Date, days: number): Date { const result = new Date(value); result.setUTCDate(result.getUTCDate() + days); return result; }
function timeMinutes(value: string): number { const [hours, minutes] = value.split(':').map(Number); return (hours ?? 0) * 60 + (minutes ?? 0); }
function workSeconds(start: string, end: string, breakMinutes: number): number {
  let minutes = timeMinutes(end) - timeMinutes(start);
  if (minutes < 0) minutes += 24 * 60;
  const net = minutes - breakMinutes;
  if (net < 0) throw new AppError(400, 'BREAK_EXCEEDS_SHIFT', 'timesheet.breakExceedsShift');
  return net * 60;
}

const jobInput = z.object({
  title: z.string().max(160).nullable().optional(), clientId: id, jobType: z.string().min(1).max(64), jobDate: dateOnly,
  startTime: timeOnly, endTime: timeOnly.nullable().optional(), priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  location: z.string().min(1).max(500), googleMapsUrl: z.string().url().max(1000).nullable().optional(),
  truckType: z.string().max(64).nullable().optional(), truckQuantity: z.number().int().min(1).max(99).default(1),
  billingMethod: z.string().trim().min(1).max(24), assignedDriverId: id.nullable().optional(),
  assignedVehicleId: id.nullable().optional(), instructions: z.string().max(10000).nullable().optional(),
  // From a pasted client dispatch message (all optional; originalSms = the raw pasted text, kept for audit).
  clientReference: z.string().trim().max(64).nullable().optional(), foremanName: z.string().trim().max(160).nullable().optional(),
  pickupLocation: z.string().trim().max(500).nullable().optional(), dumpLocation: z.string().trim().max(500).nullable().optional(),
  materialText: z.string().trim().max(160).nullable().optional(), originalSms: z.string().max(20000).nullable().optional(),
  sourceMessageTranslated: z.string().max(40000).nullable().optional(), sourceLanguage: z.enum(['fr', 'en', 'unknown']).nullable().optional(),
});

const SEMI_TRUCK_TYPES = new Set(['Semi 3 Axle', 'Semi 4 Axle', 'Flow Boy']);
async function resolvedTruckType(companyId: string, vehicleId: string | null | undefined, requested: string | null | undefined): Promise<string | null> {
  if (!vehicleId) return requested ?? null;
  const truck = await prisma.truck.findFirst({
    where: { id: vehicleId, companyId },
    select: { vehicleType: true, equipmentType: { select: { labelEn: true } } },
  });
  if (!truck) throw new AppError(404, 'VEHICLE_NOT_FOUND', 'vehicle.notFound');
  const vehicleType = truck.vehicleType?.trim() || truck.equipmentType.labelEn.trim();
  if (/semi/i.test(vehicleType)) return requested && SEMI_TRUCK_TYPES.has(requested) ? requested : 'Semi 3 Axle';
  return vehicleType;
}

async function assertResourcesAvailable(companyId: string, input: { jobId?: string; jobDate: string; startTime: string; endTime?: string | null; assignedDriverId?: string | null; assignedVehicleId?: string | null }) {
  if (input.endTime && input.endTime === input.startTime) throw new AppError(400, 'INVALID_TIME_RANGE', 'job.invalidTimeRange');
  const requestedEnd = openEnd(input.startTime, input.endTime);
  const requestedRange = scheduleRange(input.jobDate, input.startTime, requestedEnd);
  let driverName: string | null = null;
  let unitNumber: string | null = null;
  if (input.assignedDriverId) {
    const driver = await prisma.driver.findFirst({ where: { id: input.assignedDriverId, companyId } });
    if (!driver) throw new AppError(404, 'DRIVER_NOT_FOUND', 'driver.notFound');
    if (!['available', 'assigned'].includes(driver.status)) throw new AppError(409, 'DRIVER_UNAVAILABLE', 'driver.unavailable', { status: driver.status, driverName: driver.fullName });
    driverName = driver.fullName;
  }
  if (input.assignedVehicleId) {
    const vehicle = await prisma.truck.findFirst({ where: { id: input.assignedVehicleId, companyId } });
    if (!vehicle) throw new AppError(404, 'VEHICLE_NOT_FOUND', 'vehicle.notFound');
    if (![AssignmentStatus.ASSIGNED.toString(), 'AVAILABLE'].includes(vehicle.status)) throw new AppError(409, 'VEHICLE_UNAVAILABLE', 'vehicle.unavailable', { status: vehicle.status, unitNumber: vehicle.unitNumber });
    unitNumber = vehicle.unitNumber;
    const maintenance = await prisma.maintenanceRecord.findFirst({ where: { companyId, vehicleId: vehicle.id, status: 'open', unavailableStart: { lt: requestedRange.end }, unavailableEnd: { gt: requestedRange.start } } });
    if (maintenance) {
      throw new AppError(409, 'VEHICLE_MAINTENANCE_CONFLICT', 'vehicle.maintenanceConflict', {
        unitNumber: vehicle.unitNumber,
        serviceType: maintenance.serviceType,
        unavailableStart: maintenance.unavailableStart?.toISOString() ?? null,
        unavailableEnd: maintenance.unavailableEnd?.toISOString() ?? null,
      });
    }
  }
  const date = new Date(`${input.jobDate}T00:00:00.000Z`);
  const previousDate = addUtcDays(date, -1);
  const nextDate = addUtcDays(date, 1);
  const conflicts = await prisma.job.findMany({
    where: {
      companyId, serviceDate: { gte: previousDate, lte: nextDate }, id: input.jobId ? { not: input.jobId } : undefined,
      status: { notIn: [AssignmentStatus.CANCELLED, AssignmentStatus.CLOSED] },
      OR: [
        ...(input.assignedDriverId ? [{ assignedDriverId: input.assignedDriverId }] : []),
        ...(input.assignedVehicleId ? [{ assignedVehicleId: input.assignedVehicleId }] : []),
      ],
    },
    select: {
      id: true, jobNumber: true, title: true, clientNameSnapshot: true, location: true, serviceDate: true, startTime: true, endTime: true,
      assignedDriverId: true, assignedVehicleId: true,
    },
  });
  const overlap = conflicts.find((other) => other.startTime && datedIntervalsOverlap(
    { date: input.jobDate, start: input.startTime, end: requestedEnd },
    { date: dayKey(other.serviceDate), start: other.startTime, end: openEnd(other.startTime, other.endTime) },
  ));
  if (overlap) {
    // Say exactly what clashes so the dispatcher can fix it (not just “conflict”).
    const resources: Array<'driver' | 'vehicle'> = [];
    if (input.assignedDriverId && overlap.assignedDriverId === input.assignedDriverId) resources.push('driver');
    if (input.assignedVehicleId && overlap.assignedVehicleId === input.assignedVehicleId) resources.push('vehicle');
    throw new AppError(409, 'SCHEDULE_CONFLICT', 'job.scheduleConflict', {
      resources,
      driverName: resources.includes('driver') ? driverName : null,
      unitNumber: resources.includes('vehicle') ? unitNumber : null,
      jobNumber: overlap.jobNumber,
      title: overlap.title,
      clientName: overlap.clientNameSnapshot,
      location: overlap.location,
      date: dayKey(overlap.serviceDate),
      startTime: overlap.startTime,
      endTime: overlap.endTime,
    });
  }
}

/** Statuses during which the driver's location is shared: from "On the way" until the job is done. */
const SHARING_JOB_DB_STATUSES = (['en_route', 'arrived', 'working', 'on_break'] as const).map((s) => JOB_STATUS_DB[s]);
const ACTIVE_JOB_DB_STATUSES = (['assigned', 'accepted', 'en_route', 'arrived', 'working', 'on_break'] as const).map((s) => JOB_STATUS_DB[s]);
/** The bits of a transaction client the release helpers use (prisma here is an extended client). */
type ReleaseTx = { job: Pick<typeof prisma.job, 'findFirst'>; driver: Pick<typeof prisma.driver, 'updateMany'>; truck: Pick<typeof prisma.truck, 'updateMany'> };

/** A driver taken off a job goes back to "available" unless another active job still holds them. */
async function releaseDriverIfIdle(tx: ReleaseTx, driverId: string, exceptJobId: string) {
  const other = await tx.job.findFirst({ where: { assignedDriverId: driverId, id: { not: exceptJobId }, status: { in: ACTIVE_JOB_DB_STATUSES }, deletedAt: null }, select: { id: true } });
  if (!other) await tx.driver.updateMany({ where: { id: driverId, status: 'assigned' }, data: { status: 'available' } });
}

/** Same for a truck taken off a job. */
async function releaseVehicleIfIdle(tx: ReleaseTx, vehicleId: string, exceptJobId: string) {
  const other = await tx.job.findFirst({ where: { assignedVehicleId: vehicleId, id: { not: exceptJobId }, status: { in: ACTIVE_JOB_DB_STATUSES }, deletedAt: null }, select: { id: true } });
  if (!other) await tx.truck.updateMany({ where: { id: vehicleId, status: 'ASSIGNED' }, data: { status: 'AVAILABLE' } });
}

operationsRouter.get('/jobs', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const role = req.principal!.veloceRole;
    if (role !== 'driver' && !req.principal!.abilities.has('dispatch') && !req.principal!.abilities.has('view_reports')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const own = role === 'driver' ? { assignedDriverId: req.principal!.driverId ?? '__none__' } : {};
    const status = typeof req.query.status === 'string' && req.query.status ? JOB_STATUS_DB[z.enum(['requested', 'scheduled', 'assigned', 'accepted', 'en_route', 'arrived', 'working', 'on_break', 'completed', 'approved', 'closed', 'cancelled']).parse(req.query.status)] : undefined;
    const [items, drivers, trucks] = await Promise.all([
      prisma.job.findMany({ where: { companyId, ...own, ...(status ? { status } : {}) }, include: { client: true }, orderBy: [{ serviceDate: 'desc' }, { startTime: 'asc' }], take: 500 }),
      prisma.driver.findMany({ where: { companyId }, select: { id: true, fullName: true, phoneE164: true, status: true } }),
       prisma.truck.findMany({ where: { companyId }, select: { id: true, unitNumber: true, plate: true, vehicleType: true, status: true, equipmentType: { select: { labelEn: true, labelFr: true } } } }),
    ]);
    const driverMap = new Map(drivers.map((d) => [d.id, d]));
    const truckMap = new Map(trucks.map((t) => [t.id, t]));
    res.json({
      items: items.map((job) => {
        const pubStatus = toPublicJobStatus(job.status);
        // Drivers may undo "completed" for 30 minutes (server clock); afterwards only the office can.
        const undoLeftMs = pubStatus === 'completed' && job.completedAt ? DRIVER_UNDO_WINDOW_MS - (Date.now() - job.completedAt.getTime()) : null;
        const driverUndoExpired = role === 'driver' && undoLeftMs !== null && undoLeftMs <= 0;
        return {
          ...job,
          status: pubStatus,
          nextDriverStatus: driverNextStatus(pubStatus),
          prevDriverStatus: driverUndoExpired ? null : driverPrevStatus(pubStatus),
          driverUndoMinutesLeft: undoLeftMs !== null && undoLeftMs > 0 ? Math.ceil(undoLeftMs / 60_000) : null,
          driverUndoExpired,
          assignedDriver: job.assignedDriverId ? (driverMap.get(job.assignedDriverId) ?? null) : null,
          assignedVehicle: job.assignedVehicleId ? (truckMap.get(job.assignedVehicleId) ?? null) : null,
          navigationUrl: mapsNavigationUrl(job.location ?? '', job.googleMapsUrl),
          lockVersion: job.lockVersion,
        };
      }),
    });
  } catch (error) { next(error); }
});

/** Rules-only parse of a pasted client message (same code the browser runs). Nothing is saved. */
operationsRouter.post('/jobs/parse-message', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const body = z.object({ text: z.string().max(20000), today: dateOnly.optional() }).parse(req.body);
    const companyId = req.tenant!.companyId;
    res.json(await parseForTenant(companyId, body.text, body.today));
  } catch (error) { next(error); }
});

/** The company's configured country + time zone (Settings → Region), falling back to platform defaults. */
async function companyRegion(companyId: string): Promise<{ country: string; timeZone: string }> {
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { country: true, timeZone: true } });
  return { country: company?.country || 'CA', timeZone: company?.timeZone || env.DEFAULT_TIMEZONE };
}

async function companyTimeZone(companyId: string): Promise<string> {
  return (await companyRegion(companyId)).timeZone;
}

async function parseForTenant(companyId: string, text: string, today?: string) {
  const [clients, timezone] = await Promise.all([
    prisma.client.findMany({ where: { companyId }, select: { id: true, name: true, aliases: true } }),
    companyTimeZone(companyId),
  ]);
  return parseDispatchMessage(text, {
    today: today ?? new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date()), timezone,
    clients: clients.map((c) => ({ id: c.id, name: c.name, aliases: Array.isArray(c.aliases) ? c.aliases.filter((a): a is string => typeof a === 'string') : [] })),
  });
}

const translationEnabled = env.TRANSLATION_ENABLED === 'true';
const translateClient = env.TRANSLATION_PROVIDER === 'mymemory'
  ? myMemoryClient(env.MYMEMORY_EMAIL)
  : env.LIBRETRANSLATE_URL ? libreTranslateClient(env.LIBRETRANSLATE_URL, env.LIBRETRANSLATE_API_KEY) : null;

/** Silent translation of a pasted message's free text into the site language (D-24). Never fails the caller. */
operationsRouter.post('/translate', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const body = z.object({ text: z.string().max(20000), locale: z.enum(['fr-CA', 'en-CA']) }).parse(req.body);
    const parsed = await parseForTenant(req.tenant!.companyId, body.text);
    res.json(await translateParsedMessage(body.text, parsed, body.locale, {
      enabled: translationEnabled, client: translateClient,
      log: (msg, meta) => console.warn(msg, { companyId: req.tenant!.companyId, ...meta }),
    }));
  } catch (error) { next(error); }
});

operationsRouter.post('/jobs', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const body = jobInput.parse(req.body);
    const companyId = req.tenant!.companyId;
    await assertResourcesAvailable(companyId, body);
    const client = await prisma.client.findFirst({ where: { id: body.clientId, companyId } });
    if (!client) throw new AppError(404, 'CLIENT_NOT_FOUND', 'client.notFound');
    const truckType = await resolvedTruckType(companyId, body.assignedVehicleId, body.truckType);
    const jobNumber = await nextCompactJobNumber(companyId, body.jobDate, body.clientReference, body.originalSms);
    const created = await prisma.$transaction(async (tx) => {
      // A driver chosen at creation = assigned straight away (no separate "Assign" click; truck optional).
      const initialStatus = body.assignedDriverId ? AssignmentStatus.ASSIGNED : AssignmentStatus.SCHEDULED;
      const resolvedTitle = body.title?.trim() || `${body.jobType} — ${client.name}`;
      const job = await tx.job.create({ data: {
        id: ulid(), companyId, jobNumber, title: resolvedTitle, projectName: resolvedTitle, clientId: body.clientId,
        clientNameSnapshot: client.name, jobType: body.jobType, serviceDate: new Date(`${body.jobDate}T00:00:00.000Z`),
        startTime: body.startTime, endTime: body.endTime ?? null, priority: body.priority, location: body.location,
        googleMapsUrl: body.googleMapsUrl, truckType, truckQuantity: body.truckQuantity,
        trucksRequested: body.truckQuantity, billingMethod: body.billingMethod, assignedDriverId: body.assignedDriverId,
        assignedVehicleId: body.assignedVehicleId, instructions: body.instructions, status: initialStatus,
        clientReference: body.clientReference || null, foremanName: body.foremanName || null, pickupLocation: body.pickupLocation || null,
        dumpLocation: body.dumpLocation || null, materialText: body.materialText || null, originalSms: body.originalSms || null,
        sourceMessageTranslated: body.originalSms ? body.sourceMessageTranslated || null : null, sourceLanguage: body.originalSms ? body.sourceLanguage || null : null,
        createdById: req.principal!.userId,
      } });
      await tx.jobStatusLog.create({ data: { id: ulid(), jobId: job.id, userId: req.principal!.userId, oldStatus: 'requested', newStatus: toPublicJobStatus(initialStatus), notes: 'Job created' } });
      if (body.assignedDriverId) await tx.driver.update({ where: { id: body.assignedDriverId }, data: { status: 'assigned' } });
      if (body.assignedVehicleId) await tx.truck.update({ where: { id: body.assignedVehicleId }, data: { status: 'ASSIGNED' } });
      return job;
    });
    await writeAudit({ req, action: 'JOB_CREATED', entityType: 'Job', entityId: created.id, newValue: created });
    if (created.assignedDriverId) {
      void notifyDriverById(companyId, created.assignedDriverId, {
        eventType: 'JOB_ASSIGNED',
        entityType: 'Job',
        entityId: created.id,
        title: `New Trip Assigned · ${created.jobNumber}`,
        body: `${created.title ?? created.jobType ?? 'Trip'} on ${body.jobDate} (${timeLabel(body.startTime, body.endTime)}) at ${body.location}.`,
        priority: 'high',
        category: 'dispatch',
        ...acceptJobActions(created.id),
      });
    }
    void notifyCompanyStaff(companyId, {
      excludeUserId: req.principal!.userId,
      eventType: 'JOB_CREATED',
      entityType: 'Job',
      entityId: created.id,
      title: `New Job Created · ${created.jobNumber}`,
      body: `${client.name} · ${body.jobDate} (${timeLabel(body.startTime, body.endTime)})`,
      priority: 'normal',
      category: 'dispatch',
    });
    // Email the job (with the client's pasted message) to the assigned driver.
    const driverEmail: JobEmailResult | null = created.assignedDriverId
      ? await emailJobToDriver(companyId, created.id).catch(() => ({ sent: false as const, reason: 'SEND_FAILED' as const }))
      : null;
    res.status(201).json({ ...created, status: toPublicJobStatus(created.status), driverEmail });
  } catch (error) { next(error); }
});

operationsRouter.patch('/jobs/:id', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const body = jobInput.partial().extend({ lockVersion: z.number().int().min(0), overrideReason: z.string().min(3).max(1000).nullable().optional() }).parse(req.body);
    const companyId = req.tenant!.companyId;
    const current = await prisma.job.findFirst({ where: { id: jobId, companyId } });
    if (!current) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    if (current.lockVersion !== body.lockVersion) throw new AppError(409, 'STALE_JOB', 'job.staleVersion');
    const currentStatus = toPublicJobStatus(current.status);
    if (assignmentsLocked(currentStatus) && (body.assignedDriverId !== undefined || body.assignedVehicleId !== undefined)) {
      if (!req.principal!.abilities.has('override_locked_jobs') || !body.overrideReason?.trim()) throw new AppError(409, 'ASSIGNMENT_LOCKED', 'job.assignmentLocked');
    }
    const jobDate = body.jobDate ?? current.serviceDate.toISOString().slice(0, 10);
    const startTime = body.startTime ?? current.startTime;
    const endTime = body.endTime === undefined ? current.endTime : body.endTime;
    if (!startTime) throw new AppError(400, 'JOB_TIME_REQUIRED', 'job.timeRequired');
    await assertResourcesAvailable(companyId, { jobId, jobDate, startTime, endTime, assignedDriverId: body.assignedDriverId === undefined ? current.assignedDriverId : body.assignedDriverId, assignedVehicleId: body.assignedVehicleId === undefined ? current.assignedVehicleId : body.assignedVehicleId });
    const effectiveVehicleId = body.assignedVehicleId === undefined ? current.assignedVehicleId : body.assignedVehicleId;
    const truckType = await resolvedTruckType(companyId, effectiveVehicleId, body.truckType ?? current.truckType);
    const { lockVersion: _lockVersion, overrideReason, jobDate: _jobDate, title: rawTitle, ...patch } = body;
    const titlePatch = rawTitle !== undefined
      ? (() => {
          const resolved = rawTitle?.trim() || `${body.jobType ?? current.jobType ?? 'Job'} — ${current.clientNameSnapshot ?? 'Client'}`;
          return { title: resolved, projectName: resolved };
        })()
      : {};
    const effectiveDriverId = body.assignedDriverId === undefined ? current.assignedDriverId : body.assignedDriverId;
    const nextStatus = autoAssignStatus(currentStatus, effectiveDriverId);
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.job.updateMany({
        where: { id: jobId, companyId, lockVersion: body.lockVersion },
        data: {
          ...patch, truckType, ...titlePatch, ...(body.jobDate ? { serviceDate: new Date(`${body.jobDate}T00:00:00.000Z`) } : {}),
          ...(nextStatus ? { status: JOB_STATUS_DB[nextStatus] } : {}),
          lockVersion: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw new AppError(409, 'STALE_JOB', 'job.staleVersion');
      if (nextStatus) {
        await tx.jobStatusLog.create({ data: { id: ulid(), jobId, userId: req.principal!.userId, oldStatus: currentStatus, newStatus: nextStatus, notes: nextStatus === 'assigned' ? 'Assigned automatically (driver set)' : 'Driver removed' } });
      }
      if (effectiveDriverId && effectiveDriverId !== current.assignedDriverId) {
        await tx.driver.update({ where: { id: effectiveDriverId }, data: { status: 'assigned' } });
      }
      const effectiveVehicle = body.assignedVehicleId === undefined ? current.assignedVehicleId : body.assignedVehicleId;
      if (effectiveVehicle && effectiveVehicle !== current.assignedVehicleId) {
        await tx.truck.update({ where: { id: effectiveVehicle }, data: { status: 'ASSIGNED' } });
      }
      if (current.assignedDriverId && current.assignedDriverId !== effectiveDriverId) await releaseDriverIfIdle(tx, current.assignedDriverId, jobId);
      if (current.assignedVehicleId && current.assignedVehicleId !== effectiveVehicle) await releaseVehicleIfIdle(tx, current.assignedVehicleId, jobId);
      return tx.job.findUniqueOrThrow({ where: { id: jobId } });
    });
    await writeAudit({ req, action: overrideReason ? 'JOB_OVERRIDE_UPDATED' : 'JOB_UPDATED', entityType: 'Job', entityId: jobId, previousValue: current, newValue: result, reason: overrideReason });
    // A different driver now has the job: email it to them (with the client's message).
    const driverEmail: JobEmailResult | null = result.assignedDriverId && result.assignedDriverId !== current.assignedDriverId
      ? await emailJobToDriver(companyId, result.id, { reassigned: Boolean(current.assignedDriverId) }).catch(() => ({ sent: false as const, reason: 'SEND_FAILED' as const }))
      : null;
    if (result.assignedDriverId) {
      void notifyDriverById(companyId, result.assignedDriverId, {
        eventType: 'JOB_UPDATED',
        entityType: 'Job',
        entityId: result.id,
        ...(result.assignedDriverId !== current.assignedDriverId && toPublicJobStatus(result.status) === 'assigned'
          ? { eventType: 'JOB_ASSIGNED', title: `New Trip Assigned · ${result.jobNumber}`, ...acceptJobActions(result.id) }
          : { title: `Trip Updated · ${result.jobNumber}` }),
        body: `Schedule or details updated for ${result.title ?? result.jobNumber} (${result.serviceDate.toISOString().slice(0, 10)} ${timeLabel(result.startTime, result.endTime)}).`,
        priority: 'high',
        category: 'dispatch',
      });
    }
    res.json({ ...result, status: toPublicJobStatus(result.status), driverEmail });
  } catch (error) { next(error); }
});

/** Send (again) the job email — details + client message — to the assigned driver. */
operationsRouter.post('/jobs/:id/email-driver', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const result = await emailJobToDriver(req.tenant!.companyId, jobId);
    if (!result.sent && result.reason === 'NOT_FOUND') throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    await writeAudit({ req, action: 'JOB_EMAILED_TO_DRIVER', entityType: 'Job', entityId: jobId, newValue: result });
    res.json(result);
  } catch (error) { next(error); }
});

/**
 * Give the job to another driver (e.g. the first one said they can't do it). Allowed until the
 * driver starts driving (scheduled / assigned / accepted). The job is assigned to the new driver,
 * the previous driver (and truck, if changed) is freed, and the new driver is notified and emailed.
 */
operationsRouter.post('/jobs/:id/reassign', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const body = z.object({
      driverId: id,
      vehicleId: id.nullable().optional(),
      reason: z.string().trim().max(500).nullable().optional(),
      lockVersion: z.number().int().min(0),
    }).parse(req.body);
    const companyId = req.tenant!.companyId;
    const current = await prisma.job.findFirst({ where: { id: jobId, companyId, deletedAt: null } });
    if (!current) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    if (current.lockVersion !== body.lockVersion) throw new AppError(409, 'STALE_JOB', 'job.staleVersion');
    const from = toPublicJobStatus(current.status);
    if (!canReassign(from)) throw new AppError(409, 'REASSIGN_NOT_ALLOWED', 'job.reassignNotAllowed', { status: from });
    if (body.driverId === current.assignedDriverId) throw new AppError(400, 'SAME_DRIVER', 'job.sameDriver');
    if (!current.startTime) throw new AppError(400, 'JOB_TIME_REQUIRED', 'job.timeRequired');
    const vehicleId = body.vehicleId === undefined ? current.assignedVehicleId : body.vehicleId;
    const jobDate = current.serviceDate.toISOString().slice(0, 10);
    await assertResourcesAvailable(companyId, { jobId, jobDate, startTime: current.startTime, endTime: current.endTime, assignedDriverId: body.driverId, assignedVehicleId: vehicleId });
    const truckType = vehicleId !== current.assignedVehicleId ? await resolvedTruckType(companyId, vehicleId, current.truckType) : current.truckType;
    const drivers = await prisma.driver.findMany({ where: { companyId, id: { in: [body.driverId, ...(current.assignedDriverId ? [current.assignedDriverId] : [])] } }, select: { id: true, fullName: true } });
    const nameOf = (driverId: string | null) => drivers.find((d) => d.id === driverId)?.fullName ?? '—';
    const note = `Reassigned from ${nameOf(current.assignedDriverId)} to ${nameOf(body.driverId)}${body.reason ? `: ${body.reason}` : ''}`;

    const result = await prisma.$transaction(async (tx) => {
      const count = await tx.job.updateMany({
        where: { id: jobId, companyId, lockVersion: body.lockVersion },
        data: {
          assignedDriverId: body.driverId, assignedVehicleId: vehicleId, truckType, status: JOB_STATUS_DB.assigned,
          enRouteAt: null, arrivedAt: null, workStartedAt: null, travelHours: null, workHours: null, breakHours: null,
          lockVersion: { increment: 1 },
        },
      });
      if (count.count !== 1) throw new AppError(409, 'STALE_JOB', 'job.staleVersion');
      await tx.jobStatusLog.create({ data: { id: ulid(), jobId, userId: req.principal!.userId, oldStatus: from, newStatus: 'assigned', notes: note } });
      await tx.driver.update({ where: { id: body.driverId }, data: { status: 'assigned' } });
      if (vehicleId) await tx.truck.update({ where: { id: vehicleId }, data: { status: 'ASSIGNED' } });
      if (current.assignedDriverId) await releaseDriverIfIdle(tx, current.assignedDriverId, jobId);
      if (current.assignedVehicleId && current.assignedVehicleId !== vehicleId) await releaseVehicleIfIdle(tx, current.assignedVehicleId, jobId);
      return tx.job.findUniqueOrThrow({ where: { id: jobId } });
    });
    await writeAudit({ req, action: 'JOB_REASSIGNED', entityType: 'Job', entityId: jobId, previousValue: { assignedDriverId: current.assignedDriverId, assignedVehicleId: current.assignedVehicleId, status: from }, newValue: { assignedDriverId: result.assignedDriverId, assignedVehicleId: result.assignedVehicleId, status: 'assigned' }, reason: body.reason ?? undefined });

    const driverEmail: JobEmailResult = await emailJobToDriver(companyId, jobId, { reassigned: true }).catch(() => ({ sent: false as const, reason: 'SEND_FAILED' as const }));
    void notifyDriverById(companyId, body.driverId, {
      eventType: 'JOB_ASSIGNED', entityType: 'Job', entityId: jobId,
      title: `New Trip Assigned · ${result.jobNumber}`,
      body: `${result.title ?? result.jobType ?? 'Trip'} on ${jobDate} (${timeLabel(result.startTime, result.endTime)}) at ${result.location ?? ''}.`,
      priority: 'high', category: 'dispatch',
      ...acceptJobActions(jobId),
    });
    if (current.assignedDriverId) {
      void notifyDriverById(companyId, current.assignedDriverId, {
        eventType: 'JOB_UPDATED', entityType: 'Job', entityId: jobId,
        title: `Trip Reassigned · ${result.jobNumber}`,
        body: `${result.title ?? result.jobNumber} (${jobDate}) has been given to another driver.`,
        priority: 'normal', category: 'dispatch',
      });
    }
    res.json({ ...result, status: toPublicJobStatus(result.status), driverEmail });
  } catch (error) { next(error); }
});

operationsRouter.post('/jobs/:id/status', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const body = z.object({ status: z.enum(['requested', 'scheduled', 'assigned', 'accepted', 'en_route', 'arrived', 'working', 'on_break', 'completed', 'approved', 'closed', 'cancelled']), note: z.string().max(1000).nullable().optional(), overrideReason: z.string().max(1000).nullable().optional(), lockVersion: z.number().int().min(0).optional() }).parse(req.body);
    const current = await prisma.job.findFirst({ where: { id: jobId, companyId: req.tenant!.companyId } });
    if (!current) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    // Accepting twice (app + notification) is harmless: answer with the job as it is.
    if (body.status === 'accepted' && toPublicJobStatus(current.status) === 'accepted' && req.principal!.veloceRole === 'driver' && current.assignedDriverId === req.principal!.driverId) {
      res.json({ ...current, status: 'accepted', alreadyAccepted: true });
      return;
    }
    const lockVersion = body.lockVersion ?? current.lockVersion;
    if (current.lockVersion !== lockVersion) throw new AppError(409, 'STALE_JOB', 'job.staleVersion');
    const from = toPublicJobStatus(current.status);
    if (from === 'completed' && body.status === 'approved') {
      throw new AppError(409, 'ALREADY_COMPLETED', 'job.alreadyCompleted');
    }
    const actor = actorFor(req.principal!.veloceRole, from);
    if (actor === 'driver' && current.assignedDriverId !== req.principal!.driverId) throw new AppError(403, 'JOB_NOT_ASSIGNED', 'job.notAssigned');
    // A driver can undo "completed" only within 30 minutes; after that only an admin / dispatcher can.
    if (req.principal!.veloceRole === 'driver' && from === 'completed' && body.status !== 'completed') {
      const completedAt = current.completedAt?.getTime() ?? 0;
      if (Date.now() - completedAt > DRIVER_UNDO_WINDOW_MS) {
        throw new AppError(409, 'UNDO_WINDOW_EXPIRED', 'job.undoWindowExpired', { minutes: DRIVER_UNDO_WINDOW_MS / 60_000 });
      }
    }
    const result = transitionJob(from, body.status, actor, body.overrideReason);
    if (!result.ok) throw new AppError(409, result.code, 'job.invalidTransition', { nextAllowed: result.nextAllowed, driverNextStatus: actor === 'driver' ? driverNextStatus(from) : null });
    const now = new Date();
    const runtime: Prisma.JobUpdateInput = {};
    if (body.status === 'assigned' && ['accepted', 'en_route', 'arrived', 'working'].includes(from)) {
      runtime.enRouteAt = null;
      runtime.arrivedAt = null;
      runtime.workStartedAt = null;
      runtime.travelHours = null;
      runtime.workHours = null;
      runtime.breakHours = null;
    } else if (body.status === 'en_route') {
      if (['arrived', 'working'].includes(from)) {
        runtime.arrivedAt = null;
        runtime.workStartedAt = null;
        runtime.travelHours = null;
        runtime.workHours = null;
      } else {
        runtime.enRouteAt = now;
      }
    } else if (body.status === 'arrived') {
      runtime.arrivedAt = now;
      if (current.enRouteAt) runtime.travelHours = ((now.getTime() - current.enRouteAt.getTime()) / 3_600_000).toFixed(2);
    } else if (body.status === 'working') {
      if (from === 'completed') {
        runtime.completedAt = null;
        runtime.workHours = null;
        runtime.breakHours = null;
      } else if (from !== 'on_break') {
        runtime.workStartedAt = now;
        if (!current.arrivedAt) {
          runtime.arrivedAt = now;
          if (current.enRouteAt) runtime.travelHours = ((now.getTime() - current.enRouteAt.getTime()) / 3_600_000).toFixed(2);
        }
      }
    } else if (body.status === 'completed') {
      runtime.completedAt = now;
      if (current.workStartedAt) {
        const statusLogs = await prisma.jobStatusLog.findMany({ where: { jobId }, orderBy: { createdAt: 'asc' }, select: { newStatus: true, createdAt: true } });
        let breakStartedAt: Date | null = null;
        let breakMs = 0;
        for (const log of statusLogs) {
          if (log.newStatus === 'on_break') breakStartedAt = log.createdAt;
          if (log.newStatus === 'working' && breakStartedAt) {
            breakMs += Math.max(0, log.createdAt.getTime() - breakStartedAt.getTime());
            breakStartedAt = null;
          }
        }
        const grossMs = Math.max(0, now.getTime() - current.workStartedAt.getTime());
        runtime.breakHours = (breakMs / 3_600_000).toFixed(2);
        runtime.workHours = (Math.max(0, grossMs - breakMs) / 3_600_000).toFixed(2);
      }
    }
    const updated = await prisma.$transaction(async (tx) => {
      const count = await tx.job.updateMany({ where: { id: jobId, companyId: req.tenant!.companyId, lockVersion }, data: { status: JOB_STATUS_DB[body.status], ...runtime, lockVersion: { increment: 1 } } });
      if (count.count !== 1) throw new AppError(409, 'STALE_JOB', 'job.staleVersion');
      await tx.jobStatusLog.create({ data: { id: ulid(), jobId, userId: req.principal!.userId, oldStatus: from, newStatus: body.status, notes: result.override ? `${body.overrideReason}: ${body.note ?? ''}` : body.note } });
      if (['completed', 'closed', 'cancelled'].includes(body.status)) {
        if (current.assignedDriverId) await tx.driver.update({ where: { id: current.assignedDriverId }, data: { status: 'available' } });
        if (current.assignedVehicleId) await tx.truck.update({ where: { id: current.assignedVehicleId }, data: { status: 'AVAILABLE' } });
      }
      return tx.job.findUniqueOrThrow({ where: { id: jobId } });
    });
    await writeAudit({ req, action: result.override ? 'JOB_STATUS_OVERRIDE' : 'JOB_STATUS_CHANGED', entityType: 'Job', entityId: jobId, previousValue: { status: from }, newValue: { status: body.status }, reason: body.overrideReason ?? body.note });
    await createNotification({
      companyId: req.tenant!.companyId,
      userId: req.principal!.userId,
      eventType: 'JOB_STATUS_CHANGED',
      entityType: 'Job',
      entityId: jobId,
      payload: {
        title: `${current.jobNumber} → ${body.status.replace('_', ' ').toUpperCase()}`,
        body: body.note?.trim() || `Status changed from ${from} to ${body.status}.`,
        priority: body.status === 'cancelled' ? 'urgent' : 'normal',
        category: 'dispatch',
        jobNumber: current.jobNumber,
        from,
        to: body.status,
        note: body.note ?? null,
      },
    });
    if (body.status === 'accepted' && actor === 'driver') {
      const driverName = current.assignedDriverId
        ? (await prisma.driver.findFirst({ where: { id: current.assignedDriverId }, select: { fullName: true } }))?.fullName ?? 'Driver'
        : 'Driver';
      void notifyCompanyStaff(req.tenant!.companyId, {
        eventType: 'JOB_ACCEPTED',
        entityType: 'Job',
        entityId: jobId,
        title: `Job accepted · ${current.jobNumber}`,
        body: `${driverName} accepted ${current.title ?? current.jobNumber}.`,
        priority: 'normal',
        category: 'dispatch',
      });
    }
    if (body.status === 'cancelled' && current.assignedDriverId) {
      void notifyDriverById(req.tenant!.companyId, current.assignedDriverId, {
        eventType: 'JOB_CANCELLED',
        entityType: 'Job',
        entityId: jobId,
        title: `Trip Cancelled · ${current.jobNumber}`,
        body: body.note?.trim() || `Trip ${current.jobNumber} has been cancelled by dispatch.`,
        priority: 'urgent',
        category: 'dispatch',
      });
    }
    if (actor === 'driver') {
      void notifyCompanyStaff(req.tenant!.companyId, {
        excludeUserId: req.principal!.userId,
        eventType: 'JOB_STATUS_CHANGED',
        entityType: 'Job',
        entityId: jobId,
        title: `Driver Update · ${current.jobNumber} (${body.status.replace('_', ' ').toUpperCase()})`,
        body: `${current.title ?? current.jobNumber} moved from ${from} to ${body.status}${body.note ? ` — "${body.note}"` : ''}.`,
        priority: body.status === 'completed' ? 'high' : 'normal',
        category: 'dispatch',
      });
    }
    // Completed: create / fill the job's billing row from the dispatch details (never blocks the status change).
    // Undo of "completed" (driver Undo, or dispatch reopening): the same billing row is updated, never duplicated.
    const reopened = from === 'completed' && body.status !== 'completed' && !['approved', 'closed', 'cancelled'].includes(body.status);
    const billSync = body.status === 'completed'
      ? await syncJobBillOnCompletion(req.tenant!.companyId, jobId, req.principal!.userId).catch((e) => { req.log?.warn?.({ err: e }, 'job bill auto-fill failed'); return null; })
      : reopened
        ? await syncJobBillOnReopen(req.tenant!.companyId, jobId, req.principal!.userId).catch((e) => { req.log?.warn?.({ err: e }, 'job bill reopen sync failed'); return null; })
        : null;
    res.json({ ...updated, status: body.status, nextStatus: driverNextStatus(body.status), prevStatus: driverPrevStatus(body.status), billSync });
  } catch (error) { next(error); }
});

operationsRouter.get('/jobs/:id/timeline', requireAuth, requireTenant, async (req, res, next) => {
  try { const jobId = id.parse(req.params.id); const job = await prisma.job.findFirst({ where: { id: jobId, companyId: req.tenant!.companyId } }); if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound'); if (req.principal!.veloceRole === 'driver' && job.assignedDriverId !== req.principal!.driverId) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden'); res.json({ items: await prisma.jobStatusLog.findMany({ where: { jobId }, orderBy: { createdAt: 'asc' } }) }); } catch (error) { next(error); }
});

operationsRouter.get('/jobs/:id/details', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const jobId = id.parse(req.params.id);
    const job = await prisma.job.findFirst({
      where: { id: jobId, companyId },
      include: { client: { select: { id: true, name: true, phone: true, email: true } } },
    });
    if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    if (req.principal!.veloceRole === 'driver' && job.assignedDriverId !== req.principal!.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }

    const pubStatus = toPublicJobStatus(job.status);
    const isFinished = ['completed', 'approved', 'closed', 'cancelled'].includes(pubStatus);

    const [logs, driver, vehicle, bills, latestPing] = await Promise.all([
      prisma.jobStatusLog.findMany({ where: { jobId }, orderBy: { createdAt: 'asc' } }),
      job.assignedDriverId
        ? prisma.driver.findFirst({ where: { id: job.assignedDriverId, companyId }, select: { id: true, fullName: true, phoneE164: true, status: true } })
        : Promise.resolve(null),
      job.assignedVehicleId
        ? prisma.truck.findFirst({ where: { id: job.assignedVehicleId, companyId }, select: { id: true, unitNumber: true, plate: true, status: true } })
        : Promise.resolve(null),
      prisma.billReceipt.findMany({
        where: { companyId, jobId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, receiptCategory: true, billType: true, billNumber: true, billDate: true, vendor: true, amount: true, litres: true, filePath: true },
      }),
      !isFinished && job.assignedDriverId
        ? prisma.gpsLocation.findFirst({
            where: { companyId, driverId: job.assignedDriverId },
            orderBy: { serverAt: 'desc' },
          })
        : Promise.resolve(null),
    ]);

    const userIds = Array.from(new Set(logs.map((l) => l.userId).filter((u): u is string => Boolean(u))));
    const actors = userIds.length > 0
      ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true, email: true } })
      : [];
    const actorMap = new Map(actors.map((a) => [a.id, a]));

    const liveLocation = !isFinished && latestPing
      ? {
          latitude: Number(latestPing.latitude),
          longitude: Number(latestPing.longitude),
          accuracyM: latestPing.accuracyM != null ? Number(latestPing.accuracyM) : null,
          updatedAt: latestPing.serverAt.toISOString(),
          isOnline: Date.now() - latestPing.serverAt.getTime() < 120_000,
          googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${Number(latestPing.latitude)},${Number(latestPing.longitude)}`,
        }
      : null;

    res.json({
      job: {
        ...job,
        status: pubStatus,
        destinationCoords: coordinatesFromGoogleMapsUrl(job.googleMapsUrl),
        navigationUrl: mapsNavigationUrl(job.location ?? '', job.googleMapsUrl),
      },
      driver,
      vehicle,
      liveLocation,
      timeline: logs.map((l) => ({
        id: l.id,
        oldStatus: l.oldStatus,
        newStatus: l.newStatus,
        notes: l.notes,
        createdAt: l.createdAt,
        actorName: l.userId ? (actorMap.get(l.userId)?.displayName ?? actorMap.get(l.userId)?.email ?? null) : null,
      })),
      bills,
    });
  } catch (error) { next(error); }
});

// ── Job recycle bin: soft delete, restore, permanent delete (auto purge after 30 days) ──
operationsRouter.delete('/jobs/:id', requireAuth, requireTenant, requireAbility('delete_jobs'), async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const reason = z.string().trim().max(1000).optional().parse(req.body?.reason) || null;
    const job = await prisma.job.findFirst({ where: { id: jobId, companyId: req.tenant!.companyId } });
    if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    await prisma.job.update({ where: { id: jobId }, data: { deletedAt: new Date(), deletedById: req.principal!.userId ?? null, deleteReason: reason } });
    await writeAudit({ req, action: 'JOB_MOVED_TO_RECYCLE_BIN', entityType: 'Job', entityId: jobId, previousValue: job, reason: reason ?? undefined });
    res.status(204).end();
  } catch (error) { next(error); }
});

operationsRouter.get('/jobs-recycle-bin', requireAuth, requireTenant, requireAbility('delete_jobs'), async (req, res, next) => {
  try {
    const items = await prisma.job.findMany({
      where: { companyId: req.tenant!.companyId, deletedAt: { not: null, gte: recycleCutoff() } },
      include: { client: true },
      orderBy: { deletedAt: 'desc' },
      take: 500,
    });
    res.json({
      retentionDays: JOB_RECYCLE_RETENTION_DAYS,
      items: items.map((job) => ({ ...job, status: toPublicJobStatus(job.status), daysLeft: recycleDaysLeft(job.deletedAt!) })),
    });
  } catch (error) { next(error); }
});

operationsRouter.post('/jobs/:id/restore', requireAuth, requireTenant, requireAbility('delete_jobs'), async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const job = await prisma.job.findFirst({ where: { id: jobId, companyId: req.tenant!.companyId, deletedAt: { not: null } } });
    if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    const restored = await prisma.job.update({ where: { id: jobId }, data: { deletedAt: null, deletedById: null, deleteReason: null } });
    await writeAudit({ req, action: 'JOB_RESTORED', entityType: 'Job', entityId: jobId, newValue: restored });
    res.json({ ...restored, status: toPublicJobStatus(restored.status) });
  } catch (error) { next(error); }
});

operationsRouter.delete('/jobs/:id/permanent', requireAuth, requireTenant, requireAbility('delete_jobs'), async (req, res, next) => {
  try {
    const jobId = id.parse(req.params.id);
    const job = await prisma.job.findFirst({ where: { id: jobId, companyId: req.tenant!.companyId, deletedAt: { not: null } } });
    if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'job.notFound');
    await prisma.job.delete({ where: { id: jobId } });
    await writeAudit({ req, action: 'JOB_DELETED_PERMANENTLY', entityType: 'Job', entityId: jobId, previousValue: job });
    res.status(204).end();
  } catch (error) { next(error); }
});

operationsRouter.get('/dispatch-board', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try { const items = await prisma.job.findMany({ where: { companyId: req.tenant!.companyId, status: { notIn: [AssignmentStatus.CLOSED, AssignmentStatus.CANCELLED] } }, include: { client: true }, orderBy: [{ priority: 'desc' }, { serviceDate: 'asc' }, { startTime: 'asc' }] }); res.json({ items: items.map((job) => ({ ...job, status: toPublicJobStatus(job.status) })) }); } catch (error) { next(error); }
});

operationsRouter.get('/weekly-timesheets', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const ownDriverId = req.principal!.veloceRole === 'driver' ? req.principal!.driverId : null;
    if (req.principal!.veloceRole === 'driver' && !ownDriverId) throw new AppError(403, 'DRIVER_PROFILE_REQUIRED', 'driver.profileRequired');
    if (!ownDriverId && !req.principal!.abilities.has('approve_timesheets')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const driverId = ownDriverId ?? (typeof req.query.driverId === 'string' ? req.query.driverId : undefined);
    const weekStart = typeof req.query.weekStart === 'string' ? new Date(`${dateOnly.parse(req.query.weekStart)}T00:00:00.000Z`) : undefined;
    const items = await prisma.timesheet.findMany({
      where: { companyId, ...(driverId ? { driverId } : {}), ...(weekStart ? { weekStart } : {}) },
      include: { days: { orderBy: { date: 'asc' } }, driver: true }, orderBy: { weekStart: 'desc' }, take: 100,
    });
    const proofs = await prisma.document.findMany({
      where: { companyId, timesheetId: { in: items.map((item) => item.id) }, documentType: 'TIMESHEET_PROOF' },
      select: { id: true, timesheetId: true, originalName: true, mimeType: true, uploadedAt: true },
      orderBy: { uploadedAt: 'desc' },
    });
    res.json({ items: items.map((item) => ({ ...item, proofDocuments: proofs.filter((proof) => proof.timesheetId === item.id) })) });
  } catch (error) { next(error); }
});

const buildWeekInput = z.object({ driverId: id.optional(), date: dateOnly.optional() });
operationsRouter.post('/weekly-timesheets/build', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const input = buildWeekInput.parse(req.body);
    const companyId = req.tenant!.companyId;
    const driverId = req.principal!.veloceRole === 'driver' ? req.principal!.driverId : input.driverId;
    if (!driverId) throw new AppError(400, 'DRIVER_REQUIRED', 'timesheet.driverRequired');
    if (req.principal!.veloceRole !== 'driver' && !req.principal!.abilities.has('approve_timesheets')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const driver = await prisma.driver.findFirst({ where: { id: driverId, companyId } });
    if (!driver) throw new AppError(404, 'DRIVER_NOT_FOUND', 'driver.notFound');
    const setting = await prisma.appSetting.findFirst({ where: { companyId, key: 'weekly_start_day' } });
    const configured = typeof setting?.value === 'number' ? setting.value : 1;
    const reference = input.date ?? new Date().toISOString().slice(0, 10);
    const startKey = weekStartFor(reference, configured);
    const timeZone = await companyTimeZone(companyId);
    const start = new Date(`${startKey}T00:00:00.000Z`);
    const end = addUtcDays(start, 6);
    const sheet = await prisma.$transaction(async (tx) => {
      const weekly = await tx.timesheet.upsert({
        where: { driverId_weekStart: { driverId, weekStart: start } },
        create: { id: ulid(), companyId, driverId, weekStart: start, weekEnd: end, timeZone, status: 'draft' },
        update: { weekEnd: end },
      });
      // Once submitted (or further), the driver's numbers are frozen: syncing never rewrites them.
      const recompute = weekly.status.toLowerCase() === 'draft';
      const jobs = await tx.job.findMany({ where: { companyId, assignedDriverId: driverId, serviceDate: { gte: start, lte: end }, status: { in: [AssignmentStatus.COMPLETED, AssignmentStatus.APPROVED, AssignmentStatus.CLOSED] } } });
      const existingDays = await tx.timesheetDay.findMany({ where: { timesheetId: weekly.id }, select: { date: true, manuallyEdited: true } });
      const handEdited = new Set(existingDays.filter((d) => d.manuallyEdited).map((d) => dayKey(d.date)));
      const existing = new Set(existingDays.map((d) => dayKey(d.date)));
      for (let offset = 0; offset < 7; offset += 1) {
        const date = addUtcDays(start, offset);
        if (existing.has(dayKey(date)) && (!recompute || handEdited.has(dayKey(date)))) continue; // keep typed hours
        const { netWorkSec, travelSec } = jobHoursForDay(jobs, date);
        await tx.timesheetDay.upsert({
          where: { timesheetId_date: { timesheetId: weekly.id, date } },
          create: { id: ulid(), timesheetId: weekly.id, date, dayName: date.toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' }), netWorkSec, travelSec, totalPaidSec: netWorkSec },
          update: { netWorkSec, travelSec, totalPaidSec: netWorkSec },
        });
      }
      const days = await tx.timesheetDay.findMany({ where: { timesheetId: weekly.id } });
      return tx.timesheet.update({ where: { id: weekly.id }, data: { totalNetWorkSec: days.reduce((sum, line) => sum + line.netWorkSec, 0), totalTravelSec: days.reduce((sum, line) => sum + line.travelSec, 0), totalPaidSec: days.reduce((sum, line) => sum + line.totalPaidSec, 0) }, include: { days: { orderBy: { date: 'asc' } } } });
    });
    res.status(201).json(sheet);
  } catch (error) { next(error); }
});

const dayLineInput = z.union([
  z.object({ startTime: timeOnly, endTime: timeOnly, breakMinutes: z.number().int().min(0).max(24 * 60), travelHours: z.number().min(0).max(24).default(0), observations: z.string().max(2000).nullable().optional() }),
  /** Day off: no hours that day. */
  z.object({ dayOff: z.literal(true), observations: z.string().max(2000).nullable().optional() }),
  /** Undo a manual edit: go back to the hours of the completed jobs that day. */
  z.object({ useJobHours: z.literal(true) }),
]);

/** Work + travel seconds of the completed jobs on one day. */
function jobHoursForDay(jobs: ReadonlyArray<{ serviceDate: Date; workHours: Prisma.Decimal | null; travelHours: Prisma.Decimal | null }>, date: Date) {
  const jobsForDay = jobs.filter((job) => dayKey(job.serviceDate) === dayKey(date));
  return {
    netWorkSec: Math.round(jobsForDay.reduce((sum, job) => sum + Number(job.workHours ?? 0), 0) * 3600),
    travelSec: Math.round(jobsForDay.reduce((sum, job) => sum + Number(job.travelHours ?? 0), 0) * 3600),
  };
}
operationsRouter.patch('/weekly-timesheets/:sheetId/lines/:lineId', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const sheetId = id.parse(req.params.sheetId); const lineId = id.parse(req.params.lineId); const body = dayLineInput.parse(req.body);
    const sheet = await prisma.timesheet.findFirst({ where: { id: sheetId, companyId: req.tenant!.companyId } });
    if (!sheet) throw new AppError(404, 'TIMESHEET_NOT_FOUND', 'timesheet.notFound');
    const status = sheet.status.toLowerCase() as WeeklyTimesheetStatus;
    const isOwner = req.principal!.veloceRole === 'driver' && sheet.driverId === req.principal!.driverId;
    if (isOwner && !weeklyEditableByDriver(status)) throw new AppError(409, 'TIMESHEET_LOCKED', 'timesheet.locked');
    if (!isOwner && !req.principal!.abilities.has('approve_timesheets')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    // The line must belong to this (tenant-checked) timesheet.
    const existingLine = await prisma.timesheetDay.findFirst({ where: { id: lineId, timesheetId: sheetId } });
    if (!existingLine) throw new AppError(404, 'TIMESHEET_LINE_NOT_FOUND', 'timesheet.lineNotFound');
    let data: Prisma.TimesheetDayUpdateInput;
    if ('useJobHours' in body) {
      const jobs = await prisma.job.findMany({ where: { companyId: req.tenant!.companyId, assignedDriverId: sheet.driverId, serviceDate: existingLine.date, status: { in: [AssignmentStatus.COMPLETED, AssignmentStatus.APPROVED, AssignmentStatus.CLOSED] } } });
      const { netWorkSec, travelSec } = jobHoursForDay(jobs, existingLine.date);
      data = { firstStart: null, lastFinish: null, breakSec: 0, netWorkSec, travelSec, totalPaidSec: netWorkSec, manuallyEdited: false };
    } else if ('dayOff' in body) {
      data = { firstStart: null, lastFinish: null, breakSec: 0, netWorkSec: 0, travelSec: 0, totalPaidSec: 0, observations: body.observations ?? existingLine.observations, manuallyEdited: true };
    } else {
      const netWorkSec = workSeconds(body.startTime, body.endTime, body.breakMinutes);
      const travelSec = Math.round(body.travelHours * 3600);
      data = { firstStart: body.startTime, lastFinish: body.endTime, breakSec: body.breakMinutes * 60, netWorkSec, travelSec, totalPaidSec: netWorkSec, observations: body.observations, manuallyEdited: true };
    }
    const line = await prisma.timesheetDay.update({ where: { id: existingLine.id }, data });
    const days = await prisma.timesheetDay.findMany({ where: { timesheetId: sheetId } });
    await prisma.timesheet.update({ where: { id: sheetId }, data: { totalNetWorkSec: days.reduce((sum, item) => sum + item.netWorkSec, 0), totalTravelSec: days.reduce((sum, item) => sum + item.travelSec, 0), totalPaidSec: days.reduce((sum, item) => sum + item.totalPaidSec, 0), version: { increment: 1 } } });
    res.json(line);
  } catch (error) { next(error); }
});

operationsRouter.post('/weekly-timesheets/:id/proof', requireAuth, requireTenant, uploadFile.single('file'), async (req, res, next) => {
  try {
    const sheetId = id.parse(req.params.id);
    const companyId = req.tenant!.companyId;
    const sheet = await prisma.timesheet.findFirst({ where: { id: sheetId, companyId } });
    if (!sheet) throw new AppError(404, 'TIMESHEET_NOT_FOUND', 'timesheet.notFound');
    const isOwner = req.principal!.veloceRole === 'driver' && sheet.driverId === req.principal!.driverId;
    if (!isOwner && !req.principal!.abilities.has('approve_timesheets')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const file = (req as unknown as { file?: { originalname: string; mimetype: string; size: number; buffer: Buffer } }).file;
    if (!file || !ALLOWED_MIME.has(file.mimetype)) throw new AppError(400, 'INVALID_FILE', 'document.invalidFileType');
    const documentId = ulid();
    const ext = file.mimetype === 'application/pdf' ? '.pdf' : file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
    const relKey = path.join('companies', companyId, 'timesheet-proofs', `${documentId}${ext}`);
    const fullPath = path.resolve(STORAGE_ROOT, relKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, file.buffer);
    const document = await prisma.document.create({ data: {
      id: documentId, companyId, storageKey: relKey, originalName: file.originalname.slice(0, 255), mimeType: file.mimetype,
      sizeBytes: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex'), documentType: 'TIMESHEET_PROOF',
      status: 'REVIEW_REQUIRED', malwareScan: 'NOT_CONFIGURED', uploadedById: req.principal!.userId,
      driverId: sheet.driverId, timesheetId: sheet.id,
    } });
    await writeAudit({ req, action: 'TIMESHEET_PROOF_UPLOADED', entityType: 'Timesheet', entityId: sheet.id, newValue: { documentId: document.id, originalName: document.originalName } });
    res.status(201).json(document);
  } catch (error) { next(error); }
});

operationsRouter.post('/weekly-timesheets/:id/:action', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const sheetId = id.parse(req.params.id);
    const action = z.enum(['submit', 'review', 'adjust', 'approve', 'reject', 'paid', 'close', 'reopen']).parse(req.params.action);
    const body = z.object({ notes: z.string().max(1000).nullable().optional(), adjustmentNotes: z.string().max(1000).nullable().optional() }).parse(req.body);
    const current = await prisma.timesheet.findFirst({ where: { id: sheetId, companyId: req.tenant!.companyId } });
    if (!current) throw new AppError(404, 'TIMESHEET_NOT_FOUND', 'timesheet.notFound');
    const from = current.status.toLowerCase() as WeeklyTimesheetStatus;
    const ACTION_TO_STATUS: Record<typeof action, WeeklyTimesheetStatus> = {
      submit: 'submitted',
      review: 'under_review',
      adjust: 'adjusted',
      approve: 'approved',
      reject: 'rejected',
      paid: 'paid',
      close: 'closed',
      reopen: 'draft',
    };
    const to: WeeklyTimesheetStatus = ACTION_TO_STATUS[action];
    const isOwner = req.principal!.veloceRole === 'driver' && current.driverId === req.principal!.driverId;
    if (action === 'submit' && !isOwner) throw new AppError(403, 'DRIVER_ONLY', 'timesheet.driverOnly');
    if (action !== 'submit' && !req.principal!.abilities.has('approve_timesheets') && !req.principal!.abilities.has('override_financial_records')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const override = req.principal!.abilities.has('override_financial_records');
    const reason = body.notes ?? body.adjustmentNotes;
    if (!canTransitionWeek(from, to, override, reason)) throw new AppError(409, 'INVALID_TIMESHEET_TRANSITION', 'timesheet.invalidTransition');
    if (['adjust', 'reject', 'reopen'].includes(action) && !reason?.trim()) throw new AppError(400, 'REASON_REQUIRED', 'validation.reasonRequired');
    const updated = await prisma.$transaction(async (tx) => {
      const sheet = await tx.timesheet.update({ where: { id: current.id }, data: {
        status: to, submittedById: action === 'submit' ? req.principal!.userId : current.submittedById,
        submittedAt: action === 'submit' ? new Date() : current.submittedAt,
        reviewedById: action !== 'submit' ? req.principal!.userId : current.reviewedById,
        reviewedAt: action !== 'submit' ? new Date() : current.reviewedAt,
        adjustmentNotes: body.adjustmentNotes ?? current.adjustmentNotes, version: { increment: 1 },
      } });
      await tx.timesheetLog.create({ data: { id: ulid(), timesheetId: sheet.id, userId: req.principal!.userId, action, oldValues: current as unknown as Prisma.InputJsonValue, newValues: sheet as unknown as Prisma.InputJsonValue, notes: reason } });
      return sheet;
    });
    res.json(updated);
  } catch (error) { next(error); }
});

const requestInput = z.object({
  clientId: id.nullable().optional(),
  companyName: z.string().min(1).max(160),
  contactName: z.string().min(1).max(160),
  phone: z.string().max(32).nullable().optional(),
  email: z.string().email().max(254).nullable().optional(),
  serviceType: z.string().min(1).max(120),
  requestedDate: dateOnly,
  requestedTime: timeOnly.nullable().optional(),
  location: z.string().min(1).max(255),
  googleMapsUrl: z.string().url().max(1000).nullable().optional(),
  details: z.string().max(10000).nullable().optional(),
});

operationsRouter.get('/client-requests', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    let clientId: string | undefined;
    if (req.principal!.veloceRole === 'client') {
      const client = await prisma.client.findFirst({ where: { companyId, userId: req.principal!.userId }, select: { id: true } });
      if (!client) throw new AppError(403, 'CLIENT_PROFILE_REQUIRED', 'client.profileRequired');
      clientId = client.id;
    } else if (!req.principal!.abilities.has('manage_client_requests')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const items = await prisma.clientRequest.findMany({
      where: { companyId, ...(clientId ? { clientId } : {}), ...(status ? { status } : {}) },
      orderBy: [{ requestedDate: 'desc' }, { createdAt: 'desc' }],
    });
    res.json({ items });
  } catch (error) { next(error); }
});

operationsRouter.post('/client-requests', requireAuth, requireTenant, async (req, res, next) => {
  try {
    if (!req.principal!.abilities.has('client_portal') && !req.principal!.abilities.has('manage_client_requests')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const body = requestInput.parse(req.body);
    let clientId = body.clientId ?? null;
    if (req.principal!.veloceRole === 'client') {
      const client = await prisma.client.findFirst({ where: { companyId: req.tenant!.companyId, userId: req.principal!.userId } });
      if (!client) throw new AppError(403, 'CLIENT_PROFILE_REQUIRED', 'client.profileRequired');
      clientId = client.id;
    }
    const created = await prisma.clientRequest.create({
      data: { id: ulid(), companyId: req.tenant!.companyId, clientId, ...body, requestedDate: new Date(`${body.requestedDate}T00:00:00.000Z`) },
    });
    await writeAudit({ req, action: 'CLIENT_REQUEST_CREATED', entityType: 'ClientRequest', entityId: created.id, newValue: created });
    res.status(201).json(created);
  } catch (error) { next(error); }
});

const requestPatch = z.object({
  status: z.enum(['new', 'reviewed', 'converted', 'closed']).optional(),
  availabilityNote: z.string().max(10000).nullable().optional(),
  dispatcherResponse: z.string().max(10000).nullable().optional(),
});

operationsRouter.patch('/client-requests/:id', requireAuth, requireTenant, requireAbility('manage_client_requests'), async (req, res, next) => {
  try {
    const body = requestPatch.parse(req.body);
    const requestId = id.parse(req.params.id);
    const current = await prisma.clientRequest.findFirst({ where: { id: requestId, companyId: req.tenant!.companyId } });
    if (!current) throw new AppError(404, 'REQUEST_NOT_FOUND', 'request.notFound');
    if (body.status && body.status !== current.status && !canTransitionRequest(current.status as ClientRequestStatus, body.status)) {
      throw new AppError(409, 'INVALID_REQUEST_TRANSITION', 'request.invalidTransition');
    }
    const updated = await prisma.clientRequest.update({ where: { id: current.id }, data: body });
    await writeAudit({ req, action: 'CLIENT_REQUEST_UPDATED', entityType: 'ClientRequest', entityId: current.id, previousValue: current, newValue: updated });
    res.json(updated);
  } catch (error) { next(error); }
});

const convertRequestInput = z.object({
  title: z.string().min(1).max(160),
  jobType: z.string().min(1).max(64),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  truckType: z.string().max(64).nullable().optional(),
  truckQuantity: z.number().int().min(1).max(99).default(1),
  billingMethod: z.string().trim().min(1).max(24),
  instructions: z.string().max(10000).nullable().optional(),
});

operationsRouter.post('/client-requests/:id/convert', requireAuth, requireTenant, requireAbility('manage_client_requests'), async (req, res, next) => {
  try {
    const input = convertRequestInput.parse(req.body);
    const companyId = req.tenant!.companyId;
    const requestId = id.parse(req.params.id);
    const requestForNumber = await prisma.clientRequest.findFirst({ where: { id: requestId, companyId }, select: { requestedDate: true } });
    if (!requestForNumber) throw new AppError(404, 'REQUEST_NOT_FOUND', 'request.notFound');
    const jobNumber = await nextCompactJobNumber(companyId, requestForNumber.requestedDate.toISOString().slice(0, 10));
    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.clientRequest.findFirst({ where: { id: requestId, companyId } });
      if (!request) throw new AppError(404, 'REQUEST_NOT_FOUND', 'request.notFound');
      if (!['new', 'reviewed'].includes(request.status)) throw new AppError(409, 'REQUEST_ALREADY_FINAL', 'request.alreadyFinal');
      const job = await tx.job.create({
        data: {
          id: ulid(), companyId, jobNumber, title: input.title, clientId: request.clientId,
          clientNameSnapshot: request.companyName, projectName: input.title, serviceDate: request.requestedDate,
          startTime: request.requestedTime, location: request.location, googleMapsUrl: request.googleMapsUrl,
          jobType: input.jobType, priority: input.priority, truckType: input.truckType,
          truckQuantity: input.truckQuantity, trucksRequested: input.truckQuantity, billingMethod: input.billingMethod,
          instructions: input.instructions ?? request.details, status: AssignmentStatus.REQUESTED,
          createdById: req.principal!.userId,
        },
      });
      await tx.jobStatusLog.create({ data: { id: ulid(), jobId: job.id, userId: req.principal!.userId, oldStatus: 'requested', newStatus: 'requested', notes: `Converted from request ${request.id}` } });
      await tx.clientRequest.update({ where: { id: request.id }, data: { status: 'converted', convertedJobId: job.id } });
      return { requestId: request.id, job };
    });
    await writeAudit({ req, action: 'CLIENT_REQUEST_CONVERTED', entityType: 'ClientRequest', entityId: result.requestId, newValue: { jobId: result.job.id } });
    res.status(201).json(result.job);
  } catch (error) { next(error); }
});

const billInput = z.object({
  weeklyTimesheetId: id.nullable().optional(), timesheetId: id.nullable().optional(), jobId: id.nullable().optional(),
  driverId: id.nullable().optional(), vehicleId: id.nullable().optional(),
  receiptCategory: z.enum(['job', 'gas', 'other']), billType: z.string().min(1).max(32),
  jobBillMode: z.enum(['by_hour', 'by_ton', 'voyage']).nullable().optional(), customBillType: z.string().max(120).nullable().optional(),
  billNumber: z.string().max(64).nullable().optional(), billDate: dateOnly, vendor: z.string().max(160).nullable().optional(),
  entryDate: dateOnly.nullable().optional(), supplierInvoiceDate: dateOnly.nullable().optional(), supplierInvoiceNumber: z.string().max(64).nullable().optional(),
  supplierName: z.string().max(160).nullable().optional(), customerName: z.string().max(160).nullable().optional(), workTime: z.string().max(64).nullable().optional(),
  workPlace: z.string().max(500).nullable().optional(), jobNumberRef: z.string().max(64).nullable().optional(), productComment: z.string().max(255).nullable().optional(),
  rate: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/).nullable().optional(), customerInvoiceNumber: z.string().max(64).nullable().optional(), customerInvoiceDate: dateOnly.nullable().optional(),
  amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/).nullable().optional(),
  quantityValue: z.string().regex(/^\d{1,9}(?:\.\d{1,3})?$/).nullable().optional(), quantityUnit: z.string().max(24).nullable().optional(),
  litres: z.string().regex(/^\d{1,9}(?:\.\d{1,3})?$/).nullable().optional(), cardType: z.string().max(32).nullable().optional(),
  cardNumber: z.string().max(64).nullable().optional(), paidBridge: z.boolean().default(false), notes: z.string().max(10000).nullable().optional(),
  partnerName: z.string().trim().max(120).nullable().optional(),
  /** Job bill: the time the work ended, entered by the driver (jobs are created with a start time only). */
  endTime: timeOnly.nullable().optional(),
  /** Partner work: the dispatch message as pasted (kept verbatim). */
  partnerMessage: z.string().max(10000).nullable().optional(),
  originalName: z.string().max(255).nullable().optional(), filePath: z.string().max(500).nullable().optional(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']).nullable().optional(), fileSize: z.number().int().max(12 * 1024 * 1024).nullable().optional(),
});

/**
 * Partner work records (only for companies with fleet partners switched on): a job bill done through a
 * business partner. The partner's vehicles and drivers are not registered or tracked. Validates the
 * partner against the company's configured list and returns the name as configured; staff only.
 */
async function resolveBillPartner(
  req: { tenant?: { companyId: string }; principal?: { veloceRole: string; abilities: ReadonlySet<string> } },
  body: { partnerName?: string | null; receiptCategory?: string; driverId?: string | null; vehicleId?: string | null },
): Promise<{ partnerName?: string | null }> {
  if (body.partnerName === undefined) return {};
  const name = body.partnerName?.trim() || null;
  if (!name) return { partnerName: null };
  if (req.principal!.veloceRole === 'driver' || !req.principal!.abilities.has('dispatch')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
  if (body.receiptCategory && body.receiptCategory !== 'job') throw new AppError(400, 'PARTNER_JOB_BILL_ONLY', 'bill.partnerJobOnly');
  const row = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId: req.tenant!.companyId, key: FLEET_PARTNERS_KEY } } });
  const setting = normalizeFleetPartners(row?.value);
  if (!setting.enabled) throw new AppError(400, 'PARTNERS_DISABLED', 'truck.partnersDisabled');
  const partner = findPartner(setting, name);
  if (!partner) throw new AppError(400, 'PARTNER_UNKNOWN', 'truck.partnerUnknown', { partners: setting.partners.map((p) => p.name) });
  // Partner work is never linked to our own drivers or trucks.
  if (body.driverId || body.vehicleId) throw new AppError(400, 'PARTNER_NO_FLEET_LINK', 'bill.partnerNoFleetLink');
  return { partnerName: partner.name };
}

/**
 * The end time given on a job bill goes onto the job (so dispatch shows the full time range) and fills
 * the bill's "Time" column ("07:00 - 15:30") unless one was typed. Returns the bill fields to write.
 */
async function applyBillEndTime(companyId: string, jobId: string | null | undefined, endTime: string | null | undefined, workTime: string | null | undefined): Promise<{ workTime?: string }> {
  if (!endTime || !jobId) return {};
  const job = await prisma.job.findFirst({ where: { id: jobId, companyId }, select: { id: true, startTime: true, endTime: true } });
  if (!job) return {};
  if (job.startTime && endTime === job.startTime) throw new AppError(400, 'INVALID_TIME_RANGE', 'job.invalidTimeRange');
  if (job.endTime !== endTime) await prisma.job.update({ where: { id: job.id }, data: { endTime, lockVersion: { increment: 1 } } });
  return workTime?.trim() ? {} : { workTime: job.startTime ? `${job.startTime} - ${endTime}` : endTime };
}

operationsRouter.get('/bills', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const requestedDriverId = typeof req.query.driverId === 'string' ? req.query.driverId : undefined;
    const jobId = typeof req.query.jobId === 'string' ? req.query.jobId : undefined;
    const from = typeof req.query.from === 'string' ? new Date(`${dateOnly.parse(req.query.from)}T00:00:00.000Z`) : undefined;
    const to = typeof req.query.to === 'string' ? new Date(`${dateOnly.parse(req.query.to)}T23:59:59.999Z`) : undefined;
    let driverId: string | undefined;
    if (req.principal!.veloceRole === 'driver') {
      driverId = req.principal!.driverId ?? undefined;
      if (!driverId) throw new AppError(403, 'DRIVER_PROFILE_REQUIRED', 'driver.profileRequired');
    } else if (!req.principal!.abilities.has('dispatch')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    if (!driverId) driverId = requestedDriverId;
    const items = await prisma.billReceipt.findMany({
      where: { companyId: req.tenant!.companyId, ...(driverId ? { driverId } : {}), ...(jobId ? { jobId } : {}), ...(category ? { receiptCategory: category } : {}), ...(status ? { status } : {}), ...(from || to ? { billDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) },
      orderBy: [{ billDate: 'desc' }, { createdAt: 'desc' }], take: 500,
    });
    const driverIds = [...new Set(items.map((item) => item.driverId).filter((value): value is string => Boolean(value)))];
    const jobIds = [...new Set(items.map((item) => item.jobId).filter((value): value is string => Boolean(value)))];
    const vehicleIds = [...new Set(items.map((item) => item.vehicleId).filter((value): value is string => Boolean(value)))];
    const [drivers, jobs, vehicles, auditLogs, attachments] = await Promise.all([
      prisma.driver.findMany({ where: { companyId: req.tenant!.companyId, id: { in: driverIds } }, select: { id: true, fullName: true } }),
      prisma.job.findMany({ where: { companyId: req.tenant!.companyId, id: { in: jobIds } }, select: { id: true, jobNumber: true, title: true, serviceDate: true } }),
      prisma.truck.findMany({ where: { companyId: req.tenant!.companyId, id: { in: vehicleIds } }, select: { id: true, unitNumber: true, plate: true } }),
      prisma.billAuditLog.findMany({ where: { billReceiptId: { in: items.map((item) => item.id) } }, orderBy: { createdAt: 'asc' }, select: { billReceiptId: true, action: true, createdAt: true, reason: true } }),
      billAttachments(items.map((item) => item.id)),
    ]);
    const driverMap = new Map(drivers.map((item) => [item.id, item]));
    const jobMap = new Map(jobs.map((item) => [item.id, item]));
    const vehicleMap = new Map(vehicles.map((item) => [item.id, item]));
    res.json({ items: items.map((item) => ({
      ...item,
      driver: item.driverId ? driverMap.get(item.driverId) ?? null : null,
      job: item.jobId ? jobMap.get(item.jobId) ?? null : null,
      vehicle: item.vehicleId ? vehicleMap.get(item.vehicleId) ?? null : null,
      attachments: attachments.filter((attachment) => attachment.billReceiptId === item.id),
      auditTrail: auditLogs.filter((log) => log.billReceiptId === item.id),
      wasEdited: auditLogs.some((log) => log.billReceiptId === item.id && log.action === 'updated'),
    })) });
  } catch (error) { next(error); }
});

operationsRouter.post('/bills', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const body = billInput.parse(req.body);
    let driverId = body.driverId ?? null;
    if (req.principal!.veloceRole === 'driver') {
      driverId = req.principal!.driverId;
      if (!driverId || !body.jobId) throw new AppError(403, 'DRIVER_JOB_REQUIRED', 'bill.driverJobRequired');
      const job = await prisma.job.findFirst({ where: { id: body.jobId, companyId: req.tenant!.companyId, assignedDriverId: driverId } });
      if (!job) throw new AppError(403, 'JOB_NOT_ASSIGNED', 'bill.jobNotAssigned');
      if (!['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'WORKING', 'ON_BREAK', 'COMPLETED'].includes(job.status)) throw new AppError(409, 'JOB_NOT_BILLABLE', 'bill.jobNotBillable');
      const billDate = new Date(`${body.billDate}T00:00:00.000Z`);
      if (billDate > new Date()) throw new AppError(409, 'FUTURE_BILL', 'bill.futureDate');
      const coveringWeek = await prisma.timesheet.findFirst({ where: { driverId, weekStart: { lte: billDate }, weekEnd: { gte: billDate } } });
      if (coveringWeek && financialPeriodLocked(coveringWeek.status.toLowerCase() as WeeklyTimesheetStatus)) throw new AppError(409, 'FINANCIAL_PERIOD_LOCKED', 'bill.financialPeriodLocked');
    } else if (!req.principal!.abilities.has('dispatch')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const partner = await resolveBillPartner(req, body);
    const { endTime, ...billFields } = body;
    const timeFields = body.receiptCategory === 'job' ? await applyBillEndTime(req.tenant!.companyId, body.jobId, endTime, body.workTime) : {};
    // The job's bill was already created from dispatch when the job was completed: merge into it
    // (fields the person filled in win) instead of adding a duplicate row to the billing spreadsheet.
    if (body.receiptCategory === 'job' && body.jobId && !partner.partnerName) {
      const mergeId = await autoBillToMerge(req.tenant!.companyId, body.jobId);
      if (mergeId) {
        const given = Object.fromEntries(Object.entries({ ...billFields, ...timeFields }).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false));
        const day = (v: unknown) => (typeof v === 'string' && v ? new Date(`${v}T00:00:00.000Z`) : undefined);
        const merged = await prisma.$transaction(async (tx) => {
          const before = await tx.billReceipt.findUniqueOrThrow({ where: { id: mergeId } });
          const bill = await tx.billReceipt.update({
            where: { id: mergeId },
            data: {
              ...given,
              ...(given.billDate ? { billDate: day(given.billDate) } : {}),
              ...(given.entryDate ? { entryDate: day(given.entryDate) } : {}),
              ...(given.supplierInvoiceDate ? { supplierInvoiceDate: day(given.supplierInvoiceDate) } : {}),
              ...(given.customerInvoiceDate ? { customerInvoiceDate: day(given.customerInvoiceDate) } : {}),
              ...(driverId ? { driverId } : {}),
              status: 'submitted',
            } as Prisma.BillReceiptUncheckedUpdateInput,
          });
          await tx.billAuditLog.create({ data: { id: ulid(), billReceiptId: bill.id, userId: req.principal!.userId, action: 'updated', oldValues: before as unknown as Prisma.InputJsonValue, newValues: bill as unknown as Prisma.InputJsonValue, reason: 'Merged into the bill created from dispatch' } });
          return bill;
        });
        res.status(201).json({ ...merged, mergedIntoDispatchBill: true });
        return;
      }
    }
    const created = await prisma.$transaction(async (tx) => {
      const bill = await tx.billReceipt.create({
        data: {
          id: ulid(),
          companyId: req.tenant!.companyId,
          ...billFields,
          ...timeFields,
          ...partner,
          // Partner work: the partner is the SUPPLIER unless one was typed.
          ...(partner.partnerName && !body.supplierName?.trim() ? { supplierName: partner.partnerName } : {}),
          entryDate: body.entryDate ? new Date(`${body.entryDate}T00:00:00.000Z`) : null,
          supplierInvoiceDate: body.supplierInvoiceDate ? new Date(`${body.supplierInvoiceDate}T00:00:00.000Z`) : null,
          customerInvoiceDate: body.customerInvoiceDate ? new Date(`${body.customerInvoiceDate}T00:00:00.000Z`) : null,
          driverId,
          status: 'submitted',
          billDate: new Date(`${body.billDate}T00:00:00.000Z`),
          uploadedById: req.principal!.userId,
        },
      });
      await tx.billAuditLog.create({ data: { id: ulid(), billReceiptId: bill.id, userId: req.principal!.userId, action: 'created', newValues: bill as unknown as Prisma.InputJsonValue } });
      return bill;
    });
    res.status(201).json(created);
  } catch (error) { next(error); }
});

/**
 * "Fill from dispatch" (Job Bills): connect job bills to their dispatch job (by job number when not
 * linked yet) and fill their missing details from it. Only empty / still-auto fields are written.
 */
operationsRouter.post('/bills/fill-from-dispatch', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    if (req.principal!.veloceRole === 'driver') throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const body = z.object({ billIds: z.array(id).max(2000).optional(), jobIds: z.array(id).max(2000).optional() }).parse(req.body ?? {});
    const result = await fillJobBillsFromDispatch(req.tenant!.companyId, req.principal!.userId, body.billIds, body.jobIds);
    await writeAudit({ req, action: 'BILLS_FILLED_FROM_DISPATCH', entityType: 'BillReceipt', newValue: result });
    res.json(result);
  } catch (error) { next(error); }
});

operationsRouter.patch('/bills/:id', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const billId = id.parse(req.params.id);
    const companyId = req.tenant!.companyId;
    const body = billInput.partial().omit({ driverId: true, originalName: true, filePath: true, mimeType: true, fileSize: true }).parse(req.body);
    const current = await prisma.billReceipt.findFirst({ where: { id: billId, companyId } });
    if (!current) throw new AppError(404, 'BILL_NOT_FOUND', 'bill.notFound');
    const isDriverOwner = req.principal!.veloceRole === 'driver' && current.driverId === req.principal!.driverId;
    const isStaff = req.principal!.veloceRole !== 'driver' && req.principal!.abilities.has('dispatch');
    if (!isDriverOwner && !isStaff) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    if (isDriverOwner && !['submitted', 'rejected'].includes(current.status)) throw new AppError(409, 'BILL_FINAL', 'bill.final');
    const partner = await resolveBillPartner(req, {
      ...body,
      receiptCategory: body.receiptCategory ?? current.receiptCategory,
      driverId: current.driverId,
      vehicleId: body.vehicleId !== undefined ? body.vehicleId : current.vehicleId,
    });
    const { endTime, ...billFields } = body;
    const timeFields = (body.receiptCategory ?? current.receiptCategory) === 'job'
      ? await applyBillEndTime(companyId, body.jobId === undefined ? current.jobId : body.jobId, endTime, body.workTime)
      : {};
    const data = {
      ...billFields,
      ...timeFields,
      ...partner,
      ...(body.billDate ? { billDate: new Date(`${body.billDate}T00:00:00.000Z`) } : {}),
      ...(body.entryDate !== undefined ? { entryDate: body.entryDate ? new Date(`${body.entryDate}T00:00:00.000Z`) : null } : {}),
      ...(body.supplierInvoiceDate !== undefined ? { supplierInvoiceDate: body.supplierInvoiceDate ? new Date(`${body.supplierInvoiceDate}T00:00:00.000Z`) : null } : {}),
      ...(body.customerInvoiceDate !== undefined ? { customerInvoiceDate: body.customerInvoiceDate ? new Date(`${body.customerInvoiceDate}T00:00:00.000Z`) : null } : {}),
      ...(isDriverOwner ? { status: 'submitted', rejectionReason: null } : {}),
    };
    const updated = await prisma.$transaction(async (tx) => {
      const bill = await tx.billReceipt.update({ where: { id: current.id }, data });
      await tx.billAuditLog.create({ data: { id: ulid(), billReceiptId: bill.id, userId: req.principal!.userId, action: 'updated', oldValues: current as unknown as Prisma.InputJsonValue, newValues: bill as unknown as Prisma.InputJsonValue } });
      return bill;
    });
    await writeAudit({ req, action: 'BILL_UPDATED', entityType: 'BillReceipt', entityId: current.id, previousValue: current, newValue: updated });
    res.json(updated);
  } catch (error) { next(error); }
});

// ── Secure Bill Receipt & Driver Proof File Upload / Download (§13) ────────
// Registered BEFORE /bills/:id/:action so POST /bills/:id/upload is not shadowed.
operationsRouter.post('/bills/:id/upload', requireAuth, requireTenant, uploadFile.fields([
  { name: 'file', maxCount: 1 },
  { name: 'files', maxCount: MAX_BILL_ATTACHMENTS },
]), async (req, res, next) => {
  try {
    const billId = id.parse(req.params.id);
    const companyId = req.tenant!.companyId;
    const bill = await prisma.billReceipt.findFirst({ where: { id: billId, companyId } });
    if (!bill) throw new AppError(404, 'BILL_NOT_FOUND', 'bill.notFound');
    if (req.principal!.veloceRole === 'driver' && bill.driverId !== req.principal!.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    if (req.principal!.veloceRole !== 'driver' && !req.principal!.abilities.has('upload_documents')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    type Uploaded = { originalname: string; mimetype: string; size: number; buffer: Buffer };
    const groups = (req as unknown as { files?: Record<string, Uploaded[]> }).files ?? {};
    const files = [...(groups.file ?? []), ...(groups.files ?? [])];
    if (!files.length || files.some((file) => !ALLOWED_MIME.has(file.mimetype))) {
      throw new AppError(400, 'INVALID_FILE', 'document.invalidFileType');
    }
    const countRows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) AS count FROM bill_receipt_attachments WHERE billReceiptId = ${bill.id}
    `;
    const existingCount = countRows[0]?.count ?? 0n;
    if (Number(existingCount) + files.length > MAX_BILL_ATTACHMENTS) {
      throw new AppError(400, 'TOO_MANY_FILES', 'document.tooManyFiles', { max: MAX_BILL_ATTACHMENTS });
    }
    const stored: BillAttachmentRow[] = [];
    try {
      for (const file of files) {
        const attachmentId = ulid();
        const ext = file.mimetype === 'application/pdf' ? '.pdf' : file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
        const relKey = path.join('companies', companyId, 'bills', bill.id, `${attachmentId}${ext}`);
        const fullPath = path.resolve(STORAGE_ROOT, relKey);
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, file.buffer);
        stored.push({ id: attachmentId, billReceiptId: bill.id, originalName: file.originalname.slice(0, 255), filePath: relKey, mimeType: file.mimetype, fileSize: file.size, createdAt: new Date() });
      }
      await prisma.$transaction(async (tx) => {
        // A bill that already had its single receipt (from before multi-file uploads): keep that file
        // as the first attachment so it isn't hidden once more files are added.
        if (Number(existingCount) === 0 && bill.filePath && bill.mimeType) {
          await tx.$executeRaw`
            INSERT INTO bill_receipt_attachments (id, billReceiptId, originalName, filePath, mimeType, fileSize, createdAt)
            VALUES (${ulid()}, ${bill.id}, ${(bill.originalName ?? 'receipt').slice(0, 255)}, ${bill.filePath}, ${bill.mimeType}, ${bill.fileSize ?? 0}, ${bill.createdAt})
          `;
        }
        for (const attachment of stored) await tx.$executeRaw`
          INSERT INTO bill_receipt_attachments (id, billReceiptId, originalName, filePath, mimeType, fileSize, createdAt)
          VALUES (${attachment.id}, ${attachment.billReceiptId}, ${attachment.originalName}, ${attachment.filePath}, ${attachment.mimeType}, ${attachment.fileSize}, ${attachment.createdAt})
        `;
        // The bill's main document stays the first file (legacy receipt if any, else the first upload).
        if (!bill.filePath) {
          const first = stored[0]!;
          await tx.billReceipt.update({ where: { id: bill.id }, data: { originalName: first.originalName, filePath: first.filePath, mimeType: first.mimeType, fileSize: first.fileSize } });
        }
      });
    } catch (error) {
      await Promise.all(stored.map((attachment) => fs.unlink(path.resolve(STORAGE_ROOT, attachment.filePath)).catch(() => undefined)));
      throw error;
    }
    res.json({ ...(await prisma.billReceipt.findUniqueOrThrow({ where: { id: bill.id } })), attachments: await billAttachments([bill.id]) });
  } catch (error) { next(error); }
});

operationsRouter.get('/bills/:id/attachments/:attachmentId/file', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const billId = id.parse(req.params.id);
    const attachmentId = id.parse(req.params.attachmentId);
    const companyId = req.tenant!.companyId;
    const bill = await prisma.billReceipt.findFirst({ where: { id: billId, companyId } });
    if (!bill) throw new AppError(404, 'BILL_NOT_FOUND', 'bill.notFound');
    if (req.principal!.veloceRole === 'driver' && bill.driverId !== req.principal!.driverId) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    if (req.principal!.veloceRole !== 'driver' && !req.principal!.abilities.has('dispatch') && !req.principal!.abilities.has('view_reports')) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const [attachment] = await prisma.$queryRaw<BillAttachmentRow[]>`
      SELECT id, billReceiptId, originalName, filePath, mimeType, fileSize, createdAt
      FROM bill_receipt_attachments WHERE id = ${attachmentId} AND billReceiptId = ${bill.id} LIMIT 1
    `;
    if (!attachment) throw new AppError(404, 'FILE_NOT_FOUND', 'document.notFound');
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${attachment.originalName.replaceAll('"', '')}"`);
    res.sendFile(path.resolve(STORAGE_ROOT, attachment.filePath));
  } catch (error) { next(error); }
});

operationsRouter.get('/bills/:id/file', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const billId = id.parse(req.params.id);
    const companyId = req.tenant!.companyId;
    const bill = await prisma.billReceipt.findFirst({ where: { id: billId, companyId } });
    if (!bill || !bill.filePath) throw new AppError(404, 'FILE_NOT_FOUND', 'document.notFound');
    if (req.principal!.veloceRole === 'driver' && bill.driverId !== req.principal!.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    if (req.principal!.veloceRole !== 'driver' && !req.principal!.abilities.has('dispatch') && !req.principal!.abilities.has('view_reports')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const fullPath = path.resolve(STORAGE_ROOT, bill.filePath);
    res.setHeader('Content-Type', bill.mimeType ?? 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${(bill.originalName ?? 'receipt').replaceAll('"', '')}"`);
    res.sendFile(fullPath);
  } catch (error) { next(error); }
});

operationsRouter.delete('/bills/:id', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const billId = id.parse(req.params.id);
    const companyId = req.tenant!.companyId;
    const bill = await prisma.billReceipt.findFirst({ where: { id: billId, companyId } });
    if (!bill) throw new AppError(404, 'BILL_NOT_FOUND', 'bill.notFound');
    const isDriverOwner = req.principal!.veloceRole === 'driver' && bill.driverId === req.principal!.driverId;
    const isStaff = req.principal!.veloceRole !== 'driver' && req.principal!.abilities.has('dispatch');
    if (!isDriverOwner && !isStaff) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const attachments = await billAttachments([bill.id]);
    await prisma.$transaction([
      prisma.billAuditLog.deleteMany({ where: { billReceiptId: bill.id } }),
      prisma.billReceipt.delete({ where: { id: bill.id } }),
    ]);
    if (bill.filePath) {
      const fullPath = path.resolve(STORAGE_ROOT, bill.filePath);
      await fs.unlink(fullPath).catch(() => undefined);
    }
    await Promise.all(attachments.map((attachment) => fs.unlink(path.resolve(STORAGE_ROOT, attachment.filePath)).catch(() => undefined)));
    await writeAudit({ req, action: 'BILL_DELETED', entityType: 'BillReceipt', entityId: bill.id, previousValue: bill });
    res.status(204).end();
  } catch (error) { next(error); }
});

operationsRouter.post('/bills/:id/:action', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const action = z.enum(['approve', 'reject', 'reopen']).parse(req.params.action);
    const body = z.object({ reason: z.string().max(1000).nullable().optional() }).parse(req.body);
    const billId = id.parse(req.params.id);
    const current = await prisma.billReceipt.findFirst({ where: { id: billId, companyId: req.tenant!.companyId } });
    if (!current) throw new AppError(404, 'BILL_NOT_FOUND', 'bill.notFound');
    const nextStatus: BillStatus = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'submitted';
    const override = req.principal!.abilities.has('override_financial_records');
    if (!canTransitionBill(current.status as BillStatus, nextStatus, override, body.reason)) throw new AppError(409, 'BILL_FINAL', 'bill.final');
    if (action === 'reject' && !body.reason?.trim()) throw new AppError(400, 'REASON_REQUIRED', 'validation.reasonRequired');
    const updated = await prisma.$transaction(async (tx) => {
      const bill = await tx.billReceipt.update({ where: { id: current.id }, data: { status: nextStatus, reviewedById: req.principal!.userId, rejectionReason: action === 'reject' ? body.reason : null } });
      await tx.billAuditLog.create({ data: { id: ulid(), billReceiptId: bill.id, userId: req.principal!.userId, action, oldValues: current as unknown as Prisma.InputJsonValue, newValues: bill as unknown as Prisma.InputJsonValue, reason: body.reason } });
      return bill;
    });
    res.json(updated);
  } catch (error) { next(error); }
});

const snowInput = z.object({
  jobId: id.nullable().optional(), propertyName: z.string().min(1).max(160), routeName: z.string().max(160).nullable().optional(),
  serviceType: z.enum(['plowing', 'salting', 'loader', 'emergency', 'other']), snowDepth: z.string().nullable().optional(),
  weatherCondition: z.string().max(160).nullable().optional(), saltUsed: z.string().nullable().optional(), visitCount: z.number().int().min(1).default(1),
  beforeNotes: z.string().max(10000).nullable().optional(), afterNotes: z.string().max(10000).nullable().optional(), status: z.enum(['open', 'completed']).default('open'),
});

operationsRouter.get('/snow-operations', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try { res.json({ items: await prisma.snowOperation.findMany({ where: { companyId: req.tenant!.companyId }, orderBy: { updatedAt: 'desc' } }) }); } catch (error) { next(error); }
});
operationsRouter.post('/snow-operations', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try { const body = snowInput.parse(req.body); res.status(201).json(await prisma.snowOperation.create({ data: { id: ulid(), companyId: req.tenant!.companyId, ...body } })); } catch (error) { next(error); }
});
operationsRouter.patch('/snow-operations/:id', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try { const body = snowInput.partial().parse(req.body); const recordId = id.parse(req.params.id); const found = await prisma.snowOperation.findFirst({ where: { id: recordId, companyId: req.tenant!.companyId } }); if (!found) throw new AppError(404, 'SNOW_NOT_FOUND', 'snow.notFound'); res.json(await prisma.snowOperation.update({ where: { id: found.id }, data: body })); } catch (error) { next(error); }
});

const maintenanceBase = z.object({
  vehicleId: id, serviceType: z.string().min(1).max(120), serviceDescription: z.string().max(500).nullable().optional(), provider: z.string().max(160).nullable().optional(), serviceDate: dateOnly,
  unavailableStart: z.string().datetime().nullable().optional(), unavailableEnd: z.string().datetime().nullable().optional(), nextServiceDate: dateOnly.nullable().optional(),
  cost: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/).nullable().optional(), notes: z.string().max(10000).nullable().optional(), status: z.enum(['open', 'completed']).default('open'),
});
const maintenanceInput = maintenanceBase.superRefine((value, ctx) => {
  if (value.serviceType === 'Other' && !value.serviceDescription?.trim()) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['serviceDescription'], message: 'Description is required for Other service type' });
  if (value.unavailableStart && value.unavailableEnd && new Date(value.unavailableEnd) <= new Date(value.unavailableStart)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unavailableEnd'], message: 'Unavailability end must be after start' });
});
operationsRouter.get('/maintenance-records', requireAuth, requireTenant, requireAbility('maintenance'), async (req, res, next) => {
  try { res.json({ items: await prisma.maintenanceRecord.findMany({ where: { companyId: req.tenant!.companyId }, orderBy: { serviceDate: 'desc' } }) }); } catch (error) { next(error); }
});
operationsRouter.post('/maintenance-records', requireAuth, requireTenant, requireAbility('maintenance'), async (req, res, next) => {
  try { const body = maintenanceInput.parse(req.body); res.status(201).json(await prisma.maintenanceRecord.create({ data: { id: ulid(), companyId: req.tenant!.companyId, ...body, serviceDate: new Date(`${body.serviceDate}T00:00:00.000Z`), nextServiceDate: body.nextServiceDate ? new Date(`${body.nextServiceDate}T00:00:00.000Z`) : null, unavailableStart: body.unavailableStart ? new Date(body.unavailableStart) : null, unavailableEnd: body.unavailableEnd ? new Date(body.unavailableEnd) : null } })); } catch (error) { next(error); }
});
operationsRouter.patch('/maintenance-records/:id', requireAuth, requireTenant, requireAbility('maintenance'), async (req, res, next) => {
  try { const body = maintenanceBase.partial().parse(req.body); const recordId = id.parse(req.params.id); const found = await prisma.maintenanceRecord.findFirst({ where: { id: recordId, companyId: req.tenant!.companyId } }); if (!found) throw new AppError(404, 'MAINTENANCE_NOT_FOUND', 'maintenance.notFound'); const data: Prisma.MaintenanceRecordUpdateInput = { ...body, ...(body.serviceDate ? { serviceDate: new Date(`${body.serviceDate}T00:00:00.000Z`) } : {}), ...(body.nextServiceDate !== undefined ? { nextServiceDate: body.nextServiceDate ? new Date(`${body.nextServiceDate}T00:00:00.000Z`) : null } : {}), ...(body.unavailableStart !== undefined ? { unavailableStart: body.unavailableStart ? new Date(body.unavailableStart) : null } : {}), ...(body.unavailableEnd !== undefined ? { unavailableEnd: body.unavailableEnd ? new Date(body.unavailableEnd) : null } : {}) }; res.json(await prisma.maintenanceRecord.update({ where: { id: found.id }, data })); } catch (error) { next(error); }
});

operationsRouter.post('/live-map/ping', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const driverId = req.principal!.driverId;
    if (!driverId) throw new AppError(403, 'DRIVER_ONLY', 'auth.driverOnly');

    const body = z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracyM: z.number().min(0).max(100_000).nullable().optional(),
      jobId: id.nullable().optional(),
      truckId: id.nullable().optional(),
      source: z.enum(['BROWSER', 'NATIVE_BG', 'TIME_EVENT']).default('BROWSER'),
    }).parse(req.body);

    let resolvedJobId = body.jobId ?? null;
    let resolvedTruckId = body.truckId ?? null;
    const startedJob = await prisma.job.findFirst({
      where: { companyId, assignedDriverId: driverId, status: { in: SHARING_JOB_DB_STATUSES } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, assignedVehicleId: true },
    });
    // A status-change ping (TIME_EVENT) is still recorded, e.g. the position at "Done".
    if (!startedJob && body.source !== 'TIME_EVENT') {
      res.status(202).json({ ok: true, ignored: 'NO_STARTED_JOB' });
      return;
    }
    if (!resolvedJobId && startedJob) resolvedJobId = startedJob.id;
    if (!resolvedTruckId && startedJob?.assignedVehicleId) resolvedTruckId = startedJob.assignedVehicleId;

    const ping = await prisma.gpsLocation.create({
      data: {
        id: ulid(),
        companyId,
        driverId,
        assignmentId: resolvedJobId,
        truckId: resolvedTruckId,
        latitude: body.latitude.toFixed(6),
        longitude: body.longitude.toFixed(6),
        accuracyM: body.accuracyM != null ? body.accuracyM.toFixed(2) : null,
        deviceAt: new Date(),
        source: body.source,
        idempotencyKey: ulid(),
      },
      select: { id: true, serverAt: true },
    });

    broadcastLiveLocation(companyId, {
      driverId,
      pingId: ping.id,
      updatedAt: ping.serverAt.toISOString(),
    });

    res.status(201).json({ ok: true, id: ping.id, serverAt: ping.serverAt.toISOString() });
  } catch (error) { next(error); }
});

operationsRouter.get('/live-map', requireAuth, requireTenant, requireAbility('live_map'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [jobs, yard, drivers, trucks, recentPings] = await Promise.all([
      prisma.job.findMany({
        where: { companyId, status: { in: [AssignmentStatus.ASSIGNED, AssignmentStatus.ACCEPTED, AssignmentStatus.EN_ROUTE, AssignmentStatus.ARRIVED, AssignmentStatus.WORKING, AssignmentStatus.ON_BREAK] } },
        include: { client: { select: { id: true, name: true } } },
        orderBy: { status: 'asc' },
      }),
      prisma.appSetting.findFirst({ where: { companyId, key: 'company_yard' } }),
      prisma.driver.findMany({ where: { companyId }, select: { id: true, fullName: true, phoneE164: true } }),
      prisma.truck.findMany({ where: { companyId, active: true }, select: { id: true, unitNumber: true, plate: true, status: true } }),
      prisma.gpsLocation.findMany({
        where: { companyId, serverAt: { gte: since24h } },
        orderBy: { serverAt: 'desc' },
        take: 300,
      }),
    ]);
    const driverMap = new Map(drivers.map((d) => [d.id, d]));
    const truckMap = new Map(trucks.map((t) => [t.id, t]));
    const jobByDriver = new Map<string, (typeof jobs)[number]>();
    for (const j of jobs) {
      if (j.assignedDriverId && !jobByDriver.has(j.assignedDriverId)) {
        jobByDriver.set(j.assignedDriverId, j);
      }
    }
    const activeVehicleIds = new Set(jobs.map((j) => j.assignedVehicleId).filter(Boolean));
    const items = jobs.map((job) => ({
      id: job.id,
      jobNumber: job.jobNumber,
      title: job.title ?? job.projectName,
      clientName: job.client?.name ?? job.clientNameSnapshot,
      status: job.status.toLowerCase(),
      driverId: job.assignedDriverId,
      driver: job.assignedDriverId ? (driverMap.get(job.assignedDriverId) ?? null) : null,
      vehicleId: job.assignedVehicleId,
      vehicle: job.assignedVehicleId ? (truckMap.get(job.assignedVehicleId) ?? null) : null,
      location: job.location,
      coordinates: coordinatesFromGoogleMapsUrl(job.googleMapsUrl),
      navigationUrl: mapsNavigationUrl(job.location ?? '', job.googleMapsUrl),
    }));

    // Deduplicate latest live GPS ping per driver
    const seenDrivers = new Set<string>();
    const liveDrivers: Array<{
      driverId: string;
      driverName: string;
      phoneE164: string | null;
      truckId: string | null;
      truckUnit: string | null;
      truckPlate: string | null;
      jobId: string | null;
      jobNumber: string | null;
      jobStatus: string | null;
      latitude: number;
      longitude: number;
      accuracyM: number | null;
      updatedAt: string;
      isOnline: boolean;
      googleMapsUrl: string;
    }> = [];
    const nowMs = Date.now();
    const sharingDrivers = new Set(jobs.filter((j) => j.assignedDriverId && SHARING_JOB_DB_STATUSES.includes(j.status)).map((j) => j.assignedDriverId!));
    for (const ping of recentPings) {
      if (seenDrivers.has(ping.driverId)) continue;
      seenDrivers.add(ping.driverId);
      const driver = driverMap.get(ping.driverId);
      if (!driver) continue;
      // Sharing stops when the job ends: no last position for a driver without a job under way.
      if (!sharingDrivers.has(ping.driverId)) continue;
      const activeJob = jobs.find((j) => j.assignedDriverId === ping.driverId && SHARING_JOB_DB_STATUSES.includes(j.status)) ?? jobByDriver.get(ping.driverId);
      const truckId = ping.truckId ?? activeJob?.assignedVehicleId ?? null;
      const truck = truckId ? (truckMap.get(truckId) ?? null) : null;
      const lat = Number(ping.latitude);
      const lng = Number(ping.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      liveDrivers.push({
        driverId: driver.id,
        driverName: driver.fullName,
        phoneE164: driver.phoneE164 ?? null,
        truckId,
        truckUnit: truck?.unitNumber ?? null,
        truckPlate: truck?.plate ?? null,
        jobId: ping.assignmentId ?? activeJob?.id ?? null,
        jobNumber: activeJob?.jobNumber ?? null,
        jobStatus: activeJob ? activeJob.status.toLowerCase() : null,
        latitude: lat,
        longitude: lng,
        accuracyM: ping.accuracyM != null ? Number(ping.accuracyM) : null,
        updatedAt: ping.serverAt.toISOString(),
        isOnline: nowMs - ping.serverAt.getTime() < 120_000,
        googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      });
    }

    const yardVehicles = trucks.filter((t) => !activeVehicleIds.has(t.id));
    res.json({ yard: yard?.value ?? null, items, liveDrivers, yardVehicles });
  } catch (error) { next(error); }
});

// (Bill receipt upload/download routes are registered above /bills/:id/:action)

// ── Reports & Analytics (§14) + Formula-Guarded CSV Exports ────────────────
async function queryAnalytics(companyId: string, from?: string, to?: string, q?: string) {
  const dateFilter =
    from || to
      ? {
          ...(from ? { gte: new Date(`${dateOnly.parse(from)}T00:00:00.000Z`) } : {}),
          ...(to ? { lte: new Date(`${dateOnly.parse(to)}T23:59:59.999Z`) } : {}),
        }
      : undefined;

  const [jobs, bills, finalizedWeeks, drivers, trucks] = await Promise.all([
    prisma.job.findMany({
      where: {
        companyId,
        // Jobs in the recycle bin are not part of the reports.
        deletedAt: null,
        ...(dateFilter ? { serviceDate: dateFilter } : {}),
        ...(q ? { OR: [{ jobNumber: { contains: q } }, { clientReference: { contains: q } }, { title: { contains: q } }, { clientNameSnapshot: { contains: q } }, { location: { contains: q } }] } : {}),
      },
      orderBy: { serviceDate: 'desc' },
      // Enough for a year of a small fleet, so charts and totals are complete for normal periods.
      take: 2000,
    }),
    prisma.billReceipt.findMany({
      where: {
        companyId,
        ...(dateFilter ? { billDate: dateFilter } : {}),
        ...(q ? { OR: [{ billNumber: { contains: q } }, { vendor: { contains: q } }, { supplierName: { contains: q } }, { customerName: { contains: q } }, { partnerName: { contains: q } }] } : {}),
      },
      orderBy: { billDate: 'desc' },
      take: 2000,
    }),
    prisma.timesheet.findMany({
      where: {
        companyId,
        status: { in: ['approved', 'paid', 'closed', 'APPROVED'] },
        ...(dateFilter ? { weekStart: dateFilter } : {}),
      },
      include: { driver: { select: { id: true, fullName: true } } },
    }),
    prisma.driver.findMany({ where: { companyId }, select: { id: true, fullName: true } }),
    prisma.truck.findMany({ where: { companyId }, select: { id: true, unitNumber: true, plate: true } }),
  ]);

  const driverMap = new Map(drivers.map((d) => [d.id, d.fullName]));
  const truckMap = new Map(trucks.map((t) => [t.id, `${t.unitNumber} (${t.plate})`]));

  const gasBills = bills.filter((b) => b.receiptCategory === 'gas');
  const jobBills = bills.filter((b) => b.receiptCategory === 'job');
  const otherBills = bills.filter((b) => b.receiptCategory === 'other');
  const approvedGasOtherTotal = bills
    .filter((b) => b.status === 'approved' && (b.receiptCategory === 'gas' || b.receiptCategory === 'other'))
    .reduce((s, b) => s + Number(b.amount ?? 0), 0);

  /** Job bill value as in the billing spreadsheet: the invoiced amount, else hours/trips × rate. */
  const billValue = (b: (typeof bills)[number]) => {
    if (b.amount !== null) return Number(b.amount);
    if (b.quantityValue !== null && b.rate !== null) return Math.round(Number(b.quantityValue) * Number(b.rate) * 100) / 100;
    return 0;
  };
  const jobBillsTotal = jobBills.filter((b) => b.status !== 'rejected').reduce((s, b) => s + billValue(b), 0);

  const finalizedDriverWorkHours = finalizedWeeks.reduce((s, w) => s + w.totalNetWorkSec / 3600, 0);
  const finalizedTravelHours = finalizedWeeks.reduce((s, w) => s + w.totalTravelSec / 3600, 0);

  const jobsByTypeMap = new Map<string, number>();
  const vehicleUtilMap = new Map<string, { vehicle: string; jobs: number; workHours: number }>();
  for (const j of jobs) {
    const tKey = j.jobType || 'Unspecified';
    jobsByTypeMap.set(tKey, (jobsByTypeMap.get(tKey) ?? 0) + 1);
    if (j.assignedVehicleId) {
      const label = truckMap.get(j.assignedVehicleId) ?? j.assignedVehicleId;
      const cur = vehicleUtilMap.get(j.assignedVehicleId) ?? { vehicle: label, jobs: 0, workHours: 0 };
      cur.jobs += 1;
      cur.workHours += Number(j.workHours ?? 0);
      vehicleUtilMap.set(j.assignedVehicleId, cur);
    }
  }

  const driverHoursMap = new Map<string, { driver: string; workHours: number; travelHours: number; weeks: number }>();
  for (const w of finalizedWeeks) {
    const label = w.driver.fullName;
    const cur = driverHoursMap.get(w.driverId) ?? { driver: label, workHours: 0, travelHours: 0, weeks: 0 };
    cur.workHours += w.totalNetWorkSec / 3600;
    cur.travelHours += w.totalTravelSec / 3600;
    cur.weeks += 1;
    driverHoursMap.set(w.driverId, cur);
  }

  return {
    kpis: {
      totalJobs: jobs.length,
      completedJobs: jobs.filter((j) => ['COMPLETED', 'APPROVED', 'CLOSED'].includes(j.status)).length,
      billReceiptsCount: bills.length,
      approvedGasOtherTotal: Number(approvedGasOtherTotal.toFixed(2)),
      gasBillsCount: gasBills.length,
      gasBillsAmount: Number(gasBills.reduce((s, b) => s + Number(b.amount ?? 0), 0).toFixed(2)),
      gasLitres: Number(gasBills.reduce((s, b) => s + Number(b.litres ?? 0), 0).toFixed(2)),
      jobBillsCount: jobBills.length,
      jobBillsTotal: Number(jobBillsTotal.toFixed(2)),
      otherBillsCount: otherBills.length,
      otherBillsAmount: Number(otherBills.reduce((s, b) => s + Number(b.amount ?? 0), 0).toFixed(2)),
      finalizedDriverWorkHours: Number(finalizedDriverWorkHours.toFixed(2)),
      finalizedTravelHours: Number(finalizedTravelHours.toFixed(2)),
    },
    jobsByType: [...jobsByTypeMap.entries()].map(([jobType, count]) => ({ jobType, count })),
    finalizedDriverHours: [...driverHoursMap.values()].map((d) => ({
      ...d,
      workHours: Number(d.workHours.toFixed(2)),
      travelHours: Number(d.travelHours.toFixed(2)),
    })),
    vehicleUtilization: [...vehicleUtilMap.values()].map((v) => ({ ...v, workHours: Number(v.workHours.toFixed(2)) })),
    jobDetails: jobs.map((j) => ({
      id: j.id,
      jobNumber: j.jobNumber,
      title: j.title ?? j.projectName ?? '',
      client: j.clientNameSnapshot ?? '',
      jobType: j.jobType ?? '',
      serviceDate: j.serviceDate.toISOString().slice(0, 10),
      status: toPublicJobStatus(j.status),
      driver: j.assignedDriverId ? (driverMap.get(j.assignedDriverId) ?? '') : '',
      vehicle: j.assignedVehicleId ? (truckMap.get(j.assignedVehicleId) ?? '') : '',
      travelHours: Number(j.travelHours ?? 0),
      workHours: Number(j.workHours ?? 0),
      billingMethod: j.billingMethod ?? '',
    })),
    billDetails: bills.map((b) => ({
      id: b.id,
      billDate: b.billDate.toISOString().slice(0, 10),
      category: b.receiptCategory,
      billType: b.billType,
      billNumber: b.billNumber ?? '',
      vendor: b.vendor ?? '',
      amount: b.amount ? Number(b.amount) : 0,
      /** Amount, or hours/trips × rate for job bills without an invoiced amount. */
      total: billValue(b),
      rate: b.rate ? Number(b.rate) : 0,
      customer: b.customerName ?? '',
      partner: b.partnerName ?? '',
      litres: b.litres ? Number(b.litres) : 0,
      quantityValue: b.quantityValue ? Number(b.quantityValue) : 0,
      quantityUnit: b.quantityUnit ?? '',
      status: b.status,
      driver: b.driverId ? (driverMap.get(b.driverId) ?? '') : '',
      vehicle: b.vehicleId ? (truckMap.get(b.vehicleId) ?? '') : '',
    })),
  };
}

operationsRouter.get('/reports/analytics', requireAuth, requireTenant, requireAbility('view_reports'), async (req, res, next) => {
  try {
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
    const q = typeof req.query.q === 'string' && req.query.q ? req.query.q.trim() : undefined;
    const companyId = req.tenant!.companyId;
    const isDate = (value: string | undefined): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
    const fromDate = isDate(from) ? new Date(`${from}T00:00:00.000Z`) : undefined;
    const toDate = isDate(to) ? new Date(`${to}T23:59:59.999Z`) : undefined;
    const range = fromDate || toDate ? { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } : undefined;
    const [analytics, maintenance, timesheets, documents, trucks, drivers] = await Promise.all([
      queryAnalytics(companyId, from, to, q),
      prisma.maintenanceRecord.findMany({ where: { companyId, ...(range ? { serviceDate: range } : {}) }, orderBy: { serviceDate: 'desc' }, take: 500 }),
      prisma.timesheet.findMany({ where: { companyId, ...(fromDate ? { weekEnd: { gte: fromDate } } : {}), ...(toDate ? { weekStart: { lte: toDate } } : {}) }, include: { driver: { select: { fullName: true } } }, orderBy: { weekStart: 'desc' }, take: 500 }),
      prisma.document.groupBy({ by: ['documentType'], where: { companyId, ...(range ? { uploadedAt: range } : {}) }, _count: { _all: true } }),
      prisma.truck.findMany({ where: { companyId }, select: { id: true, unitNumber: true, plate: true } }),
      prisma.driver.count({ where: { companyId } }),
    ]);
    const truckLabel = new Map(trucks.map((t) => [t.id, `${t.unitNumber} (${t.plate})`]));
    res.json({
      ...analytics,
      period: { from: from ?? null, to: to ?? null, generatedAt: new Date().toISOString() },
      maintenanceDetails: maintenance.map((m) => ({ id: m.id, serviceDate: m.serviceDate.toISOString().slice(0, 10), vehicle: truckLabel.get(m.vehicleId) ?? '—', serviceType: m.serviceType === 'Other' && m.serviceDescription ? `Other: ${m.serviceDescription}` : m.serviceType, provider: m.provider ?? '—', cost: Number(m.cost ?? 0), status: m.status })),
      timesheetDetails: timesheets.map((t) => ({ id: t.id, driver: t.driver.fullName, weekStart: t.weekStart.toISOString().slice(0, 10), weekEnd: t.weekEnd?.toISOString().slice(0, 10) ?? '', status: t.status.toLowerCase(), workHours: Number((t.totalNetWorkSec / 3600).toFixed(2)), travelHours: Number((t.totalTravelSec / 3600).toFixed(2)) })),
      documentsByType: documents.map((d) => ({ documentType: d.documentType, count: d._count._all })),
      fleetSummary: { trucks: trucks.length, drivers },
    });
  } catch (error) { next(error); }
});

operationsRouter.get('/reports/export/jobs.csv', requireAuth, requireTenant, requireAbility('view_reports'), async (req, res, next) => {
  try {
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
    const q = typeof req.query.q === 'string' && req.query.q ? req.query.q.trim() : undefined;
    const data = await queryAnalytics(req.tenant!.companyId, from, to, q);
    const csv = formatCsv(
      ['Job #', 'Date', 'Client', 'Title', 'Type', 'Status', 'Driver', 'Vehicle', 'Travel (h)', 'Work (h)', 'Billing'],
      data.jobDetails.map((j) => [j.jobNumber, j.serviceDate, j.client, j.title, j.jobType, j.status, j.driver, j.vehicle, j.travelHours, j.workHours, j.billingMethod]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="veloce-jobs-report.csv"');
    res.send(csv);
  } catch (error) { next(error); }
});

operationsRouter.get('/reports/export/bills.csv', requireAuth, requireTenant, requireAbility('view_reports'), async (req, res, next) => {
  try {
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
    const q = typeof req.query.q === 'string' && req.query.q ? req.query.q.trim() : undefined;
    const data = await queryAnalytics(req.tenant!.companyId, from, to, q);
    const csv = formatCsv(
      ['Date', 'Category', 'Type', 'Bill #', 'Vendor', 'Amount (CAD)', 'Litres', 'Qty', 'Unit', 'Status', 'Driver', 'Vehicle'],
      data.billDetails.map((b) => [b.billDate, b.category, b.billType, b.billNumber, b.vendor, b.amount, b.litres, b.quantityValue, b.quantityUnit, b.status, b.driver, b.vehicle]),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="veloce-bills-report.csv"');
    res.send(csv);
  } catch (error) { next(error); }
});

operationsRouter.get('/company/preferences', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const [rows, region] = await Promise.all([
      prisma.appSetting.findMany({ where: { companyId, key: { in: ['currency', 'app_name', 'support_email'] } } }),
      companyRegion(companyId),
    ]);
    const map = Object.fromEntries(rows.map((r) => [r.key, String(r.value ?? '')]));
    res.json({
      currency: map.currency || 'CAD',
      appName: map.app_name || 'DP FleetCore',
      timezone: region.timeZone,
      country: region.country,
      supportEmail: map.support_email || 'info@dpfleetcore.com',
    });
  } catch (error) { next(error); }
});

const DEFAULT_JOB_TYPES = ['Excavation', 'Asphalte/Planage', 'Béton liquide', 'Gros calibre', 'Double', 'Neige'] as const;

operationsRouter.get('/job-types', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const setting = await prisma.appSetting.findUnique({
      where: { companyId_key: { companyId: req.tenant!.companyId, key: 'job_types' } },
    });
    const custom = Array.isArray(setting?.value)
      ? setting.value.filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
      : [];
    res.json({ items: [...new Set([...DEFAULT_JOB_TYPES, ...custom])] });
  } catch (error) { next(error); }
});

operationsRouter.post('/job-types', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    const { name } = z.object({ name: z.string().trim().min(2).max(64) }).parse(req.body);
    const companyId = req.tenant!.companyId;
    const current = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId, key: 'job_types' } } });
    const saved = Array.isArray(current?.value)
      ? current.value.filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
      : [];
    const existing = [...DEFAULT_JOB_TYPES, ...saved].find((value) => value.localeCompare(name, undefined, { sensitivity: 'accent' }) === 0);
    const resolvedName = existing ?? name;
    const nextTypes = existing ? saved : [...saved, name];
    await prisma.appSetting.upsert({
      where: { companyId_key: { companyId, key: 'job_types' } },
      create: { id: ulid(), companyId, key: 'job_types', value: nextTypes },
      update: { value: nextTypes },
    });
    if (!existing) await writeAudit({ req, action: 'JOB_TYPE_CREATED', entityType: 'AppSetting', newValue: { name } });
    res.status(existing ? 200 : 201).json({ name: resolvedName, items: [...new Set([...DEFAULT_JOB_TYPES, ...nextTypes])] });
  } catch (error) { next(error); }
});

operationsRouter.post('/app-settings/test-email', requireAuth, requireTenant, requireAbility('settings'), async (req, res, next) => {
  try {
    const { to } = z.object({ to: z.string().email().max(254) }).parse(req.body);
    const company = await prisma.company.findUnique({ where: { id: req.tenant!.companyId }, select: { tradingName: true, legalName: true } });
    const sent = await sendTestEmail(to, company?.tradingName || company?.legalName || 'DP FleetCore');
    if (!sent) throw new AppError(502, 'EMAIL_SEND_FAILED', 'email.sendFailed');
    res.json({ ok: true, from: 'info@dpfleetcore.com', to });
  } catch (error) { next(error); }
});

operationsRouter.get('/app-settings', requireAuth, requireTenant, requireAbility('settings'), async (req, res, next) => {
  try { res.json({ items: await prisma.appSetting.findMany({ where: { companyId: req.tenant!.companyId }, orderBy: { key: 'asc' } }) }); } catch (error) { next(error); }
});
operationsRouter.put('/app-settings/:key', requireAuth, requireTenant, requireAbility('settings'), async (req, res, next) => {
  try {
    const key = z.string().regex(/^[a-z0-9_.-]+$/i).max(96).parse(req.params.key);
    const { value } = z.object({ value: z.unknown() }).parse(req.body);
    const setting = await prisma.appSetting.upsert({ where: { companyId_key: { companyId: req.tenant!.companyId, key } }, create: { id: ulid(), companyId: req.tenant!.companyId, key, value: value as Prisma.InputJsonValue }, update: { value: value as Prisma.InputJsonValue } });
    await writeAudit({ req, action: 'SETTING_UPDATED', entityType: 'AppSetting', entityId: setting.id, newValue: { key, value } });
    res.json(setting);
  } catch (error) { next(error); }
});

// ── Profile Avatar Upload & Retrieval (Driver & Staff) ─────────────────────
const AVATAR_MIME_EXT: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const AVATAR_EXT_MIME: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

operationsRouter.post('/profile/avatar', requireAuth, uploadFile.single('file'), async (req, res, next) => {
  try {
    const file = (req as unknown as { file?: { originalname: string; mimetype: string; size: number; buffer: Buffer } }).file;
    if (!file) throw new AppError(400, 'FILE_REQUIRED', 'upload.fileRequired');
    const ext = AVATAR_MIME_EXT[file.mimetype];
    if (!ext) throw new AppError(415, 'UNSUPPORTED_IMAGE', 'upload.unsupportedType');
    if (file.size > 5 * 1024 * 1024) throw new AppError(413, 'FILE_TOO_LARGE', 'upload.tooLarge');

    const userId = req.principal!.userId;
    const avatarDir = path.join(STORAGE_ROOT, 'avatars');
    await fs.mkdir(avatarDir, { recursive: true });

    // Remove any previous avatar with another extension
    await Promise.all(
      Object.values(AVATAR_MIME_EXT).map((e) =>
        fs.unlink(path.join(avatarDir, `${userId}.${e}`)).catch(() => undefined),
      ),
    );

    await fs.writeFile(path.join(avatarDir, `${userId}.${ext}`), file.buffer);
    res.status(201).json({ ok: true, updatedAt: Date.now() });
  } catch (error) { next(error); }
});

operationsRouter.get('/profile/avatar', requireAuth, async (req, res, next) => {
  try {
    const userId = req.principal!.userId;
    const avatarDir = path.join(STORAGE_ROOT, 'avatars');
    for (const [ext, mime] of Object.entries(AVATAR_EXT_MIME)) {
      const target = path.join(avatarDir, `${userId}.${ext}`);
      try {
        const buf = await fs.readFile(target);
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'no-store');
        res.send(buf);
        return;
      } catch {
        /* try next extension */
      }
    }
    res.status(404).end();
  } catch (error) { next(error); }
});

operationsRouter.delete('/profile/avatar', requireAuth, async (req, res, next) => {
  try {
    const userId = req.principal!.userId;
    const avatarDir = path.join(STORAGE_ROOT, 'avatars');
    await Promise.all(
      Object.keys(AVATAR_EXT_MIME).map((e) => fs.unlink(path.join(avatarDir, `${userId}.${e}`)).catch(() => undefined)),
    );
    res.json({ ok: true });
  } catch (error) { next(error); }
});
const jobBillExportQuery = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  driverId: z.string().min(1).max(64).optional(),
  jobId: z.string().min(1).max(64).optional(),
  status: z.enum(['submitted', 'approved', 'rejected']).optional(),
  /** Same values as the page's category filter: a bill type, with_doc / no_doc, or partner_work / own_fleet. */
  billType: z.string().min(1).max(32).optional(),
  /** One partner's work only (partner name as configured). */
  partner: z.string().trim().min(1).max(120).optional(),
  q: z.string().trim().max(120).optional(),
});

const JOB_BILL_TAXES_KEY = 'job_bill_taxes';

async function jobBillTaxes(companyId: string): Promise<JobBillTaxSettings> {
  const row = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId, key: JOB_BILL_TAXES_KEY } } });
  return normalizeJobBillTaxes(row?.value);
}

/** Job Bills deduction & taxes (company setting). Readable by staff who see Job Bills. */
operationsRouter.get('/bills/tax-settings', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    res.json({ ...(await jobBillTaxes(req.tenant!.companyId)), canEdit: req.principal!.abilities.has('settings') });
  } catch (error) { next(error); }
});

const percent = z.number().min(0).max(100).refine((n) => Math.round(n * 1000) === n * 1000, 'At most 3 decimals');
operationsRouter.put('/bills/tax-settings', requireAuth, requireTenant, requireAbility('settings'), async (req, res, next) => {
  try {
    const body = z.object({
      enabled: z.boolean(),
      deductionLabel: z.string().trim().min(1).max(40),
      deductionPct: percent,
      gstPct: percent,
      qstPct: percent,
    }).parse(req.body);
    const companyId = req.tenant!.companyId;
    const previous = await jobBillTaxes(companyId);
    const setting = await prisma.appSetting.upsert({
      where: { companyId_key: { companyId, key: JOB_BILL_TAXES_KEY } },
      create: { id: ulid(), companyId, key: JOB_BILL_TAXES_KEY, value: body },
      update: { value: body },
    });
    await writeAudit({ req, action: 'JOB_BILL_TAXES_UPDATED', entityType: 'AppSetting', entityId: setting.id, previousValue: previous, newValue: body });
    res.json({ ...normalizeJobBillTaxes(setting.value), canEdit: true });
  } catch (error) { next(error); }
});

/**
 * Look of docs/Dulan.xlsx: blue header (#6D9EEB) with medium light-grey borders, Calibri 11,
 * left-aligned cells. Rows have no yellow highlight.
 */
const XLSX_FONT = { name: 'Calibri', family: 2, size: 11, color: { argb: 'FF000000' } };
const XLSX_HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6D9EEB' }, bgColor: { argb: 'FF6D9EEB' } };
const XLSX_HEADER_BORDER_SIDE: Partial<ExcelJS.Border> = { style: 'medium', color: { argb: 'FFCCCCCC' } };

const ACCOUNTING_FMT = '_("$"* #,##0.00_);_("$"* (#,##0.00);_("$"* "-"??_);_(@_)';

/** Job Bills as a real .xlsx in the manual workbook layout (docs/Dulan.xlsx). Tenant-scoped, staff only. */
operationsRouter.get('/bills/export.xlsx', requireAuth, requireTenant, requireAbility('dispatch'), async (req, res, next) => {
  try {
    if (req.principal!.veloceRole === 'driver') throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    const companyId = req.tenant!.companyId;
    const query = jobBillExportQuery.parse(req.query);
    const where: Prisma.BillReceiptWhereInput = {
      companyId,
      receiptCategory: 'job',
      ...(query.driverId ? { driverId: query.driverId } : {}),
      ...(query.jobId ? { jobId: query.jobId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.billType === 'with_doc' ? { filePath: { not: null } }
        : query.billType === 'no_doc' ? { filePath: null }
        : query.billType === 'partner_work' ? { partnerName: { not: null } }
        : query.billType === 'own_fleet' ? { partnerName: null }
        : query.billType ? { billType: query.billType } : {}),
      ...(query.partner ? { partnerName: query.partner } : {}),
      ...(query.from || query.to
        ? { billDate: { ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}), ...(query.to ? { lte: new Date(`${query.to}T00:00:00.000Z`) } : {}) } }
        : {}),
      ...(query.q
        ? { OR: ['vendor', 'billNumber', 'supplierName', 'customerName', 'workPlace', 'jobNumberRef', 'productComment', 'supplierInvoiceNumber', 'customerInvoiceNumber', 'notes', 'partnerName', 'partnerMessage']
            .map((field) => ({ [field]: { contains: query.q } })) }
        : {}),
    };
    const bills = await prisma.billReceipt.findMany({ where, orderBy: [{ billDate: 'asc' }, { createdAt: 'asc' }], take: 50_000 });
    const vehicleIds = [...new Set(bills.map((bill) => bill.vehicleId).filter((value): value is string => Boolean(value)))];
    const jobIds = [...new Set(bills.map((bill) => bill.jobId).filter((value): value is string => Boolean(value)))];
    const driverIds = [...new Set(bills.map((bill) => bill.driverId).filter((value): value is string => Boolean(value)))];
    const [vehicles, jobs, billDrivers] = await Promise.all([
      prisma.truck.findMany({ where: { companyId, id: { in: vehicleIds } }, select: { id: true, plate: true, unitNumber: true } }),
      prisma.job.findMany({ where: { companyId, id: { in: jobIds } }, select: { id: true, jobNumber: true, title: true } }),
      prisma.driver.findMany({ where: { companyId, id: { in: driverIds } }, select: { id: true, fullName: true } }),
    ]);
    const vehicleMap = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
    const jobMap = new Map(jobs.map((job) => [job.id, job]));
    const driverMap = new Map(billDrivers.map((driver) => [driver.id, driver]));

    const taxes = await jobBillTaxes(companyId);
    const columns = jobBillColumnsFor(taxes);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DP FleetCore';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Job Bills', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = columns.map((column) => ({ header: column.header, key: column.key, width: column.width }));
    const colIndex = (key: string) => columns.findIndex((column) => column.key === key) + 1;
    const letter = (key: string) => sheet.getColumn(colIndex(key)).letter;

    for (const bill of bills) {
      const vehicle = bill.vehicleId ? vehicleMap.get(bill.vehicleId) : undefined;
      const row = jobBillRowWithTaxes({
        ...bill,
        jobNumber: bill.jobId ? jobMap.get(bill.jobId)?.jobNumber ?? null : null,
        jobTitle: bill.jobId ? jobMap.get(bill.jobId)?.title ?? null : null,
        driverName: bill.driverId ? driverMap.get(bill.driverId)?.fullName ?? null : null,
        truckPlate: vehicle?.plate ?? null,
        truckUnit: vehicle?.unitNumber ?? null,
        document: bill.filePath ? bill.originalName || true : null,
      }, taxes);
      const excelRow = sheet.addRow({});
      const r = excelRow.number;
      for (const column of columns) {
        const value = row[column.key];
        const cell = excelRow.getCell(column.key);
        if (column.kind === 'date') {
          cell.value = typeof value === 'string' ? new Date(`${value}T00:00:00.000Z`) : null;
          cell.numFmt = 'yyyy-mm-dd;@';
        } else if (column.kind === 'money') {
          cell.value = typeof value === 'number' ? value : null;
          cell.numFmt = ACCOUNTING_FMT;
        } else if (column.kind === 'number') {
          cell.value = typeof value === 'number' ? value : null;
        } else if (column.key === 'billNumber' && typeof value === 'string' && /^[1-9]\d{0,14}$/.test(value)) {
          cell.value = Number(value); // the workbook stores bill numbers as numbers
          cell.numFmt = '0';
        } else {
          cell.value = value ?? null;
        }
        cell.font = XLSX_FONT;
        cell.alignment = { horizontal: 'left' };
      }
      // Deduction & taxes as live formulas on the line's total (no TOTAL column in the sheet any more,
      // so the total itself is the literal computed value).
      if (taxes.enabled && typeof row.invoiceTotal === 'number') {
        const total = String(row.invoiceTotal);
        const net = `${letter('netTotal')}${r}`;
        excelRow.getCell('deduction').value = { formula: `${total}*${taxes.deductionPct}/100`, result: row.deduction as number };
        excelRow.getCell('netTotal').value = { formula: `${total}-${letter('deduction')}${r}`, result: row.netTotal as number };
        excelRow.getCell('gst').value = { formula: `${net}*${taxes.gstPct}/100`, result: row.gst as number };
        excelRow.getCell('qst').value = { formula: `${net}*${taxes.qstPct}/100`, result: row.qst as number };
        excelRow.getCell('totalWithTax').value = { formula: `SUM(${net}:${letter('qst')}${r})`, result: row.totalWithTax as number };
      }
    }

    // Header styled like docs/Dulan.xlsx (every column, including tax and app fields).
    const header = sheet.getRow(1);
    header.height = 29.4;
    for (let c = 1; c <= columns.length; c += 1) {
      const cell = header.getCell(c);
      cell.font = { ...XLSX_FONT, bold: true };
      cell.fill = XLSX_HEADER_FILL;
      cell.alignment = { horizontal: 'left', wrapText: true };
      cell.border = { top: XLSX_HEADER_BORDER_SIDE, left: XLSX_HEADER_BORDER_SIDE, bottom: XLSX_HEADER_BORDER_SIDE, right: XLSX_HEADER_BORDER_SIDE };
    }
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: columns.length } };

    const buffer = await workbook.xlsx.writeBuffer();
    const range = [query.from, query.to].filter(Boolean).join('_to_');
    const filename = `${req.tenant!.companySlug}-job-bills${range ? `-${range}` : ''}.xlsx`.replace(/[^\w.-]+/g, '-');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(buffer));
  } catch (error) { next(error); }
});
