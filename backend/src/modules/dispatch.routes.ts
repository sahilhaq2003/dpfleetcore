import { Router } from 'express';
import { AssignmentStatus, TruckStatus } from '@prisma/client';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { checkAssignment, recommendTrucks, resolveConflicts, type Booking, type TruckInfo } from '../domain/dispatch/conflicts.ts';
import { aggregateJobStatus, type AssignmentStatus as DomainAssignmentStatus } from '../domain/status/assignment.ts';
import { driverPatchViolations } from '../domain/rbac/permissions.ts';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { createNotification, writeAudit } from '../services/audit.ts';

export const dispatchRouter = Router();

const stopSchema = z.object({
  kind: z.enum(['PICKUP', 'SITE', 'DUMP', 'OTHER']),
  addressText: z.string().max(255).nullable().optional(),
  instructions: z.string().max(2000).nullable().optional(),
});

const jobCreateSchema = z.object({
  clientId: z.string().nullable().optional(),
  clientNameSnapshot: z.string().max(160).nullable().optional(),
  clientReference: z.string().max(64).nullable().optional(),
  projectName: z.string().max(160).nullable().optional(),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requestedStartAt: z.string().datetime().nullable().optional(),
  materialText: z.string().max(160).nullable().optional(),
  workTypeId: z.string().nullable().optional(),
  equipmentTypeId: z.string().nullable().optional(),
  trucksRequested: z.coerce.number().int().min(1).max(50).nullable().optional(),
  billingMethodId: z.string().nullable().optional(),
  foremanName: z.string().max(160).nullable().optional(),
  foremanContact: z.string().max(64).nullable().optional(),
  safetyInstructions: z.string().max(4000).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  originalSms: z.string().max(8000).nullable().optional(),
  stops: z.array(stopSchema).default([]),
});

async function nextJobNumber(companyId: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const count = await prisma.job.count({ where: { companyId } });
  return `VF-${year}-${String(count + 1).padStart(5, '0')}`;
}

dispatchRouter.get('/jobs', requireAuth, requireTenant, requirePermission('jobs.read.all'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const q = String(req.query.q ?? '').trim();
    const status = req.query.status ? String(req.query.status) : undefined;
    const clientId = req.query.clientId ? String(req.query.clientId) : undefined;
    const from = req.query.from ? new Date(String(req.query.from)) : undefined;
    const to = req.query.to ? new Date(String(req.query.to)) : undefined;

    const items = await prisma.job.findMany({
      where: {
        companyId,
        ...(status && Object.values(AssignmentStatus).includes(status as AssignmentStatus)
          ? { status: status as AssignmentStatus }
          : {}),
        ...(clientId ? { clientId } : {}),
        ...(from || to ? { serviceDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
        ...(q
          ? {
              OR: [
                { jobNumber: { contains: q } },
                { clientReference: { contains: q } },
                { clientNameSnapshot: { contains: q } },
                { projectName: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        client: { select: { id: true, name: true } },
        stops: { orderBy: { sequence: 'asc' } },
        assignments: {
          orderBy: { sequence: 'asc' },
          include: {
            driver: { select: { id: true, fullName: true, employeeNo: true } },
            truck: { select: { id: true, unitNumber: true, plate: true, status: true } },
            _count: { select: { tickets: true, documents: true } },
          },
        },
      },
      orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

dispatchRouter.post('/jobs', requireAuth, requireTenant, requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const data = jobCreateSchema.parse(req.body);
    const [client, workType, eqType] = await Promise.all([
      data.clientId ? prisma.client.findFirst({ where: { id: data.clientId, companyId } }) : null,
      data.workTypeId ? prisma.workType.findUnique({ where: { id: data.workTypeId } }) : null,
      data.equipmentTypeId ? prisma.equipmentType.findUnique({ where: { id: data.equipmentTypeId } }) : null,
    ]);
    if (data.clientId && !client) throw new AppError(404, 'CLIENT_NOT_FOUND', 'client.notFound');

    const jobNumber = await nextJobNumber(companyId);
    const created = await prisma.$transaction(async (tx) => {
      const job = await tx.job.create({
        data: {
          id: ulid(),
          companyId,
          jobNumber,
          clientId: client?.id ?? null,
          clientNameSnapshot: client?.name ?? data.clientNameSnapshot ?? null,
          clientReference: data.clientReference ?? null,
          projectName: data.projectName ?? null,
          serviceDate: new Date(`${data.serviceDate}T00:00:00.000Z`),
          requestedStartAt: data.requestedStartAt ? new Date(data.requestedStartAt) : null,
          materialText: data.materialText ?? null,
          workTypeId: workType?.id ?? null,
          workTypeLabelSnapshot: workType?.labelFr ?? null,
          equipmentTypeId: eqType?.id ?? null,
          equipmentLabelSnapshot: eqType?.labelFr ?? null,
          trucksRequested: data.trucksRequested ?? 1,
          billingMethodId: data.billingMethodId ?? null,
          foremanName: data.foremanName ?? null,
          foremanContact: data.foremanContact ?? null,
          safetyInstructions: data.safetyInstructions ?? null,
          notes: data.notes ?? null,
          originalSms: data.originalSms ?? null,
          status: AssignmentStatus.DRAFT,
          createdById: req.principal!.userId,
          stops: {
            create: data.stops.map((s, idx) => ({
              id: ulid(),
              sequence: idx + 1,
              kind: s.kind,
              addressText: s.addressText ?? null,
              instructions: s.instructions ?? null,
            })),
          },
        },
        include: { stops: true, assignments: true },
      });
      await writeAudit({ req, action: 'JOB_CREATED', entityType: 'Job', entityId: job.id, newValue: { jobNumber: job.jobNumber, client: job.clientNameSnapshot } }, tx);
      return job;
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

dispatchRouter.post('/jobs/:id/duplicate', requireAuth, requireTenant, requirePermission('jobs.create'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const src = await prisma.job.findFirst({
      where: { id: String(req.params.id), companyId },
      include: { stops: { orderBy: { sequence: 'asc' } } },
    });
    if (!src) throw new AppError(404, 'NOT_FOUND', 'job.notFound');

    const serviceDateStr =
      typeof req.body?.serviceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.serviceDate)
        ? req.body.serviceDate
        : new Date().toISOString().slice(0, 10);

    const jobNumber = await nextJobNumber(companyId);
    const copy = await prisma.$transaction(async (tx) => {
      const created = await tx.job.create({
        data: {
          id: ulid(),
          companyId,
          jobNumber,
          clientId: src.clientId,
          clientNameSnapshot: src.clientNameSnapshot,
          clientReference: src.clientReference,
          projectName: src.projectName,
          serviceDate: new Date(`${serviceDateStr}T00:00:00.000Z`),
          materialText: src.materialText,
          workTypeId: src.workTypeId,
          workTypeLabelSnapshot: src.workTypeLabelSnapshot,
          equipmentTypeId: src.equipmentTypeId,
          equipmentLabelSnapshot: src.equipmentLabelSnapshot,
          trucksRequested: src.trucksRequested,
          billingMethodId: src.billingMethodId,
          foremanName: src.foremanName,
          foremanContact: src.foremanContact,
          safetyInstructions: src.safetyInstructions,
          notes: src.notes,
          status: AssignmentStatus.DRAFT,
          duplicatedFromId: src.id,
          createdById: req.principal!.userId,
          stops: {
            create: src.stops.map((s) => ({
              id: ulid(),
              sequence: s.sequence,
              kind: s.kind,
              addressText: s.addressText,
              instructions: s.instructions,
            })),
          },
        },
        include: { stops: true, assignments: true },
      });
      await writeAudit({ req, action: 'JOB_DUPLICATED', entityType: 'Job', entityId: created.id, newValue: { from: src.id, jobNumber } }, tx);
      return created;
    });
    res.status(201).json(copy);
  } catch (err) {
    next(err);
  }
});

dispatchRouter.post('/jobs/:id/cancel', requireAuth, requireTenant, requirePermission('jobs.cancel'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const reason = z.object({ reason: z.string().min(1).max(500) }).parse(req.body).reason;
    const updated = await prisma.$transaction(async (tx) => {
      const job = await tx.job.findFirst({ where: { id, companyId }, include: { assignments: true } });
      if (!job) throw new AppError(404, 'NOT_FOUND', 'job.notFound');

      await tx.jobAssignment.updateMany({
        where: { jobId: id, status: { not: AssignmentStatus.CANCELLED } },
        data: { status: AssignmentStatus.CANCELLED, version: { increment: 1 } },
      });

      const truckIds = [...new Set(job.assignments.map((a) => a.truckId).filter((v): v is string => Boolean(v)))];
      for (const truckId of truckIds) {
        const otherLive = await tx.jobAssignment.count({
          where: {
            truckId,
            jobId: { not: id },
            status: { in: ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK'] },
          },
        });
        if (otherLive === 0) {
          await tx.truck.updateMany({
            where: { id: truckId, status: TruckStatus.ASSIGNED },
            data: { status: TruckStatus.AVAILABLE },
          });
        }
      }

      const nextJob = await tx.job.update({
        where: { id },
        data: { status: AssignmentStatus.CANCELLED, cancelledAt: new Date(), cancelReason: reason, version: { increment: 1 } },
      });
      await writeAudit({ req, action: 'JOB_CANCELLED', entityType: 'Job', entityId: id, reason }, tx);
      return nextJob;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ── Multi-Truck Assignment with Conflict Safeguards (AT-02, AT-07, AT-08) ─
const assignSchema = z.object({
  driverId: z.string().min(1),
  truckId: z.string().min(1),
  plannedStartAt: z.string().datetime().optional(),
  plannedEndAt: z.string().datetime().optional(),
  overrideReason: z.string().max(500).optional(),
});

dispatchRouter.post('/jobs/:id/assignments', requireAuth, requireTenant, requirePermission('jobs.assign'), async (req, res, next) => {
  try {
    const jobId = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const dryRun = req.query.dryRun === 'true';
    const input = assignSchema.parse(req.body);

    const job = await prisma.job.findFirst({ where: { id: jobId, companyId }, include: { assignments: true } });
    if (!job) throw new AppError(404, 'NOT_FOUND', 'job.notFound');

    const [driver, truck] = await Promise.all([
      prisma.driver.findFirst({ where: { id: input.driverId, companyId } }),
      prisma.truck.findFirst({ where: { id: input.truckId, companyId }, include: { equipmentType: true } }),
    ]);
    if (!driver || !driver.active) throw new AppError(404, 'DRIVER_NOT_FOUND', 'driver.notFound');
    if (!truck || !truck.active) throw new AppError(404, 'TRUCK_NOT_FOUND', 'truck.notFound');

    const startMs = input.plannedStartAt
      ? new Date(input.plannedStartAt).getTime()
      : job.requestedStartAt?.getTime() ?? job.serviceDate.getTime() + 6 * 3600_000;
    const endMs = input.plannedEndAt ? new Date(input.plannedEndAt).getTime() : startMs + 8 * 3600_000;

    const activeAssignments = await prisma.jobAssignment.findMany({
      where: {
        companyId,
        status: { in: ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK'] },
        OR: [{ driverId: driver.id }, { truckId: truck.id }, { jobId }],
      },
    });

    const existingBookings: Booking[] = activeAssignments.map((a) => ({
      assignmentId: a.id,
      jobId: a.jobId,
      driverId: a.driverId,
      truckId: a.truckId,
      startAt: a.plannedStartAt?.getTime() ?? startMs,
      endAt: a.plannedEndAt?.getTime() ?? (a.plannedStartAt?.getTime() ?? startMs) + 8 * 3600_000,
      cancelled: a.status === AssignmentStatus.CANCELLED,
    }));

    const truckInfo: TruckInfo = {
      id: truck.id,
      status: truck.status,
      equipmentTypeId: truck.equipmentTypeId,
      compatibleEquipmentTypeIds: Array.isArray(truck.equipmentType.compatibleWith)
        ? (truck.equipmentType.compatibleWith as string[])
        : [],
      maintenanceWindows: [],
    };

    const conflicts = checkAssignment(
      {
        assignmentId: null,
        jobId,
        driverId: driver.id,
        driverActive: driver.active,
        truckId: truck.id,
        requiredEquipmentTypeId: job.equipmentTypeId,
        startAt: startMs,
        endAt: endMs,
      },
      existingBookings,
      truckInfo,
    );

    if (dryRun) {
      res.json({ conflicts });
      return;
    }

    const decision = resolveConflicts(conflicts, {
      hasOverridePermission: req.principal!.permissions.has('jobs.override_conflict'),
      reason: input.overrideReason ?? null,
    });

    if (!decision.allowed) {
      throw new AppError(409, 'ASSIGNMENT_CONFLICT', 'dispatch.conflict', { conflicts: decision.blocking });
    }

    const created = await prisma.$transaction(async (tx) => {
      const seq = (job.assignments.reduce((m, a) => Math.max(m, a.sequence), 0) || 0) + 1;
      const assignment = await tx.jobAssignment.create({
        data: {
          id: ulid(),
          companyId,
          jobId,
          sequence: seq,
          driverId: driver.id,
          truckId: truck.id,
          plannedStartAt: new Date(startMs),
          plannedEndAt: new Date(endMs),
          status: AssignmentStatus.ASSIGNED,
          overrideReason: decision.requiresAudit ? (input.overrideReason ?? null) : null,
          overrideById: decision.requiresAudit ? req.principal!.userId : null,
        },
        include: {
          driver: { select: { id: true, fullName: true, userId: true } },
          truck: { select: { id: true, unitNumber: true, plate: true, status: true } },
        },
      });

      await tx.assignmentStatusHistory.create({
        data: {
          id: ulid(),
          assignmentId: assignment.id,
          fromStatus: null,
          toStatus: AssignmentStatus.ASSIGNED,
          cause: 'OFFICE_ACTION',
          actorId: req.principal!.userId,
        },
      });

      if (truck.status === TruckStatus.AVAILABLE) {
        await tx.truck.update({ where: { id: truck.id }, data: { status: TruckStatus.ASSIGNED } });
      }

      const allStatuses = [...job.assignments.map((a) => a.status as DomainAssignmentStatus), 'ASSIGNED' as DomainAssignmentStatus];
      const nextJobStatus = aggregateJobStatus(allStatuses);
      await tx.job.update({
        where: { id: jobId },
        data: { status: nextJobStatus as AssignmentStatus, version: { increment: 1 } },
      });

      if (driver.userId) {
        await createNotification(
          {
            userId: driver.userId,
            eventType: 'JOB_ASSIGNED',
            entityType: 'JobAssignment',
            entityId: assignment.id,
            payload: { jobNumber: job.jobNumber, client: job.clientNameSnapshot, truck: truck.unitNumber },
          },
          tx,
        );
      }

      await writeAudit(
        {
          req,
          action: decision.requiresAudit ? 'ASSIGNMENT_CREATED_WITH_OVERRIDE' : 'ASSIGNMENT_CREATED',
          entityType: 'JobAssignment',
          entityId: assignment.id,
          newValue: { jobId, driverId: driver.id, truckId: truck.id, conflicts },
          reason: input.overrideReason ?? null,
        },
        tx,
      );

      return assignment;
    });

    res.status(201).json({ assignment: created, conflicts, overridden: decision.requiresAudit });
  } catch (err) {
    next(err);
  }
});

// Driver completion quantities or office patch
dispatchRouter.patch('/assignments/:id', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const assignment = await prisma.jobAssignment.findFirst({ where: { id, companyId: req.tenant!.companyId } });
    if (!assignment) throw new AppError(404, 'NOT_FOUND', 'assignment.notFound');

    const isDriverOnly = req.principal!.roles.includes('DRIVER') && !req.principal!.permissions.has('jobs.assign');
    if (isDriverOnly) {
      if (assignment.driverId !== req.principal!.driverId) {
        throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
      }
      const violations = driverPatchViolations((req.body ?? {}) as Record<string, unknown>);
      if (violations.length > 0) {
        throw new AppError(403, 'DRIVER_FIELD_FORBIDDEN', 'auth.forbidden', { forbiddenFields: violations });
      }
    }

    const patchSchema = z.object({
      actualTrips: z.coerce.number().int().min(0).max(500).nullable().optional(),
      actualTonnes: z.coerce.number().min(0).max(100000).nullable().optional(),
      completionNotes: z.string().max(2000).nullable().optional(),
      pendingDocuments: z.boolean().optional(),
    });
    const body = patchSchema.parse(req.body);
    const updated = await prisma.jobAssignment.update({
      where: { id },
      data: {
        ...(body.actualTrips !== undefined ? { actualTrips: body.actualTrips } : {}),
        ...(body.actualTonnes !== undefined ? { actualTonnes: body.actualTonnes } : {}),
        ...(body.completionNotes !== undefined ? { completionNotes: body.completionNotes } : {}),
        ...(body.pendingDocuments !== undefined ? { pendingDocuments: body.pendingDocuments } : {}),
        version: { increment: 1 },
      },
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ── Dispatch Board & Smart Recommendations ─────────────────────────────────
dispatchRouter.get('/dispatch/board', requireAuth, requireTenant, requirePermission('jobs.read.all'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const fromStr = req.query.from ? String(req.query.from) : new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
    const toStr = req.query.to ? String(req.query.to) : new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
    const [jobs, trucks, drivers] = await Promise.all([
      prisma.job.findMany({
        where: {
          companyId,
          serviceDate: {
            gte: new Date(`${fromStr}T00:00:00.000Z`),
            lte: new Date(`${toStr}T23:59:59.999Z`),
          },
        },
        include: {
          stops: { orderBy: { sequence: 'asc' } },
          assignments: {
            include: {
              driver: { select: { id: true, fullName: true } },
              truck: { select: { id: true, unitNumber: true, plate: true, status: true } },
              _count: { select: { tickets: true } },
            },
          },
        },
        orderBy: [{ serviceDate: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.truck.findMany({ where: { companyId, active: true }, include: { equipmentType: true }, orderBy: { unitNumber: 'asc' } }),
      prisma.driver.findMany({ where: { companyId, active: true }, orderBy: { fullName: 'asc' } }),
    ]);
    res.json({ from: fromStr, to: toStr, jobs, trucks, drivers });
  } catch (err) {
    next(err);
  }
});

dispatchRouter.get('/dispatch/recommendations', requireAuth, requireTenant, requirePermission('jobs.assign'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const jobId = String(req.query.jobId ?? '');
    const job = await prisma.job.findFirst({ where: { id: jobId, companyId } });
    if (!job) throw new AppError(404, 'NOT_FOUND', 'job.notFound');

    const startMs = job.requestedStartAt?.getTime() ?? job.serviceDate.getTime() + 6 * 3600_000;
    const endMs = startMs + 8 * 3600_000;
    const [trucks, activeAssignments] = await Promise.all([
      prisma.truck.findMany({ where: { companyId, active: true }, include: { equipmentType: true } }),
      prisma.jobAssignment.findMany({ where: { companyId, status: { in: ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK'] } } }),
    ]);

    const bookings: Booking[] = activeAssignments.map((a) => ({
      assignmentId: a.id,
      jobId: a.jobId,
      driverId: a.driverId,
      truckId: a.truckId,
      startAt: a.plannedStartAt?.getTime() ?? startMs,
      endAt: a.plannedEndAt?.getTime() ?? (a.plannedStartAt?.getTime() ?? startMs) + 8 * 3600_000,
      cancelled: a.status === AssignmentStatus.CANCELLED,
    }));

    const recs = recommendTrucks(
      {
        assignmentId: null,
        jobId,
        driverId: null,
        driverActive: true,
        requiredEquipmentTypeId: job.equipmentTypeId,
        startAt: startMs,
        endAt: endMs,
      },
      trucks.map((t) => ({
        id: t.id,
        status: t.status,
        equipmentTypeId: t.equipmentTypeId,
        compatibleEquipmentTypeIds: Array.isArray(t.equipmentType.compatibleWith) ? (t.equipmentType.compatibleWith as string[]) : [],
        maintenanceWindows: [],
      })),
      bookings,
    );
    res.json({ items: recs });
  } catch (err) {
    next(err);
  }
});

// ── Driver's own assignments (AT-09 object-level isolation) ────────────────
dispatchRouter.get('/me/assignments', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const driverId = req.principal!.driverId;
    if (!driverId) {
      res.json({ items: [] });
      return;
    }
    const items = await prisma.jobAssignment.findMany({
      where: { companyId: req.tenant!.companyId, driverId, status: { not: AssignmentStatus.CANCELLED } },
      include: {
        job: { include: { stops: { orderBy: { sequence: 'asc' } } } },
        truck: { include: { equipmentType: true } },
        timeEvents: { where: { supersededById: null }, orderBy: { deviceAt: 'asc' } },
        documents: { orderBy: { uploadedAt: 'desc' } },
      },
      orderBy: [{ plannedStartAt: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});
