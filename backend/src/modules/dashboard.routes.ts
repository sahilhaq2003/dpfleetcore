import { Router } from 'express';
import { prisma } from '../config/prisma.ts';
import { requireAuth, requireTenant } from '../middleware/auth.ts';

export const dashboardRouter = Router();

dashboardRouter.get('/dashboard', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const [clients, drivers, trucks, jobs, activeAssignments, provisionalSettings] = await Promise.all([
      prisma.client.count({ where: { companyId, active: true } }),
      prisma.driver.count({ where: { companyId, active: true } }),
      prisma.truck.count({ where: { companyId, active: true } }),
      prisma.job.count({ where: { companyId } }),
      prisma.jobAssignment.count({
        where: { companyId, status: { in: ['ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK'] } },
      }),
      prisma.companySetting.count({ where: { companyId, provisional: true } }),
    ]);

    res.json({
      companyId,
      companySlug: req.tenant!.companySlug,
      counts: {
        clients,
        drivers,
        trucks,
        jobs,
        activeAssignments,
        provisionalSettings,
      },
    });
  } catch (err) {
    next(err);
  }
});

dashboardRouter.get('/master-data/summary', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const [clients, equipmentTypes, workTypes, trucks, drivers] = await Promise.all([
      prisma.client.findMany({ where: { companyId, active: true }, orderBy: { name: 'asc' } }),
      prisma.equipmentType.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
      prisma.workType.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
      prisma.truck.findMany({
        where: { companyId, active: true },
        include: { equipmentType: true },
        orderBy: { unitNumber: 'asc' },
      }),
      prisma.driver.findMany({ where: { companyId, active: true }, orderBy: { fullName: 'asc' } }),
    ]);
    res.json({ clients, equipmentTypes, workTypes, trucks, drivers });
  } catch (err) {
    next(err);
  }
});

