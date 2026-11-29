import { Router } from 'express';
import { AssignmentStatus, TimeEventType } from '@prisma/client';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { aggregateJobStatus, type AssignmentStatus as DomainAssignmentStatus } from '../domain/status/assignment.ts';
import { computeAssignmentDurations, type TimeEvent as DomainTimeEvent } from '../domain/time/engine.ts';
import { reconcileOfflineBatch } from '../domain/sync/offline.ts';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';

export const timeGpsRouter = Router();

const timeEventInputSchema = z.object({
  idempotencyKey: z.string().min(8).max(64),
  assignmentId: z.string().min(1),
  type: z.enum(['EN_ROUTE', 'START_JOB', 'BREAK_START', 'BREAK_END', 'FINISH_JOB']),
  deviceAt: z.coerce.number().int().positive(),
});

async function processTimeBatch(
  req: import('express').Request,
  events: Array<z.infer<typeof timeEventInputSchema>>,
) {
  const driverId = req.principal!.driverId;
  if (!driverId) throw new AppError(403, 'DRIVER_PROFILE_REQUIRED', 'driver.profileRequired');

  const byAssignment = new Map<string, Array<z.infer<typeof timeEventInputSchema>>>();
  for (const e of events) {
    const arr = byAssignment.get(e.assignmentId) ?? [];
    arr.push(e);
    byAssignment.set(e.assignmentId, arr);
  }

  const allOutcomes: Array<{ idempotencyKey: string; outcome: string; reason?: string }> = [];

  const companyId = req.tenant!.companyId;
  for (const [assignmentId, batch] of byAssignment) {
    const assignment = await prisma.jobAssignment.findFirst({
      where: { id: assignmentId, companyId },
      include: { timeEvents: { where: { supersededById: null }, orderBy: { deviceAt: 'asc' } } },
    });

    if (!assignment) {
      for (const e of batch) allOutcomes.push({ idempotencyKey: e.idempotencyKey, outcome: 'CONFLICT', reason: 'ASSIGNMENT_NOT_FOUND' });
      continue;
    }

    const existingDomainEvents: DomainTimeEvent[] = assignment.timeEvents.map((e) => ({
      id: e.id,
      idempotencyKey: e.idempotencyKey,
      assignmentId: e.assignmentId,
      driverId: e.driverId,
      type: e.type,
      deviceAt: e.deviceAt.getTime(),
      serverAt: e.serverAt.getTime(),
    }));

    const nowMs = Date.now();
    const incoming: DomainTimeEvent[] = batch.map((e) => ({
      id: ulid(),
      idempotencyKey: e.idempotencyKey,
      assignmentId: e.assignmentId,
      driverId,
      type: e.type,
      deviceAt: e.deviceAt,
      serverAt: nowMs,
    }));

    const reconciled = reconcileOfflineBatch(
      {
        assignmentId: assignment.id,
        driverId,
        baseStatus: assignment.status === AssignmentStatus.CANCELLED ? 'CANCELLED' : 'ASSIGNED',
        currentDriverId: assignment.driverId ?? '',
      },
      existingDomainEvents,
      incoming,
    );

    const acceptedKeys = new Set(reconciled.accepted.map((a) => a.idempotencyKey));
    const toInsert = batch.filter((e) => acceptedKeys.has(e.idempotencyKey));

    if (toInsert.length > 0) {
      const merged = [...existingDomainEvents, ...reconciled.accepted];
      const { durations } = computeAssignmentDurations(merged, 'ASSIGNED');
      await prisma.$transaction(async (tx) => {
        for (const e of toInsert) {
          await tx.timeEvent.create({
            data: {
              id: ulid(),
              companyId,
              idempotencyKey: e.idempotencyKey,
              assignmentId: e.assignmentId,
              driverId,
              type: e.type as TimeEventType,
              deviceAt: new Date(e.deviceAt),
              latitude: null,
              longitude: null,
              accuracyM: null,
              permissionState: 'UNAVAILABLE',
              syncStatus: 'ONLINE',
              syncOutcome: 'ACCEPTED',
            },
          });
        }

        const nextStatus = durations.status as AssignmentStatus;
        await tx.jobAssignment.update({
          where: { id: assignmentId },
          data: {
            status: nextStatus,
            travelSec: durations.travelSec,
            netWorkSec: durations.netWorkSec,
            breakSec: durations.breakSec,
            version: { increment: 1 },
          },
        });

        await tx.assignmentStatusHistory.create({
          data: {
            id: ulid(),
            assignmentId,
            fromStatus: assignment.status,
            toStatus: nextStatus,
            cause: 'TIME_EVENT',
            actorId: req.principal!.userId,
          },
        });

        const siblings = await tx.jobAssignment.findMany({ where: { jobId: assignment.jobId }, select: { status: true } });
        const agg = aggregateJobStatus(siblings.map((s) => s.status as DomainAssignmentStatus));
        await tx.job.update({ where: { id: assignment.jobId }, data: { status: agg as AssignmentStatus } });
      });
    }

    for (const o of reconciled.results) {
      allOutcomes.push({ idempotencyKey: o.idempotencyKey, outcome: o.outcome, ...(o.reason ? { reason: o.reason } : {}) });
    }
  }

  return allOutcomes;
}

timeGpsRouter.post('/time-events', requireAuth, requireTenant, requirePermission('time.record.own'), async (req, res, next) => {
  try {
    const ev = timeEventInputSchema.parse(req.body);
    const outcomes = await processTimeBatch(req, [ev]);
    res.status(201).json({ outcome: outcomes[0] });
  } catch (err) {
    next(err);
  }
});

// ── GPS Tracking (authorized periods only, no fake coordinates) ────────────
// ── Time Correction Requests ───────────────────────────────────────────────
timeGpsRouter.get('/time-corrections', requireAuth, async (req, res, next) => {
  try {
    const isOffice = req.principal!.permissions.has('time.read.all');
    const items = await prisma.timeCorrectionRequest.findMany({
      where: isOffice ? {} : { driverId: req.principal!.driverId ?? '__none__' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

timeGpsRouter.post('/time-corrections', requireAuth, requirePermission('time.correction.request.own'), async (req, res, next) => {
  try {
    const driverId = req.principal!.driverId;
    if (!driverId) throw new AppError(403, 'DRIVER_PROFILE_REQUIRED', 'driver.profileRequired');
    const body = z
      .object({
        assignmentId: z.string().nullable().optional(),
        kind: z.enum(['ADJUST_EVENT', 'ADD_EVENT', 'MISSING_SHIFT', 'REMOVE_EVENT']),
        proposed: z.record(z.string(), z.unknown()),
        reason: z.string().min(3).max(1000),
      })
      .parse(req.body);

    const created = await prisma.timeCorrectionRequest.create({
      data: {
        id: ulid(),
        assignmentId: body.assignmentId ?? null,
        driverId,
        kind: body.kind,
        proposed: body.proposed as never,
        reason: body.reason,
        requestedById: req.principal!.userId,
      },
    });
    await writeAudit({ req, action: 'TIME_CORRECTION_REQUESTED', entityType: 'TimeCorrectionRequest', entityId: created.id, reason: body.reason });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});
