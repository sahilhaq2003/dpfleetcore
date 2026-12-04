import { Router, type Request } from 'express';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import multer from 'multer';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { normalizeTicketNumber, receiptDuplicateKey, ticketDuplicateKey } from '../domain/documents/duplicates.ts';
import { DEFAULT_TICKET_TEMPLATE, selectRows, toDelimited, type ExportRow, type TicketColumn } from '../domain/export/tabular.ts';
import { timesheetStep, type TimesheetAction, type TimesheetStatus } from '../domain/status/workflows.ts';
import { computeAssignmentDurations, secondsToHours, type TimeEvent as DomainTimeEvent } from '../domain/time/engine.ts';
import { buildWeek, weekStartFor, type ShiftInput } from '../domain/timesheet/weekly.ts';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';

export const officeRouter = Router();

const STORAGE_DIR = resolve(fileURLToPath(new URL('../../storage', import.meta.url)));
mkdirSync(STORAGE_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

// ── Documents (tenant-prefixed private storage + SHA-256 + duplicate detection) ──
officeRouter.get('/documents', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const isOffice = req.principal!.permissions.has('documents.read.all');
    const truckFilter = {
      ...(typeof req.query.truckId === 'string' && req.query.truckId ? { truckId: req.query.truckId } : {}),
      ...(typeof req.query.driverId === 'string' && req.query.driverId ? { driverId: req.query.driverId } : {}),
    };
    const items = await prisma.document.findMany({
      where: isOffice ? { companyId, ...truckFilter } : { companyId, uploadedById: req.principal!.userId, ...truckFilter },
      include: { extractions: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { uploadedAt: 'desc' },
      take: 100,
    });
    const driverIds = [...new Set(items.map((item) => item.driverId).filter((value): value is string => Boolean(value)))];
    const truckIds = [...new Set(items.map((item) => item.truckId).filter((value): value is string => Boolean(value)))];
    const [drivers, trucks] = await Promise.all([
      prisma.driver.findMany({ where: { companyId, id: { in: driverIds } }, select: { id: true, fullName: true } }),
      prisma.truck.findMany({ where: { companyId, id: { in: truckIds } }, select: { id: true, unitNumber: true, plate: true } }),
    ]);
    const driverMap = new Map(drivers.map((item) => [item.id, item]));
    const truckMap = new Map(trucks.map((item) => [item.id, item]));
    res.json({ items: items.map((item) => ({ ...item, driver: item.driverId ? driverMap.get(item.driverId) ?? null : null, truck: item.truckId ? truckMap.get(item.truckId) ?? null : null })) });
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/documents', requireAuth, requireTenant, upload.single('file'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const file = (req as unknown as { file?: { originalname: string; mimetype: string; size: number; buffer: Buffer } }).file;
    if (!file) throw new AppError(400, 'FILE_REQUIRED', 'document.fileRequired');
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'document.invalidType');
    }

    const id = ulid();
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const ext = extname(file.originalname || '').slice(0, 10) || '.bin';
    const documentType = String(req.body?.documentType || 'JOB_TICKET').trim().replace(/[^A-Z0-9_]/gi, '_').slice(0, 24) || 'OTHER';
    const storageKey = `companies/${companyId}/${documentType.toLowerCase()}/${id}${ext}`;
    const fullTarget = resolve(STORAGE_DIR, storageKey);
    mkdirSync(resolve(STORAGE_DIR, `companies/${companyId}/${documentType.toLowerCase()}`), { recursive: true });
    writeFileSync(fullTarget, file.buffer);

    const assignmentId = req.body?.assignmentId ? String(req.body.assignmentId) : null;
    const truckId = req.body?.truckId ? String(req.body.truckId) : null;
    const driverId = req.body?.driverId ? String(req.body.driverId) : null;
    const timesheetId = req.body?.timesheetId ? String(req.body.timesheetId) : null;
    const [driver, truck, timesheet] = await Promise.all([
      driverId ? prisma.driver.findFirst({ where: { id: driverId, companyId } }) : null,
      truckId ? prisma.truck.findFirst({ where: { id: truckId, companyId } }) : null,
      timesheetId ? prisma.timesheet.findFirst({ where: { id: timesheetId, companyId } }) : null,
    ]);
    if (driverId && !driver) throw new AppError(404, 'DRIVER_NOT_FOUND', 'driver.notFound');
    // Driver papers (licence, medical…) are filed by the office; a driver may only attach files to their own profile.
    if (driverId && !req.principal!.permissions.has('drivers.manage') && driverId !== req.principal!.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    if (truckId && !truck) throw new AppError(404, 'TRUCK_NOT_FOUND', 'truck.notFound');
    if (timesheetId && !timesheet) throw new AppError(404, 'TIMESHEET_NOT_FOUND', 'timesheet.notFound');

    const existingSameHash = await prisma.document.findFirst({ where: { companyId, sha256 } });

    const doc = await prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          id,
          companyId,
          storageKey,
          originalName: file.originalname.slice(0, 255),
          mimeType: file.mimetype,
          sizeBytes: file.size,
          sha256,
          documentType,
          // Truck and driver papers (registration, insurance, licence…) are records to keep, not tickets for OCR review.
          status: documentType.startsWith('TRUCK_') || documentType.startsWith('DRIVER_') ? 'UPLOADED' : 'REVIEW_REQUIRED',
          malwareScan: 'NOT_CONFIGURED',
          uploadedById: req.principal!.userId,
          assignmentId,
          truckId,
          driverId,
          timesheetId,
        },
      });
      if (existingSameHash) {
        await tx.duplicateFlag.upsert({
          where: { kind_entityId_otherId: { kind: 'SAME_FILE', entityId: created.id, otherId: existingSameHash.id } },
          update: {},
          create: {
            id: ulid(),
            kind: 'SAME_FILE',
            entityType: 'DOCUMENT',
            entityId: created.id,
            otherId: existingSameHash.id,
            evidence: { sha256 },
          },
        });
      }
      await writeAudit({ req, action: 'DOCUMENT_UPLOADED', entityType: 'Document', entityId: created.id, newValue: { originalName: created.originalName, sha256 } }, tx);
      return created;
    });

    res.status(201).json({ document: doc, duplicateDetected: Boolean(existingSameHash) });
  } catch (err) {
    next(err);
  }
});

officeRouter.get('/documents/:id/file', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const doc = await prisma.document.findFirst({ where: { id: String(req.params.id), companyId: req.tenant!.companyId } });
    if (!doc) throw new AppError(404, 'NOT_FOUND', 'document.notFound');
    const isOffice = req.principal!.permissions.has('documents.read.all');
    if (!isOffice && doc.uploadedById !== req.principal!.userId) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const fullPath = resolve(STORAGE_DIR, doc.storageKey);
    if (!existsSync(fullPath)) throw new AppError(404, 'FILE_MISSING', 'document.fileMissing');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/"/g, '')}"`);
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});

// ── Truck & driver papers: edit & delete (registration, insurance, licence…) ──
// Only documents attached to a truck (TRUCK_* type, users who manage the fleet) or to a driver
// (DRIVER_* type, users who manage drivers). Job tickets, receipts and timesheet proofs keep
// their OCR / verification workflow.
const TRUCK_DOCUMENT_TYPES = ['TRUCK_REGISTRATION', 'TRUCK_INSURANCE', 'TRUCK_INSPECTION', 'TRUCK_PERMIT', 'TRUCK_OTHER'] as const;
const DRIVER_DOCUMENT_TYPES = ['DRIVER_LICENCE', 'DRIVER_MEDICAL', 'DRIVER_ID', 'DRIVER_CONTRACT', 'DRIVER_TRAINING', 'DRIVER_RECORD', 'DRIVER_OTHER'] as const;

async function findManagedDocument(req: Request, id: string) {
  const companyId = req.tenant!.companyId;
  const doc = await prisma.document.findFirst({ where: { id, companyId } });
  if (!doc) throw new AppError(404, 'NOT_FOUND', 'document.notFound');
  const kind = doc.truckId && doc.documentType.startsWith('TRUCK_')
    ? 'truck' as const
    : doc.driverId && doc.documentType.startsWith('DRIVER_') ? 'driver' as const : null;
  if (!kind) throw new AppError(409, 'NOT_A_MANAGED_DOCUMENT', 'document.notTruckDocument');
  const needed = kind === 'truck' ? 'trucks.manage' : 'drivers.manage';
  if (!req.principal!.permissions.has(needed)) throw new AppError(403, 'FORBIDDEN', 'auth.forbidden', { required: needed });
  return { doc, kind };
}

officeRouter.patch('/documents/:id', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const { doc, kind } = await findManagedDocument(req, String(req.params.id));
    const body = z.object({
      documentType: (kind === 'truck' ? z.enum(TRUCK_DOCUMENT_TYPES) : z.enum(DRIVER_DOCUMENT_TYPES)).optional(),
      /** Display name; the original file extension is kept. */
      name: z.string().trim().min(1).max(200).optional(),
    }).parse(req.body);
    const ext = extname(doc.originalName).slice(0, 10);
    const name = body.name ? (extname(body.name) ? body.name : `${body.name}${ext}`).replace(/[\r\n"]/g, '').slice(0, 255) : undefined;
    const updated = await prisma.document.update({
      where: { id: doc.id },
      data: { ...(body.documentType ? { documentType: body.documentType } : {}), ...(name ? { originalName: name } : {}) },
    });
    await writeAudit({
      req, action: kind === 'truck' ? 'TRUCK_DOCUMENT_UPDATED' : 'DRIVER_DOCUMENT_UPDATED', entityType: 'Document', entityId: doc.id,
      previousValue: { documentType: doc.documentType, originalName: doc.originalName },
      newValue: { documentType: updated.documentType, originalName: updated.originalName },
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

officeRouter.delete('/documents/:id', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const { doc, kind } = await findManagedDocument(req, String(req.params.id));
    await prisma.$transaction(async (tx) => {
      // Remove anything that points at the document so nothing is left dangling.
      await tx.documentExtraction.deleteMany({ where: { documentId: doc.id } });
      await tx.ocrProcessingJob.deleteMany({ where: { documentId: doc.id } });
      await tx.jobAttachment.deleteMany({ where: { documentId: doc.id } });
      await tx.duplicateFlag.deleteMany({ where: { OR: [{ entityId: doc.id }, { otherId: doc.id }] } });
      await tx.fuelReceipt.updateMany({ where: { documentId: doc.id }, data: { documentId: null } });
      await tx.expense.updateMany({ where: { documentId: doc.id }, data: { documentId: null } });
      await tx.document.delete({ where: { id: doc.id } });
      await writeAudit({
        req, action: kind === 'truck' ? 'TRUCK_DOCUMENT_DELETED' : 'DRIVER_DOCUMENT_DELETED', entityType: 'Document', entityId: doc.id,
        previousValue: { truckId: doc.truckId, driverId: doc.driverId, documentType: doc.documentType, originalName: doc.originalName, sha256: doc.sha256, storageKey: doc.storageKey },
      }, tx);
    });
    // The file goes last: if the database step failed, the file is still there.
    const fullPath = resolve(STORAGE_DIR, doc.storageKey);
    if (fullPath.startsWith(STORAGE_DIR) && existsSync(fullPath)) {
      try { unlinkSync(fullPath); } catch { /* already gone or locked; the record is removed either way */ }
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ── Job Tickets & Verification (strictly tenant-scoped) ───────────────────
officeRouter.get('/tickets', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const status = req.query.status ? String(req.query.status) : undefined;
    const q = String(req.query.q ?? '').trim();
    const items = await prisma.jobTicket.findMany({
      where: {
        companyId,
        ...(status ? { status } : {}),
        ...(q ? { OR: [{ stableId: { contains: q } }, { ticketNumber: { contains: q } }, { plate: { contains: q } }] } : {}),
      },
      include: {
        assignment: {
          include: {
            job: { select: { id: true, jobNumber: true, clientNameSnapshot: true, workTypeLabelSnapshot: true, serviceDate: true } },
            driver: { select: { id: true, fullName: true } },
            truck: { select: { id: true, unitNumber: true, plate: true } },
          },
        },
        verifications: { orderBy: { at: 'desc' }, take: 10 },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

const ticketCreateSchema = z.object({
  assignmentId: z.string().min(1),
  issuerKey: z.string().min(1).max(64).default('FMJ'),
  ticketNumber: z.string().max(32).nullable().optional(),
  documentIds: z.array(z.string()).default([]),
  ticketDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  startLocal: z.string().max(5).nullable().optional(),
  endLocal: z.string().max(5).nullable().optional(),
  ticketHours: z.coerce.number().min(0).max(48).nullable().optional(),
  breakHours: z.coerce.number().min(0).max(12).nullable().optional(),
  totalTrips: z.coerce.number().int().min(0).max(500).nullable().optional(),
  tonnes: z.coerce.number().min(0).max(100000).nullable().optional(),
  plate: z.string().max(16).nullable().optional(),
  driverNameOnTicket: z.string().max(160).nullable().optional(),
  signaturePresent: z.boolean().nullable().optional(),
});

officeRouter.post('/tickets', requireAuth, async (req, res, next) => {
  try {
    const data = ticketCreateSchema.parse(req.body);
    const count = await prisma.jobTicket.count();
    const stableId = `TKT-${String(count + 1).padStart(6, '0')}`;
    const norm = data.ticketNumber ? normalizeTicketNumber(data.ticketNumber) : null;
    const dupKey = data.ticketNumber ? ticketDuplicateKey(data.issuerKey, data.ticketNumber) : null;

    const existingDup = norm
      ? await prisma.jobTicket.findFirst({ where: { issuerKey: data.issuerKey, ticketNumberNorm: norm } })
      : null;

    const created = await prisma.$transaction(async (tx) => {
      const ticket = await tx.jobTicket.create({
        data: {
          id: ulid(),
          stableId,
          assignmentId: data.assignmentId,
          issuerKey: data.issuerKey,
          ticketNumber: data.ticketNumber ?? null,
          ticketNumberNorm: norm,
          documentIds: data.documentIds,
          ticketDate: data.ticketDate ? new Date(`${data.ticketDate}T00:00:00.000Z`) : null,
          startLocal: data.startLocal ?? null,
          endLocal: data.endLocal ?? null,
          ticketHours: data.ticketHours ?? null,
          breakHours: data.breakHours ?? null,
          totalTrips: data.totalTrips ?? null,
          tonnes: data.tonnes ?? null,
          plate: data.plate ?? null,
          driverNameOnTicket: data.driverNameOnTicket ?? null,
          signaturePresent: data.signaturePresent ?? null,
          status: 'REVIEW_REQUIRED',
        },
      });
      if (existingDup && dupKey) {
        await tx.duplicateFlag.upsert({
          where: { kind_entityId_otherId: { kind: 'TICKET_NUMBER', entityId: ticket.id, otherId: existingDup.id } },
          update: {},
          create: {
            id: ulid(),
            kind: 'TICKET_NUMBER',
            entityType: 'JOB_TICKET',
            entityId: ticket.id,
            otherId: existingDup.id,
            evidence: { dupKey },
          },
        });
      }
      await writeAudit({ req, action: 'TICKET_CREATED', entityType: 'JobTicket', entityId: ticket.id, newValue: { stableId, ticketNumber: ticket.ticketNumber } }, tx);
      return ticket;
    });
    res.status(201).json({ ticket: created, duplicateFlagged: Boolean(existingDup) });
  } catch (err) {
    next(err);
  }
});

officeRouter.patch('/tickets/:id', requireAuth, requirePermission('tickets.correct'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const prev = await prisma.jobTicket.findUnique({ where: { id } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'ticket.notFound');

    const body = ticketCreateSchema.partial().extend({ reason: z.string().max(500).optional() }).parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const nextTicket = await tx.jobTicket.update({
        where: { id },
        data: {
          ...(body.ticketNumber !== undefined ? { ticketNumber: body.ticketNumber, ticketNumberNorm: body.ticketNumber ? normalizeTicketNumber(body.ticketNumber) : null } : {}),
          ...(body.ticketDate !== undefined ? { ticketDate: body.ticketDate ? new Date(`${body.ticketDate}T00:00:00.000Z`) : null } : {}),
          ...(body.startLocal !== undefined ? { startLocal: body.startLocal } : {}),
          ...(body.endLocal !== undefined ? { endLocal: body.endLocal } : {}),
          ...(body.ticketHours !== undefined ? { ticketHours: body.ticketHours } : {}),
          ...(body.breakHours !== undefined ? { breakHours: body.breakHours } : {}),
          ...(body.totalTrips !== undefined ? { totalTrips: body.totalTrips } : {}),
          ...(body.tonnes !== undefined ? { tonnes: body.tonnes } : {}),
          ...(body.plate !== undefined ? { plate: body.plate } : {}),
          ...(body.signaturePresent !== undefined ? { signaturePresent: body.signaturePresent } : {}),
          version: { increment: 1 },
        },
      });
      await tx.documentCorrection.create({
        data: {
          id: ulid(),
          entityType: 'JOB_TICKET',
          entityId: id,
          field: Object.keys(body).filter((k) => k !== 'reason').join(',').slice(0, 64) || 'multiple',
          previousValue: JSON.stringify(prev).slice(0, 500),
          newValue: JSON.stringify(body).slice(0, 500),
          reason: body.reason ?? 'Office review edit',
          actorId: req.principal!.userId,
        },
      });
      await writeAudit({ req, action: 'TICKET_CORRECTED', entityType: 'JobTicket', entityId: id, reason: body.reason ?? null }, tx);
      return nextTicket;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/tickets/:id/:action', requireAuth, requirePermission('tickets.verify'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const action = String(req.params.action).toUpperCase();
    const map: Record<string, { status: string; vAction: string }> = {
      VERIFY: { status: 'VERIFIED', vAction: 'VERIFY' },
      RETURN: { status: 'RETURNED', vAction: 'RETURN' },
      UNREADABLE: { status: 'UNREADABLE', vAction: 'MARK_UNREADABLE' },
    };
    const target = map[action];
    if (!target) throw new AppError(400, 'INVALID_ACTION', 'ticket.invalidAction');

    const note = typeof req.body?.note === 'string' ? req.body.note : null;
    const updated = await prisma.$transaction(async (tx) => {
      const ticket = await tx.jobTicket.update({
        where: { id },
        data: {
          status: target.status,
          ...(target.status === 'VERIFIED' ? { verifiedById: req.principal!.userId, verifiedAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      await tx.ticketVerification.create({
        data: { id: ulid(), ticketId: id, action: target.vAction, note, actorId: req.principal!.userId },
      });
      await writeAudit({ req, action: `TICKET_${target.vAction}`, entityType: 'JobTicket', entityId: id, reason: note }, tx);
      return ticket;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ── Fuel & Expenses ────────────────────────────────────────────────────────
officeRouter.get('/fuel', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const items = await prisma.fuelReceipt.findMany({
      where: { companyId: req.tenant!.companyId },
      include: { truck: { select: { id: true, unitNumber: true, plate: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

const fuelCreateSchema = z.object({
  truckId: z.string().min(1),
  supplier: z.string().max(120).nullable().optional(),
  station: z.string().max(160).nullable().optional(),
  receiptNumber: z.string().max(64).nullable().optional(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  fuelType: z.string().max(24).default('DIESEL'),
  litres: z.coerce.number().min(0).nullable().optional(),
  unitPrice: z.coerce.number().min(0).nullable().optional(),
  total: z.coerce.number().min(0).nullable().optional(),
  currency: z.enum(['CAD', 'USD']).nullable().optional(),
  odometerKm: z.coerce.number().int().min(0).nullable().optional(),
});

officeRouter.post('/fuel', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const data = fuelCreateSchema.parse(req.body);
    const truck = await prisma.truck.findFirst({ where: { id: data.truckId, companyId } });
    if (!truck) throw new AppError(404, 'TRUCK_NOT_FOUND', 'truck.notFound');
    const dupKey = receiptDuplicateKey({
      supplier: data.supplier ?? null,
      receiptNumber: data.receiptNumber ?? null,
      date: data.transactionDate ?? null,
      total: data.total != null ? data.total.toFixed(2) : null,
    });
    const created = await prisma.fuelReceipt.create({
      data: {
        id: ulid(),
        companyId,
        truckId: data.truckId,
        driverId: req.principal!.driverId ?? null,
        supplier: data.supplier ?? null,
        station: data.station ?? null,
        receiptNumber: data.receiptNumber ?? null,
        transactionDate: data.transactionDate ? new Date(`${data.transactionDate}T00:00:00.000Z`) : null,
        fuelType: data.fuelType,
        litres: data.litres ?? null,
        unitPrice: data.unitPrice ?? null,
        total: data.total ?? null,
        currency: data.currency ?? null,
        odometerKm: data.odometerKm ?? null,
        duplicateKey: dupKey,
      },
      include: { truck: { select: { id: true, unitNumber: true, plate: true } } },
    });
    await writeAudit({ req, action: 'FUEL_RECEIPT_CREATED', entityType: 'FuelReceipt', entityId: created.id });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/fuel/:id/verify', requireAuth, requirePermission('expenses.verify'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const updated = await prisma.fuelReceipt.update({
      where: { id },
      data: { status: 'VERIFIED', verifiedById: req.principal!.userId, verifiedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit({ req, action: 'FUEL_RECEIPT_VERIFIED', entityType: 'FuelReceipt', entityId: id });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

officeRouter.get('/expenses', requireAuth, async (_req, res, next) => {
  try {
    const items = await prisma.expense.findMany({
      include: { truck: { select: { id: true, unitNumber: true, plate: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/expenses', requireAuth, async (req, res, next) => {
  try {
    const body = z
      .object({
        categoryId: z.string().min(1),
        truckId: z.string().nullable().optional(),
        vendor: z.string().max(160).nullable().optional(),
        transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        amount: z.coerce.number().min(0).nullable().optional(),
        currency: z.enum(['CAD', 'USD']).nullable().optional(),
        description: z.string().max(500).nullable().optional(),
      })
      .parse(req.body);
    const created = await prisma.expense.create({
      data: {
        id: ulid(),
        categoryId: body.categoryId,
        truckId: body.truckId ?? null,
        driverId: req.principal!.driverId ?? null,
        vendor: body.vendor ?? null,
        transactionDate: body.transactionDate ? new Date(`${body.transactionDate}T00:00:00.000Z`) : null,
        amount: body.amount ?? null,
        currency: body.currency ?? null,
        description: body.description ?? null,
      },
    });
    await writeAudit({ req, action: 'EXPENSE_CREATED', entityType: 'Expense', entityId: created.id });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/expenses/:id/verify', requireAuth, requirePermission('expenses.verify'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const updated = await prisma.expense.update({
      where: { id },
      data: { status: 'VERIFIED', verifiedById: req.principal!.userId, verifiedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit({ req, action: 'EXPENSE_VERIFIED', entityType: 'Expense', entityId: id });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ── Weekly Timesheets (buildWeek + lock/reopen state machine) ──────────────
officeRouter.get('/timesheets', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const isOffice = req.principal!.permissions.has('timesheets.read.all');
    const items = await prisma.timesheet.findMany({
      where: isOffice ? { companyId } : { companyId, driverId: req.principal!.driverId ?? '__none__' },
      include: {
        driver: { select: { id: true, fullName: true, employeeNo: true } },
        days: { orderBy: { date: 'asc' } },
        approvals: { orderBy: { at: 'desc' }, take: 5 },
      },
      orderBy: [{ weekStart: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/timesheets\\:generate', requireAuth, async (req, res, next) => {
  try {
    const body = z
      .object({
        driverId: z.string().min(1).optional(),
        dateInWeek: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(req.body ?? {});

    const driverId = body.driverId ?? req.principal!.driverId;
    if (!driverId) throw new AppError(400, 'DRIVER_REQUIRED', 'timesheet.driverRequired');
    if (!req.principal!.permissions.has('timesheets.read.all') && driverId !== req.principal!.driverId) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }

    const driver = await prisma.driver.findUnique({ where: { id: driverId } });
    if (!driver) throw new AppError(404, 'DRIVER_NOT_FOUND', 'driver.notFound');

    const refDate = body.dateInWeek ?? new Date().toISOString().slice(0, 10);
    const weekStart = weekStartFor(refDate, 0);
    const weekStartDate = new Date(`${weekStart}T00:00:00.000Z`);
    const weekEndDate = new Date(weekStartDate.getTime() + 8 * 86400_000);

    const assignments = await prisma.jobAssignment.findMany({
      where: {
        driverId,
        timeEvents: {
          some: {
            supersededById: null,
            deviceAt: { gte: new Date(weekStartDate.getTime() - 86400_000), lte: weekEndDate },
          },
        },
      },
      include: {
        job: { select: { id: true, clientReference: true } },
        timeEvents: { where: { supersededById: null }, orderBy: { deviceAt: 'asc' } },
        documents: { select: { id: true } },
      },
    });

    const shifts: ShiftInput[] = [];
    for (const a of assignments) {
      const domainEvents: DomainTimeEvent[] = a.timeEvents.map((e) => ({
        id: e.id,
        idempotencyKey: e.idempotencyKey,
        assignmentId: e.assignmentId,
        driverId: e.driverId,
        type: e.type,
        deviceAt: e.deviceAt.getTime(),
        serverAt: e.serverAt.getTime(),
      }));
      const { durations } = computeAssignmentDurations(domainEvents, 'ASSIGNED');
      if (durations.startAt == null) continue;
      shifts.push({
        assignmentId: a.id,
        jobId: a.jobId,
        jobReference: a.job.clientReference,
        startAt: durations.startAt,
        finishAt: durations.finishAt,
        travelSec: durations.travelSec,
        breakSec: durations.breakSec,
        netWorkSec: durations.netWorkSec,
        paidSec: durations.netWorkSec,
        documentIds: a.documents.map((d) => d.id),
      });
    }

    const week = buildWeek(weekStart, driver.homeTimeZone, shifts);

    const saved = await prisma.$transaction(async (tx) => {
      const existing = await tx.timesheet.findUnique({
        where: { driverId_weekStart: { driverId, weekStart: weekStartDate } },
      });
      if (existing && existing.status === 'APPROVED') {
        throw new AppError(409, 'TIMESHEET_LOCKED', 'timesheet.locked');
      }

      const ts = existing
        ? await tx.timesheet.update({
            where: { id: existing.id },
            data: {
              totalNetWorkSec: week.totals.netWorkSec,
              totalTravelSec: week.totals.travelSec,
              totalOtherPaidSec: week.totals.otherPaidSec,
              totalPaidSec: week.totals.totalPaidSec,
              version: { increment: 1 },
            },
          })
        : await tx.timesheet.create({
            data: {
              id: ulid(),
              driverId,
              weekStart: weekStartDate,
              timeZone: driver.homeTimeZone,
              totalNetWorkSec: week.totals.netWorkSec,
              totalTravelSec: week.totals.travelSec,
              totalOtherPaidSec: week.totals.otherPaidSec,
              totalPaidSec: week.totals.totalPaidSec,
            },
          });

      await tx.timesheetDay.deleteMany({ where: { timesheetId: ts.id } });
      for (const d of week.days) {
        await tx.timesheetDay.create({
          data: {
            id: ulid(),
            timesheetId: ts.id,
            date: new Date(`${d.date}T00:00:00.000Z`),
            firstStart: d.firstStart,
            lastFinish: d.lastFinish,
            breakSec: d.breakSec,
            netWorkSec: d.netWorkSec,
            travelSec: d.travelSec,
            otherPaidSec: d.otherPaidSec,
            totalPaidSec: d.totalPaidSec,
          },
        });
      }

      return tx.timesheet.findUnique({
        where: { id: ts.id },
        include: { driver: { select: { id: true, fullName: true } }, days: { orderBy: { date: 'asc' } } },
      });
    });

    res.status(201).json(saved);
  } catch (err) {
    next(err);
  }
});

officeRouter.post('/timesheets/:id/:action', requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const action = String(req.params.action).toUpperCase() as TimesheetAction;
    if (!['SUBMIT', 'APPROVE', 'RETURN', 'REOPEN'].includes(action)) {
      throw new AppError(400, 'INVALID_ACTION', 'timesheet.invalidAction');
    }

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const ts = await prisma.timesheet.findUnique({ where: { id } });
    if (!ts) throw new AppError(404, 'NOT_FOUND', 'timesheet.notFound');

    if (action === 'APPROVE' && !req.principal!.permissions.has('timesheets.approve')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    if (action === 'RETURN' && !req.principal!.permissions.has('timesheets.approve')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    if (action === 'REOPEN' && !req.principal!.permissions.has('timesheets.reopen')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    if ((action === 'RETURN' || action === 'REOPEN') && !reason) {
      throw new AppError(400, 'REASON_REQUIRED', 'timesheet.reasonRequired');
    }

    const step = timesheetStep(ts.status as TimesheetStatus, action);
    if (!step.ok) {
      throw new AppError(409, 'INVALID_TRANSITION', 'timesheet.invalidTransition', { from: ts.status, action });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextTs = await tx.timesheet.update({
        where: { id },
        data: { status: step.to, version: { increment: 1 } },
        include: { driver: { select: { id: true, fullName: true } }, days: { orderBy: { date: 'asc' } } },
      });
      await tx.timesheetApproval.create({
        data: {
          id: ulid(),
          timesheetId: id,
          action,
          reason: reason || null,
          snapshot: { totalPaidSec: ts.totalPaidSec, totalNetWorkSec: ts.totalNetWorkSec },
          actorId: req.principal!.userId,
        },
      });
      await writeAudit({ req, action: `TIMESHEET_${action}`, entityType: 'Timesheet', entityId: id, previousValue: { status: ts.status }, newValue: { status: step.to }, reason: reason || null }, tx);
      return nextTs;
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ── Real ExcelJS (.xlsx) & CSV Exports (AT-06) ─────────────────────────────
officeRouter.post('/exports', requireAuth, requireTenant, requirePermission('exports.create'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const body = z
      .object({
        kind: z.enum(['TICKETS', 'FUEL', 'TIMESHEETS']).default('TICKETS'),
        format: z.enum(['XLSX', 'CSV']).default('CSV'),
        includeUnverified: z.boolean().default(false),
      })
      .parse(req.body ?? {});

    const tickets = await prisma.jobTicket.findMany({
      where: { companyId },
      include: {
        assignment: {
          include: {
            job: { select: { jobNumber: true, clientNameSnapshot: true, projectName: true, workTypeLabelSnapshot: true } },
            driver: { select: { fullName: true } },
            truck: { select: { unitNumber: true, plate: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rows: Array<ExportRow & { ticketId: string; verified: boolean }> = tickets.map((t) => ({
      ticketId: t.id,
      stableId: t.stableId,
      date: t.ticketDate ? t.ticketDate.toISOString().slice(0, 10) : '',
      client: t.assignment.job.clientNameSnapshot ?? '',
      jobNo: t.assignment.job.jobNumber,
      ticketNo: t.ticketNumber ?? '',
      driver: t.assignment.driver?.fullName ?? t.driverNameOnTicket ?? '',
      truck: t.assignment.truck?.unitNumber ?? '',
      plate: t.plate ?? t.assignment.truck?.plate ?? '',
      site: t.assignment.job.projectName ?? '',
      workType: t.assignment.job.workTypeLabelSnapshot ?? '',
      billingBasis: '',
      start: t.startLocal ?? '',
      end: t.endLocal ?? '',
      breakHours: t.breakHours ? Number(t.breakHours) : null,
      ticketHours: t.ticketHours ? Number(t.ticketHours) : Number(secondsToHours(t.assignment.netWorkSec)),
      tonnes: t.tonnes ? Number(t.tonnes) : null,
      trips: t.totalTrips ?? null,
      rate: null,
      amount: null,
      status: t.status,
      verified: t.status === 'VERIFIED',
    }));

    const filtered = selectRows(rows, { includeUnverified: body.includeUnverified });

    await prisma.exportHistory.create({
      data: {
        id: ulid(),
        kind: body.kind,
        format: body.format,
        filters: { includeUnverified: body.includeUnverified },
        rowCount: filtered.length,
        actorId: req.principal!.userId,
      },
    });
    await writeAudit({ req, action: 'EXPORT_GENERATED', entityType: 'ExportHistory', newValue: { kind: body.kind, format: body.format, rowCount: filtered.length } });

    if (body.format === 'CSV') {
      const headers = Object.fromEntries(DEFAULT_TICKET_TEMPLATE.map((c) => [c, c])) as Record<TicketColumn, string>;
      const csv = toDelimited(filtered, DEFAULT_TICKET_TEMPLATE, headers, { separator: ',' });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="veloce-${body.kind.toLowerCase()}.csv"`);
      res.send('\uFEFF' + csv);
      return;
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Veloce Fleet';
    const ws = wb.addWorksheet('Tickets');
    ws.columns = [
      { header: 'ID', key: 'stableId', width: 14 },
      ...DEFAULT_TICKET_TEMPLATE.map((col) => ({ header: col, key: col, width: 15 })),
    ];
    for (const r of filtered) {
      ws.addRow(r);
    }
    const buf = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="veloce-${body.kind.toLowerCase()}.xlsx"`);
    res.send(Buffer.from(buf));
  } catch (err) {
    next(err);
  }
});
