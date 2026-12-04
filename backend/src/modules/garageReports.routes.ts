import { Router } from 'express';
import { TruckStatus } from '@prisma/client';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { workOrderStep, type WorkOrderAction, type WorkOrderStatus } from '../domain/status/workflows.ts';
import { requireAbility, requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';
import { buildDashboardTrends, expiryState, needsDriver, previousPeriodEnd, todayPipeline, TREND_DAYS, type TrendDays } from '../domain/reports/trends.ts';
import { isValidTimeZone, localDateKey } from '../domain/time/zone.ts';

export const garageReportsRouter = Router();

garageReportsRouter.get('/maintenance/work-orders', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const status = req.query.status ? String(req.query.status) : undefined;
    const items = await prisma.maintenanceWorkOrder.findMany({
      where: { companyId, ...(status ? { status } : {}) },
      include: {
        truck: { include: { equipmentType: true } },
        parts: true,
        labour: true,
      },
      orderBy: { enteredAt: 'desc' },
      take: 100,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

const woCreateSchema = z.object({
  truckId: z.string().min(1),
  odometerKm: z.coerce.number().int().min(0).nullable().optional(),
  reportedIssue: z.string().min(2).max(4000),
  categoryId: z.string().nullable().optional(),
  expectedReturnAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
});

garageReportsRouter.post('/maintenance/work-orders', requireAuth, requireTenant, requirePermission('maintenance.manage'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const data = woCreateSchema.parse(req.body);
    const count = await prisma.maintenanceWorkOrder.count({ where: { companyId } });
    const number = `WO-${new Date().getUTCFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const created = await prisma.$transaction(async (tx) => {
      const truck = await tx.truck.findFirst({ where: { id: data.truckId, companyId } });
      if (!truck) throw new AppError(404, 'TRUCK_NOT_FOUND', 'truck.notFound');

      const wo = await tx.maintenanceWorkOrder.create({
        data: {
          id: ulid(),
          companyId,
          number,
          truckId: data.truckId,
          enteredAt: new Date(),
          odometerKm: data.odometerKm ?? truck.odometerKm ?? null,
          reportedIssue: data.reportedIssue,
          categoryId: data.categoryId ?? null,
          expectedReturnAt: data.expectedReturnAt ? new Date(data.expectedReturnAt) : null,
          notes: data.notes ?? null,
          status: 'OPEN',
          createdById: req.principal!.userId,
        },
        include: { truck: true },
      });

      if (truck.status !== TruckStatus.IN_GARAGE && truck.status !== TruckStatus.OUT_OF_SERVICE) {
        await tx.truck.update({ where: { id: truck.id }, data: { status: TruckStatus.IN_GARAGE, version: { increment: 1 } } });
        await tx.fleetStatusHistory.create({
          data: {
            id: ulid(),
            truckId: truck.id,
            fromStatus: truck.status,
            toStatus: TruckStatus.IN_GARAGE,
            reason: `Work order ${number}`,
            workOrderId: wo.id,
            actorId: req.principal!.userId,
          },
        });
      }

      await writeAudit({ req, action: 'WORK_ORDER_CREATED', entityType: 'MaintenanceWorkOrder', entityId: wo.id, newValue: { number, truckId: truck.id } }, tx);
      return wo;
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

garageReportsRouter.post('/maintenance/work-orders/:id/transition', requireAuth, requireTenant, requirePermission('maintenance.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const body = z
      .object({
        action: z.enum(['START', 'WAIT_PARTS', 'RESUME', 'COMPLETE']),
        workPerformed: z.string().max(4000).optional(),
        totalCost: z.coerce.number().min(0).optional(),
      })
      .parse(req.body);

    const wo = await prisma.maintenanceWorkOrder.findFirst({ where: { id, companyId } });
    if (!wo) throw new AppError(404, 'NOT_FOUND', 'workOrder.notFound');

    const step = workOrderStep(wo.status as WorkOrderStatus, body.action as WorkOrderAction);
    if (!step.ok) {
      throw new AppError(409, 'INVALID_TRANSITION', 'workOrder.invalidTransition', { from: wo.status, action: body.action });
    }

    const updated = await prisma.maintenanceWorkOrder.update({
      where: { id },
      data: {
        status: step.to,
        ...(body.workPerformed !== undefined ? { workPerformed: body.workPerformed } : {}),
        ...(body.totalCost !== undefined ? { totalCost: body.totalCost } : {}),
        ...(step.to === 'COMPLETED' ? { completedAt: new Date() } : {}),
        version: { increment: 1 },
      },
      include: { truck: true },
    });

    await writeAudit({ req, action: `WORK_ORDER_${body.action}`, entityType: 'MaintenanceWorkOrder', entityId: id, previousValue: { status: wo.status }, newValue: { status: step.to } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

garageReportsRouter.get('/maintenance/schedules', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const items = await prisma.maintenanceSchedule.findMany({
      where: { active: true, truck: { companyId: req.tenant!.companyId } },
      include: { truck: { select: { id: true, unitNumber: true, plate: true, odometerKm: true } } },
      orderBy: { nextDueAt: 'asc' },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

/** Admin dashboard “needs attention”: what a dispatcher/owner should act on now. */
garageReportsRouter.get('/reports/dashboard-attention', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const principal = req.principal!;
    if (principal.veloceRole === 'driver' || (!principal.abilities.has('dispatch') && !principal.abilities.has('view_reports'))) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timeZone: true } });
    const tz = company?.timeZone && isValidTimeZone(company.timeZone) ? company.timeZone : 'America/Toronto';
    const today = localDateKey(Date.now(), tz);
    const day = (offset: number) => { const d = new Date(`${today}T00:00:00.000Z`); d.setUTCDate(d.getUTCDate() + offset); return d; };
    const key = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

    const [nearJobs, billsToReview, timesheetsToReview, trucks, drivers, maintenanceDue] = await Promise.all([
      prisma.job.findMany({
        where: { companyId, deletedAt: null, serviceDate: { gte: day(0), lte: day(1) } },
        select: { id: true, jobNumber: true, serviceDate: true, startTime: true, clientNameSnapshot: true, status: true, assignedDriverId: true },
        orderBy: [{ serviceDate: 'asc' }, { startTime: 'asc' }],
      }),
      prisma.billReceipt.count({ where: { companyId, status: 'submitted' } }),
      prisma.timesheet.count({ where: { companyId, status: { in: ['submitted', 'SUBMITTED'] } } }),
      prisma.truck.findMany({ where: { companyId, active: true }, select: { id: true, unitNumber: true, status: true, registrationExpiry: true, insuranceExpiry: true } }),
      prisma.driver.findMany({ where: { companyId, active: true }, select: { id: true, fullName: true, licenseExpiry: true } }),
      prisma.maintenanceRecord.count({ where: { companyId, nextServiceDate: { gte: day(0), lte: day(14) } } }),
    ]);

    const jobs = nearJobs.map((j) => ({ ...j, date: key(j.serviceDate)!, status: String(j.status), driverId: j.assignedDriverId }));
    const unassigned = jobs.filter(needsDriver);
    const expiring: Array<{ kind: 'registration' | 'insurance' | 'licence'; who: string; date: string; state: 'expired' | 'soon' }> = [];
    for (const t of trucks) {
      for (const [kind, d] of [['registration', t.registrationExpiry], ['insurance', t.insuranceExpiry]] as const) {
        const state = expiryState(key(d), today);
        if (state) expiring.push({ kind, who: t.unitNumber, date: key(d)!, state });
      }
    }
    for (const d of drivers) {
      const state = expiryState(key(d.licenseExpiry), today);
      if (state) expiring.push({ kind: 'licence', who: d.fullName, date: key(d.licenseExpiry)!, state });
    }
    expiring.sort((a, b) => a.date.localeCompare(b.date));
    const fleet = { AVAILABLE: 0, ASSIGNED: 0, IN_GARAGE: 0, OUT_OF_SERVICE: 0 } as Record<string, number>;
    for (const t of trucks) fleet[String(t.status)] = (fleet[String(t.status)] ?? 0) + 1;

    res.json({
      today,
      unassigned: {
        today: unassigned.filter((j) => j.date === today).length,
        tomorrow: unassigned.filter((j) => j.date !== today).length,
        items: unassigned.slice(0, 5).map((j) => ({ id: j.id, jobNumber: j.jobNumber, date: j.date, startTime: j.startTime, clientName: j.clientNameSnapshot })),
      },
      todayPipeline: todayPipeline(jobs.filter((j) => j.date === today)),
      billsToReview,
      timesheetsToReview,
      expiring: { expired: expiring.filter((e) => e.state === 'expired').length, soon: expiring.filter((e) => e.state === 'soon').length, items: expiring.slice(0, 6) },
      maintenanceDue,
      fleet: { total: trucks.length, available: fleet.AVAILABLE ?? 0, assigned: fleet.ASSIGNED ?? 0, garage: fleet.IN_GARAGE ?? 0, outOfService: fleet.OUT_OF_SERVICE ?? 0 },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Fleet & maintenance dashboard (supervisor home, also available to staff): truck availability,
 * trucks off the road, truck documents to renew, work orders, maintenance due and costs.
 * Only fleet data — no jobs, bills, drivers or clients.
 */
garageReportsRouter.get('/reports/fleet-dashboard', requireAuth, requireTenant, requireAbility('fleet'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timeZone: true } });
    const tz = company?.timeZone && isValidTimeZone(company.timeZone) ? company.timeZone : 'America/Toronto';
    const today = localDateKey(Date.now(), tz);
    const day = (offset: number) => { const d = new Date(`${today}T00:00:00.000Z`); d.setUTCDate(d.getUTCDate() + offset); return d; };
    const key = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
    const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);

    const [trucks, workOrders, completedThisMonth, records] = await Promise.all([
      prisma.truck.findMany({
        where: { companyId, active: true },
        select: { id: true, unitNumber: true, plate: true, status: true, registrationExpiry: true, insuranceExpiry: true, make: true, model: true, odometerKm: true },
        orderBy: { unitNumber: 'asc' },
      }),
      prisma.maintenanceWorkOrder.findMany({
        where: { companyId, status: { not: 'COMPLETED' } },
        select: { id: true, number: true, status: true, reportedIssue: true, enteredAt: true, expectedReturnAt: true, truck: { select: { id: true, unitNumber: true, plate: true } } },
        orderBy: { enteredAt: 'desc' },
        take: 50,
      }),
      prisma.maintenanceWorkOrder.findMany({
        where: { companyId, status: 'COMPLETED', completedAt: { gte: monthStart } },
        select: { totalCost: true },
      }),
      prisma.maintenanceRecord.findMany({
        where: { companyId, OR: [{ status: 'open' }, { nextServiceDate: { gte: day(-30), lte: day(30) } }, { serviceDate: { gte: monthStart } }] },
        select: { id: true, vehicleId: true, serviceType: true, serviceDescription: true, serviceDate: true, nextServiceDate: true, cost: true, status: true, provider: true },
        orderBy: { serviceDate: 'desc' },
      }),
    ]);

    const truckById = new Map(trucks.map((t) => [t.id, t]));
    const fleet = { AVAILABLE: 0, ASSIGNED: 0, IN_GARAGE: 0, OUT_OF_SERVICE: 0 } as Record<string, number>;
    for (const t of trucks) fleet[String(t.status)] = (fleet[String(t.status)] ?? 0) + 1;

    const expiring: Array<{ kind: 'registration' | 'insurance'; truckId: string; unitNumber: string; plate: string; date: string; state: 'expired' | 'soon' }> = [];
    for (const t of trucks) {
      for (const [kind, d] of [['registration', t.registrationExpiry], ['insurance', t.insuranceExpiry]] as const) {
        const state = expiryState(key(d), today);
        if (state) expiring.push({ kind, truckId: t.id, unitNumber: t.unitNumber, plate: t.plate, date: key(d)!, state });
      }
    }
    expiring.sort((a, b) => a.date.localeCompare(b.date));

    const woCounts = { OPEN: 0, IN_PROGRESS: 0, WAITING_FOR_PARTS: 0 } as Record<string, number>;
    for (const w of workOrders) woCounts[w.status] = (woCounts[w.status] ?? 0) + 1;

    const due = records
      .filter((r) => r.nextServiceDate && key(r.nextServiceDate)! <= key(day(14))!)
      .map((r) => ({
        id: r.id,
        truckId: r.vehicleId,
        unitNumber: truckById.get(r.vehicleId)?.unitNumber ?? '—',
        service: r.serviceType === 'Other' && r.serviceDescription ? r.serviceDescription : r.serviceType,
        date: key(r.nextServiceDate)!,
        overdue: key(r.nextServiceDate)! < today,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const recordCostThisMonth = records
      .filter((r) => r.serviceDate >= monthStart)
      .reduce((sum, r) => sum + Number(r.cost ?? 0), 0);
    const workOrderCostThisMonth = completedThisMonth.reduce((sum, w) => sum + Number(w.totalCost ?? 0), 0);

    res.json({
      today,
      fleet: { total: trucks.length, available: fleet.AVAILABLE ?? 0, assigned: fleet.ASSIGNED ?? 0, garage: fleet.IN_GARAGE ?? 0, outOfService: fleet.OUT_OF_SERVICE ?? 0 },
      offRoad: trucks
        .filter((t) => t.status === TruckStatus.IN_GARAGE || t.status === TruckStatus.OUT_OF_SERVICE)
        .map((t) => ({ id: t.id, unitNumber: t.unitNumber, plate: t.plate, status: String(t.status), make: t.make, model: t.model })),
      expiring: { expired: expiring.filter((e) => e.state === 'expired').length, soon: expiring.filter((e) => e.state === 'soon').length, items: expiring.slice(0, 10) },
      workOrders: {
        open: woCounts.OPEN ?? 0,
        inProgress: woCounts.IN_PROGRESS ?? 0,
        waitingParts: woCounts.WAITING_FOR_PARTS ?? 0,
        completedThisMonth: completedThisMonth.length,
        items: workOrders.slice(0, 8).map((w) => ({
          id: w.id, number: w.number, status: w.status, reportedIssue: w.reportedIssue,
          enteredAt: w.enteredAt.toISOString(), expectedReturnAt: w.expectedReturnAt?.toISOString() ?? null,
          truck: w.truck,
        })),
      },
      maintenance: {
        openRecords: records.filter((r) => r.status === 'open').length,
        overdue: due.filter((d) => d.overdue).length,
        dueSoon: due.filter((d) => !d.overdue).length,
        due: due.slice(0, 8),
      },
      costThisMonth: Math.round((recordCostThisMonth + workOrderCostThisMonth) * 100) / 100,
    });
  } catch (err) {
    next(err);
  }
});

/** Admin dashboard charts: jobs per day, billing vs expenses per week, top clients, driver hours. */
garageReportsRouter.get('/reports/dashboard-trends', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const principal = req.principal!;
    if (principal.veloceRole === 'driver' || (!principal.abilities.has('dispatch') && !principal.abilities.has('view_reports'))) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const requested = Number(req.query.days);
    const days: TrendDays = (TREND_DAYS as readonly number[]).includes(requested) ? (requested as TrendDays) : 30;
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timeZone: true } });
    const tz = company?.timeZone && isValidTimeZone(company.timeZone) ? company.timeZone : 'America/Toronto';
    const today = localDateKey(Date.now(), tz);
    const fromDate = new Date(`${today}T00:00:00.000Z`);
    fromDate.setUTCDate(fromDate.getUTCDate() - (2 * days - 1) - 7); // current + previous period, plus a Monday-week margin
    const toDate = new Date(`${today}T00:00:00.000Z`);

    const [jobs, bills, drivers] = await Promise.all([
      prisma.job.findMany({
        where: { companyId, deletedAt: null, serviceDate: { gte: fromDate, lte: toDate } },
        select: { serviceDate: true, status: true, clientNameSnapshot: true, assignedDriverId: true, workHours: true },
      }),
      prisma.billReceipt.findMany({
        where: { companyId, billDate: { gte: fromDate, lte: toDate } },
        select: { billDate: true, receiptCategory: true, amount: true, status: true },
      }),
      prisma.driver.findMany({ where: { companyId }, select: { id: true, fullName: true } }),
    ]);

    const input = {
      driverNames: Object.fromEntries(drivers.map((d) => [d.id, d.fullName])),
      jobs: jobs.map((j) => ({
        serviceDate: j.serviceDate.toISOString().slice(0, 10),
        status: String(j.status),
        clientName: j.clientNameSnapshot,
        driverId: j.assignedDriverId,
        workHours: j.workHours == null ? null : Number(j.workHours),
      })),
      bills: bills.map((b) => ({
        billDate: b.billDate.toISOString().slice(0, 10),
        category: b.receiptCategory,
        amount: b.amount == null ? null : Number(b.amount),
        status: b.status,
      })),
    };
    const current = buildDashboardTrends({ days, today, topClientCount: 5, ...input }); // 5 + “Other” = 6 donut slices
    const previous = buildDashboardTrends({ days, today: previousPeriodEnd(today, days), ...input });
    res.json({ ...current, previous: { from: previous.from, to: previous.to, totals: previous.totals } });
  } catch (err) {
    next(err);
  }
});

garageReportsRouter.get('/reports/overview', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const recentSince = new Date(Date.now() - 7 * 24 * 3_600_000);
    const [jobsByStatus, trucksByStatus, verifiedTickets, fuelReceipts, workOrders, pendingTimesheets, pendingDocs, recentBills, openMaintenance] =
      await Promise.all([
        prisma.job.groupBy({ by: ['status'], where: { companyId }, _count: { _all: true } }),
        prisma.truck.groupBy({ by: ['status'], where: { companyId, active: true }, _count: { _all: true } }),
        prisma.jobTicket.findMany({ where: { companyId, status: 'VERIFIED' }, select: { ticketHours: true, tonnes: true, totalTrips: true } }),
        prisma.fuelReceipt.findMany({ where: { companyId }, select: { litres: true, total: true, currency: true, status: true } }),
        prisma.maintenanceWorkOrder.findMany({ where: { companyId }, select: { status: true, totalCost: true } }),
        prisma.timesheet.count({ where: { companyId, status: { in: ['submitted', 'SUBMITTED'] } } }),
        prisma.document.count({ where: { companyId, status: { in: ['UPLOADED', 'REVIEW_REQUIRED'] } } }),
        prisma.billReceipt.groupBy({ by: ['receiptCategory'], where: { companyId, createdAt: { gte: recentSince } }, _count: { _all: true } }),
        prisma.maintenanceRecord.count({ where: { companyId, status: 'open' } }),
      ]);

    const verifiedHours = verifiedTickets.reduce((acc, t) => acc + (t.ticketHours ? Number(t.ticketHours) : 0), 0);
    const verifiedTonnes = verifiedTickets.reduce((acc, t) => acc + (t.tonnes ? Number(t.tonnes) : 0), 0);
    const verifiedTrips = verifiedTickets.reduce((acc, t) => acc + (t.totalTrips ?? 0), 0);

    const fuelByCurrency: Record<string, { litres: number; total: number }> = {};
    for (const f of fuelReceipts) {
      const cur = f.currency ?? 'UNCONFIRMED';
      const bucket = (fuelByCurrency[cur] ??= { litres: 0, total: 0 });
      bucket.litres += f.litres ? Number(f.litres) : 0;
      bucket.total += f.total ? Number(f.total) : 0;
    }

    const maintenanceCostTotal = workOrders.reduce((acc, w) => acc + Number(w.totalCost ?? 0), 0);

    res.json({
      companyId,
      jobsByStatus: Object.fromEntries(jobsByStatus.map((g) => [g.status, g._count._all])),
      trucksByStatus: Object.fromEntries(trucksByStatus.map((g) => [g.status, g._count._all])),
      verifiedTotals: {
        ticketCount: verifiedTickets.length,
        hours: Number(verifiedHours.toFixed(2)),
        tonnes: Number(verifiedTonnes.toFixed(3)),
        trips: verifiedTrips,
      },
      fuelByCurrency,
      maintenance: {
        totalWorkOrders: workOrders.length,
        openWorkOrders: workOrders.filter((w) => w.status !== 'COMPLETED').length + openMaintenance,
        totalCostCad: Number(maintenanceCostTotal.toFixed(2)),
      },
      pendingApprovals: {
        timesheets: pendingTimesheets,
        documents: pendingDocs,
      },
      recentBills: {
        job: recentBills.find((g) => g.receiptCategory === 'job')?._count._all ?? 0,
        gas: recentBills.find((g) => g.receiptCategory === 'gas')?._count._all ?? 0,
        other: recentBills.find((g) => g.receiptCategory === 'other')?._count._all ?? 0,
      },
    });
  } catch (err) {
    next(err);
  }
});
