/**
 * Sub-contractors & their work contracts — for companies with business partners switched on (FMJ).
 * Sub-contractors work with their own trucks and drivers; none of those are registered or tracked here.
 * This module is separate from billing: contracts do NOT create or change job bills, so the
 * Job Bills billing spreadsheet is never touched. Staff with the dispatch ability only.
 */
import { Router, type Request } from 'express';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { requireAbility, requireAuth, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';
import { FLEET_PARTNERS_KEY, normalizeFleetPartners } from '../domain/fleet/partners.ts';

export const subcontractorsRouter = Router();

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
const qty = z.string().regex(/^\d{1,9}(?:\.\d{1,3})?$/);
const MODES = ['by_hour', 'by_ton', 'voyage'] as const;
export const CONTRACT_STATUSES = ['draft', 'sent', 'signed', 'completed', 'cancelled'] as const;
const opt = (max: number) => z.string().trim().max(max).nullable().optional();
const emptyToNull = <T extends z.ZodTypeAny>(s: T) => s.nullable().optional().or(z.literal('').transform(() => null));
const day = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00.000Z`) : null);

/** The module is only for companies that switched business partners on. */
async function companyOf(req: Request): Promise<string> {
  const companyId = req.tenant!.companyId;
  const row = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId, key: FLEET_PARTNERS_KEY } } });
  if (!normalizeFleetPartners(row?.value).enabled) throw new AppError(403, 'PARTNERS_DISABLED', 'truck.partnersDisabled');
  return companyId;
}
const guard = [requireAuth, requireTenant, requireAbility('dispatch')] as const;

// ── Sub-contractors ───────────────────────────────────────────────────────
const subcontractorInput = z.object({
  name: z.string().trim().min(1).max(120),
  contactName: opt(120),
  phone: opt(32),
  email: emptyToNull(z.string().trim().email().max(160)),
  address: opt(255),
  businessNumber: opt(32),
  gstNumber: opt(32),
  qstNumber: opt(32),
  insuranceExpiry: emptyToNull(dateOnly),
  defaultRate: emptyToNull(money),
  defaultMode: z.enum(MODES).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  active: z.boolean().optional(),
});

subcontractorsRouter.get('/subcontractors', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const [items, stats] = await Promise.all([
      prisma.subcontractor.findMany({ where: { companyId }, orderBy: [{ active: 'desc' }, { name: 'asc' }] }),
      prisma.subcontractorContract.groupBy({ by: ['subcontractorId', 'status'], where: { companyId }, _count: { _all: true } }),
    ]);
    const counts = new Map<string, { total: number; open: number }>();
    for (const s of stats) {
      const c = counts.get(s.subcontractorId) ?? { total: 0, open: 0 };
      c.total += s._count._all;
      if (['draft', 'sent', 'signed'].includes(s.status)) c.open += s._count._all;
      counts.set(s.subcontractorId, c);
    }
    res.json({ items: items.map((s) => ({ ...s, contracts: counts.get(s.id) ?? { total: 0, open: 0 } })) });
  } catch (err) { next(err); }
});

subcontractorsRouter.post('/subcontractors', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const body = subcontractorInput.parse(req.body);
    if (await prisma.subcontractor.findFirst({ where: { companyId, name: body.name } })) {
      throw new AppError(409, 'SUBCONTRACTOR_EXISTS', 'subcontractor.exists');
    }
    const created = await prisma.subcontractor.create({
      data: { id: ulid(), companyId, ...body, insuranceExpiry: day(body.insuranceExpiry), active: body.active ?? true },
    });
    await writeAudit({ req, action: 'SUBCONTRACTOR_CREATED', entityType: 'Subcontractor', entityId: created.id, newValue: created });
    res.status(201).json(created);
  } catch (err) { next(err); }
});

subcontractorsRouter.patch('/subcontractors/:id', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const current = await prisma.subcontractor.findFirst({ where: { id: String(req.params.id), companyId } });
    if (!current) throw new AppError(404, 'SUBCONTRACTOR_NOT_FOUND', 'subcontractor.notFound');
    const body = subcontractorInput.partial().parse(req.body);
    if (body.name && body.name !== current.name
      && await prisma.subcontractor.findFirst({ where: { companyId, name: body.name, NOT: { id: current.id } } })) {
      throw new AppError(409, 'SUBCONTRACTOR_EXISTS', 'subcontractor.exists');
    }
    const updated = await prisma.subcontractor.update({
      where: { id: current.id },
      data: { ...body, ...(body.insuranceExpiry !== undefined ? { insuranceExpiry: day(body.insuranceExpiry) } : {}) },
    });
    await writeAudit({ req, action: 'SUBCONTRACTOR_UPDATED', entityType: 'Subcontractor', entityId: current.id, previousValue: current, newValue: updated });
    res.json(updated);
  } catch (err) { next(err); }
});

// ── Contracts ─────────────────────────────────────────────────────────────
const contractInput = z.object({
  subcontractorId: z.string().min(1).max(64),
  workDate: dateOnly,
  workTime: opt(64),
  clientName: opt(160),
  workPlace: opt(500),
  jobNumberRef: opt(64),
  productComment: opt(255),
  mode: z.enum(MODES).default('by_hour'),
  quantity: emptyToNull(qty),
  rate: emptyToNull(money),
  terms: z.string().max(20000).nullable().optional(),
  dispatchMessage: z.string().max(10000).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  status: z.enum(CONTRACT_STATUSES).optional(),
});

/** Next contract number for the work year: SC-2026-0001, SC-2026-0002… */
async function nextNumber(companyId: string, workDate: Date): Promise<string> {
  const year = workDate.getUTCFullYear();
  const last = await prisma.subcontractorContract.findFirst({
    where: { companyId, number: { startsWith: `SC-${year}-` } },
    orderBy: { number: 'desc' },
    select: { number: true },
  });
  const n = last ? Number(last.number.split('-')[2]) + 1 : 1;
  return `SC-${year}-${String(n).padStart(4, '0')}`;
}

subcontractorsRouter.get('/subcontractor-contracts', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const items = await prisma.subcontractorContract.findMany({ where: { companyId }, orderBy: [{ workDate: 'desc' }, { number: 'desc' }], take: 1000 });
    res.json({ items });
  } catch (err) { next(err); }
});

subcontractorsRouter.post('/subcontractor-contracts', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const body = contractInput.parse(req.body);
    const sub = await prisma.subcontractor.findFirst({ where: { id: body.subcontractorId, companyId } });
    if (!sub) throw new AppError(404, 'SUBCONTRACTOR_NOT_FOUND', 'subcontractor.notFound');
    const workDate = day(body.workDate)!;
    const status = body.status ?? 'draft';
    const data = {
      companyId, subcontractorId: sub.id, status, workDate,
      workTime: body.workTime ?? null, clientName: body.clientName ?? null, workPlace: body.workPlace ?? null,
      jobNumberRef: body.jobNumberRef ?? null, productComment: body.productComment ?? null, mode: body.mode,
      quantity: body.quantity ?? null, rate: body.rate ?? null, terms: body.terms ?? null,
      dispatchMessage: body.dispatchMessage ?? null, notes: body.notes ?? null,
      ...(status === 'sent' ? { sentAt: new Date() } : status === 'signed' ? { signedAt: new Date() } : {}),
      createdById: req.principal!.userId,
    };
    // Two contracts saved at the same moment could pick the same number: retry with the next one.
    let created = null;
    for (let attempt = 0; attempt < 3 && !created; attempt++) {
      try {
        created = await prisma.subcontractorContract.create({ data: { id: ulid(), number: await nextNumber(companyId, workDate), ...data } });
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002' || attempt === 2) throw e;
      }
    }
    await writeAudit({ req, action: 'SUBCONTRACT_CREATED', entityType: 'SubcontractorContract', entityId: created!.id, newValue: created });
    res.status(201).json(created);
  } catch (err) { next(err); }
});

subcontractorsRouter.patch('/subcontractor-contracts/:id', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const current = await prisma.subcontractorContract.findFirst({ where: { id: String(req.params.id), companyId } });
    if (!current) throw new AppError(404, 'CONTRACT_NOT_FOUND', 'contract.notFound');
    const body = contractInput.partial().parse(req.body);
    if (body.subcontractorId && !await prisma.subcontractor.findFirst({ where: { id: body.subcontractorId, companyId } })) {
      throw new AppError(404, 'SUBCONTRACTOR_NOT_FOUND', 'subcontractor.notFound');
    }
    const status = body.status ?? current.status;
    const updated = await prisma.subcontractorContract.update({
      where: { id: current.id },
      data: {
        ...body,
        ...(body.workDate ? { workDate: day(body.workDate)! } : {}),
        ...(status === 'sent' && !current.sentAt ? { sentAt: new Date() } : {}),
        ...(status === 'signed' && !current.signedAt ? { signedAt: new Date() } : {}),
      },
    });
    const action = body.status && body.status !== current.status ? `SUBCONTRACT_${body.status.toUpperCase()}` : 'SUBCONTRACT_UPDATED';
    await writeAudit({ req, action, entityType: 'SubcontractorContract', entityId: current.id, previousValue: current, newValue: updated });
    res.json(updated);
  } catch (err) { next(err); }
});

/** Delete a draft contract. Sent / signed / completed contracts are kept for the record: cancel them instead. */
subcontractorsRouter.delete('/subcontractor-contracts/:id', ...guard, async (req, res, next) => {
  try {
    const companyId = await companyOf(req);
    const current = await prisma.subcontractorContract.findFirst({ where: { id: String(req.params.id), companyId } });
    if (!current) throw new AppError(404, 'CONTRACT_NOT_FOUND', 'contract.notFound');
    if (current.status !== 'draft') throw new AppError(409, 'CONTRACT_NOT_DRAFT', 'contract.notDraft');
    await prisma.subcontractorContract.delete({ where: { id: current.id } });
    await writeAudit({ req, action: 'SUBCONTRACT_DELETED', entityType: 'SubcontractorContract', entityId: current.id, previousValue: current });
    res.status(204).end();
  } catch (err) { next(err); }
});
