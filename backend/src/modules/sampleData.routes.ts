import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAuth, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';
import { createSampleData, removeSampleData, sampleDataStatus } from '../services/sampleData.ts';

/** Settings → Sample data: add demo records to try every page, then remove them in one click. */
export const sampleDataRouter = Router();

function requireSettingsAccess(req: Request, _res: Response, next: NextFunction): void {
  const p = req.principal;
  if (p && (p.permissions.has('settings.manage') || p.abilities.has('settings'))) { next(); return; }
  next(new AppError(403, 'FORBIDDEN', 'auth.forbidden', { required: 'settings.manage' }));
}

sampleDataRouter.get('/sample-data', requireAuth, requireTenant, requireSettingsAccess, async (req, res, next) => {
  try { res.json(await sampleDataStatus(req.tenant!.companyId)); } catch (error) { next(error); }
});

sampleDataRouter.post('/sample-data', requireAuth, requireTenant, requireSettingsAccess, async (req, res, next) => {
  try {
    const result = await createSampleData(req.tenant!.companyId, req.principal!.userId);
    await writeAudit({ req, action: 'SAMPLE_DATA_CREATED', entityType: 'Company', entityId: req.tenant!.companyId, newValue: { counts: 'counts' in result ? result.counts : null } });
    res.status(201).json(result);
  } catch (error) { next(error); }
});

sampleDataRouter.delete('/sample-data', requireAuth, requireTenant, requireSettingsAccess, async (req, res, next) => {
  try {
    const result = await removeSampleData(req.tenant!.companyId);
    await writeAudit({ req, action: 'SAMPLE_DATA_REMOVED', entityType: 'Company', entityId: req.tenant!.companyId, previousValue: result.counts });
    res.json(result);
  } catch (error) { next(error); }
});
