import { Router } from 'express';
import { Locale, RoleKey, TruckStatus } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { truckStep, type TruckAction } from '../domain/status/workflows.ts';
import { isVinFormatValid, normalizeVin } from '../domain/fleet/vin.ts';
import { FLEET_PARTNERS_KEY, PARTNER_COLORS, findPartner, normalizeFleetPartners, partnerKey } from '../domain/fleet/partners.ts';
import { requireAbility, requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';
import { sendDriverWelcomeEmail, sendLoginEmailChangedNoticeEmail } from '../services/email.ts';
import { notifyCompanyStaff } from '../services/notifications.ts';

export const masterDataRouter = Router();

// ── Clients ────────────────────────────────────────────────────────────────
const clientCreateSchema = z.object({
  name: z.string().min(1).max(160),
  aliases: z.array(z.string()).default([]),
  billingNotes: z.string().max(2000).nullable().optional(),
});

masterDataRouter.get('/clients', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const q = String(req.query.q ?? '').trim();
    const includeInactive = req.query.includeInactive === 'true';
    const items = await prisma.client.findMany({
      where: {
        companyId,
        ...(includeInactive ? {} : { active: true }),
        ...(q ? { name: { contains: q } } : {}),
      },
      include: { _count: { select: { jobs: true, rates: true } } },
      orderBy: { name: 'asc' },
    });
    const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const jobsFrom = isDate(req.query.jobsFrom) ? new Date(`${req.query.jobsFrom}T00:00:00.000Z`) : null;
    const jobsTo = isDate(req.query.jobsTo) ? new Date(`${req.query.jobsTo}T00:00:00.000Z`) : null;
    const clientIds = items.map((item) => item.id);
    const [lastJobs, rangeJobs] = await Promise.all([
      prisma.job.groupBy({ by: ['clientId'], where: { companyId, clientId: { in: clientIds } }, _max: { serviceDate: true } }),
      jobsFrom || jobsTo
        ? prisma.job.groupBy({ by: ['clientId'], where: { companyId, clientId: { in: clientIds }, serviceDate: { ...(jobsFrom ? { gte: jobsFrom } : {}), ...(jobsTo ? { lte: jobsTo } : {}) } }, _count: { _all: true } })
        : Promise.resolve(null),
    ]);
    const lastJobByClient = new Map(lastJobs.map((row) => [row.clientId, row._max.serviceDate]));
    const rangeByClient = rangeJobs ? new Map(rangeJobs.map((row) => [row.clientId, row._count._all])) : null;
    res.json({
      items: items.map((item) => ({
        ...item,
        lastJobDate: lastJobByClient.get(item.id)?.toISOString().slice(0, 10) ?? null,
        jobsInRange: rangeByClient ? rangeByClient.get(item.id) ?? 0 : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

masterDataRouter.post('/clients', requireAuth, requireTenant, requirePermission('clients.manage'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const data = clientCreateSchema.parse(req.body);
    const created = await prisma.client.create({
      data: {
        id: ulid(),
        companyId,
        name: data.name.trim(),
        aliases: data.aliases,
        billingNotes: data.billingNotes ?? null,
      },
    });
    await writeAudit({ req, action: 'CLIENT_CREATED', entityType: 'Client', entityId: created.id, newValue: created });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

masterDataRouter.patch('/clients/:id', requireAuth, requireTenant, requirePermission('clients.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const prev = await prisma.client.findFirst({ where: { id, companyId } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'client.notFound');
    const data = clientCreateSchema.partial().extend({ active: z.boolean().optional() }).parse(req.body);
    const updated = await prisma.client.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.aliases !== undefined ? { aliases: data.aliases } : {}),
        ...(data.billingNotes !== undefined ? { billingNotes: data.billingNotes } : {}),
        ...(data.active !== undefined ? { active: data.active, deactivatedAt: data.active ? null : new Date() } : {}),
      },
    });
    await writeAudit({ req, action: 'CLIENT_UPDATED', entityType: 'Client', entityId: id, previousValue: prev, newValue: updated });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

masterDataRouter.delete('/clients/:id', requireAuth, requireTenant, requirePermission('clients.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const prev = await prisma.client.findFirst({ where: { id, companyId } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'client.notFound');
    await prisma.client.update({
      where: { id },
      data: { active: false, deactivatedAt: new Date() },
    });
    await writeAudit({ req, action: 'CLIENT_DELETED', entityType: 'Client', entityId: id, previousValue: prev });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ── Drivers ────────────────────────────────────────────────────────────────
const driverCreateSchema = z.object({
  fullName: z.string().min(1).max(160),
  employeeNo: z.string().max(32).nullable().optional(),
  phoneE164: z.string().max(20).nullable().optional(),
  licenceClass: z.string().max(16).nullable().optional(),
  homeTimeZone: z.string().max(64).default('America/Toronto'),
  email: z.string().email().max(160).nullable().optional(),
  password: z.string().min(8).max(128).nullable().optional(),
});

const driverCredentialsSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
});

masterDataRouter.get('/drivers', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const q = String(req.query.q ?? '').trim();
    const includeInactive = req.query.includeInactive === 'true';
    const items = await prisma.driver.findMany({
      where: {
        companyId,
        ...(includeInactive ? {} : { active: true }),
        ...(q ? { OR: [{ fullName: { contains: q } }, { employeeNo: { contains: q } }] } : {}),
      },
      include: {
        user: { select: { id: true, email: true, active: true } },
        _count: { select: { assignments: true, timesheets: true } },
      },
      orderBy: { fullName: 'asc' },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

masterDataRouter.post('/drivers', requireAuth, requireTenant, requirePermission('drivers.manage'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const data = driverCreateSchema.parse(req.body);
    const normalizedEmail = data.email?.trim().toLowerCase() || null;
    const rawPassword = data.password?.trim() || null;

    if ((normalizedEmail && !rawPassword) || (!normalizedEmail && rawPassword)) {
      throw new AppError(400, 'EMAIL_AND_PASSWORD_REQUIRED', 'driver.emailAndPasswordRequired');
    }

    const created = await prisma.$transaction(async (tx) => {
      let userId: string | null = null;

      if (normalizedEmail && rawPassword) {
        const existingUser = await tx.user.findUnique({ where: { email: normalizedEmail } });
        if (existingUser) {
          throw new AppError(409, 'EMAIL_ALREADY_IN_USE', 'user.emailAlreadyExists');
        }
        const passwordHash = await argon2.hash(rawPassword);
        const newUser = await tx.user.create({
          data: {
            id: ulid(),
            email: normalizedEmail,
            displayName: data.fullName.trim(),
            phoneE164: data.phoneE164 || null,
            passwordHash,
            mustChangePassword: true,
            active: true,
          },
        });
        userId = newUser.id;

        await tx.userPreference.create({
          data: {
            userId: newUser.id,
            locale: Locale.en_CA,
            timeZone: data.homeTimeZone,
            theme: 'system',
          },
        });

        const driverRole = await tx.role.findUnique({ where: { key: RoleKey.DRIVER } });
        if (driverRole) {
          await tx.userRole.create({
            data: { userId: newUser.id, roleId: driverRole.id },
          });
        }

        await tx.companyMembership.create({
          data: {
            id: ulid(),
            companyId,
            userId: newUser.id,
            roleKey: RoleKey.DRIVER,
            status: 'ACTIVE',
            invitedById: req.principal!.userId,
            joinedAt: new Date(),
          },
        });
      }

      return tx.driver.create({
        data: {
          id: ulid(),
          companyId,
          userId,
          fullName: data.fullName.trim(),
          employeeNo: data.employeeNo || null,
          phoneE164: data.phoneE164 || null,
          licenceClass: data.licenceClass || null,
          homeTimeZone: data.homeTimeZone,
        },
        include: {
          user: { select: { id: true, email: true, active: true } },
        },
      });
    });

    await writeAudit({
      req,
      action: 'DRIVER_CREATED',
      entityType: 'Driver',
      entityId: created.id,
      newValue: {
        id: created.id,
        fullName: created.fullName,
        employeeNo: created.employeeNo,
        loginEmail: created.user?.email ?? null,
      },
    });
    // Email the driver their username + temporary password. The driver is already saved, so a
    // delivery failure must not fail the request — report it so the admin can share them manually.
    let welcomeEmailSent: boolean | null = null;
    if (created.user?.email && rawPassword) {
      const company = await prisma.company.findUnique({ where: { id: companyId }, select: { tradingName: true, legalName: true } });
      welcomeEmailSent = await sendDriverWelcomeEmail({
        to: created.user.email,
        driverName: created.fullName,
        companyName: company?.tradingName || company?.legalName || 'DP FleetCore',
        password: rawPassword,
      }).catch(() => false);
    }
    res.status(201).json({ ...created, welcomeEmailSent });
  } catch (err) {
    next(err);
  }
});

masterDataRouter.post('/drivers/:id/credentials', requireAuth, requireTenant, requirePermission('drivers.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const data = driverCredentialsSchema.parse(req.body);
    const normalizedEmail = data.email.trim().toLowerCase();

    const driver = await prisma.driver.findFirst({
      where: { id, companyId },
      include: { user: true },
    });
    if (!driver) throw new AppError(404, 'NOT_FOUND', 'driver.notFound');

    const passwordHash = await argon2.hash(data.password);

    const updated = await prisma.$transaction(async (tx) => {
      if (driver.userId) {
        const conflict = await tx.user.findUnique({ where: { email: normalizedEmail } });
        if (conflict && conflict.id !== driver.userId) {
          throw new AppError(409, 'EMAIL_ALREADY_IN_USE', 'user.emailAlreadyExists');
        }
        await tx.user.update({
          where: { id: driver.userId },
          data: { email: normalizedEmail, passwordHash, mustChangePassword: true, active: true },
        });
        await tx.companyMembership.upsert({
          where: { companyId_userId: { companyId, userId: driver.userId } },
          update: { status: 'ACTIVE', roleKey: RoleKey.DRIVER },
          create: {
            id: ulid(),
            companyId,
            userId: driver.userId,
            roleKey: RoleKey.DRIVER,
            status: 'ACTIVE',
            invitedById: req.principal!.userId,
            joinedAt: new Date(),
          },
        });
      } else {
        const conflict = await tx.user.findUnique({ where: { email: normalizedEmail } });
        if (conflict) {
          throw new AppError(409, 'EMAIL_ALREADY_IN_USE', 'user.emailAlreadyExists');
        }
        const newUser = await tx.user.create({
          data: {
            id: ulid(),
            email: normalizedEmail,
            displayName: driver.fullName,
            phoneE164: driver.phoneE164,
            passwordHash,
            mustChangePassword: true,
            active: true,
          },
        });
        await tx.userPreference.create({
          data: {
            userId: newUser.id,
            locale: Locale.en_CA,
            timeZone: driver.homeTimeZone,
            theme: 'system',
          },
        });
        const driverRole = await tx.role.findUnique({ where: { key: RoleKey.DRIVER } });
        if (driverRole) {
          await tx.userRole.create({ data: { userId: newUser.id, roleId: driverRole.id } });
        }
        await tx.companyMembership.create({
          data: {
            id: ulid(),
            companyId,
            userId: newUser.id,
            roleKey: RoleKey.DRIVER,
            status: 'ACTIVE',
            invitedById: req.principal!.userId,
            joinedAt: new Date(),
          },
        });
        await tx.driver.update({
          where: { id: driver.id },
          data: { userId: newUser.id },
        });
      }

      return tx.driver.findUniqueOrThrow({
        where: { id: driver.id },
        include: { user: { select: { id: true, email: true, active: true } } },
      });
    });

    await writeAudit({
      req,
      action: 'DRIVER_CREDENTIALS_SET',
      entityType: 'Driver',
      entityId: driver.id,
      newValue: { driverId: driver.id, loginEmail: normalizedEmail },
    });
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { tradingName: true, legalName: true } });
    const companyName = company?.tradingName || company?.legalName || 'DP FleetCore';
    const previousEmail = driver.user?.email?.toLowerCase() ?? null;
    const emailChanged = Boolean(previousEmail && previousEmail !== normalizedEmail);
    const welcomeEmailSent = await sendDriverWelcomeEmail({
      to: normalizedEmail,
      driverName: driver.fullName,
      companyName,
      password: data.password,
      isReset: Boolean(driver.userId),
      emailChanged,
    }).catch(() => false);
    // Tell the old address its login moved (security notice, no credentials).
    const previousEmailNotified =
      emailChanged && previousEmail
        ? await sendLoginEmailChangedNoticeEmail({
            to: previousEmail,
            driverName: driver.fullName,
            companyName,
            newEmail: normalizedEmail,
          }).catch(() => false)
        : null;
    res.json({ ...updated, welcomeEmailSent, emailChanged, previousEmailNotified });
  } catch (err) {
    next(err);
  }
});

masterDataRouter.patch('/drivers/:id', requireAuth, requireTenant, requirePermission('drivers.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const prev = await prisma.driver.findFirst({ where: { id, companyId: req.tenant!.companyId } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'driver.notFound');
    const data = driverCreateSchema.partial().extend({ active: z.boolean().optional() }).parse(req.body);
    const updated = await prisma.driver.update({
      where: { id },
      data: {
        ...(data.fullName !== undefined ? { fullName: data.fullName.trim() } : {}),
        ...(data.employeeNo !== undefined ? { employeeNo: data.employeeNo || null } : {}),
        ...(data.phoneE164 !== undefined ? { phoneE164: data.phoneE164 || null } : {}),
        ...(data.licenceClass !== undefined ? { licenceClass: data.licenceClass || null } : {}),
        ...(data.homeTimeZone !== undefined ? { homeTimeZone: data.homeTimeZone } : {}),
        ...(data.active !== undefined ? { active: data.active, deactivatedAt: data.active ? null : new Date() } : {}),
      },
    });
    await writeAudit({ req, action: 'DRIVER_UPDATED', entityType: 'Driver', entityId: id, previousValue: prev, newValue: updated });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

masterDataRouter.delete('/drivers/:id', requireAuth, requireTenant, requirePermission('drivers.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const prev = await prisma.driver.findFirst({ where: { id, companyId } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'driver.notFound');
    await prisma.$transaction(async (tx) => {
      await tx.driver.update({
        where: { id },
        data: { active: false, deactivatedAt: new Date(), status: 'suspended' },
      });
      if (prev.userId) {
        await tx.companyMembership.updateMany({
          where: { companyId, userId: prev.userId },
          data: { status: 'SUSPENDED' },
        });
        await tx.user.update({
          where: { id: prev.userId },
          data: { active: false, deactivatedAt: new Date() },
        });
      }
    });
    await writeAudit({ req, action: 'DRIVER_DELETED', entityType: 'Driver', entityId: id, previousValue: prev });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ── Trucks & Fleet Status ──────────────────────────────────────────────────
/** Unit, plate and VIN are unique per company: answer 409 with the field instead of a database error. */
async function assertTruckUnique(companyId: string, fields: { unitNumber?: string; plate?: string; vin?: string | null }, exceptId?: string): Promise<void> {
  const checks = (['unitNumber', 'plate', 'vin'] as const).filter((key) => fields[key]);
  for (const key of checks) {
    const clash = await prisma.truck.findFirst({
      where: { companyId, [key]: fields[key]!, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { unitNumber: true, active: true },
    });
    if (clash) throw new AppError(409, 'TRUCK_DUPLICATE', 'truck.duplicate', { field: key, unitNumber: clash.unitNumber, deleted: !clash.active });
  }
}

const dateOrNull = (value: string | null | undefined) => (value ? new Date(`${value}T00:00:00.000Z`) : null);

/** A truck's default driver must be an active driver of the same company (never another tenant's). */
async function companyFleetPartners(companyId: string) {
  const row = await prisma.appSetting.findUnique({ where: { companyId_key: { companyId, key: FLEET_PARTNERS_KEY } } });
  return normalizeFleetPartners(row?.value);
}

/**
 * Partner ownership is only for companies that switched fleet partners on (FMJ). Returns the
 * partner's name as configured, or null for a company-owned truck.
 */
async function resolvePartnerName(companyId: string, ownership: 'COMPANY' | 'PARTNER', name: string | null | undefined): Promise<string | null> {
  if (ownership !== 'PARTNER') return null;
  const setting = await companyFleetPartners(companyId);
  if (!setting.enabled) throw new AppError(400, 'PARTNERS_DISABLED', 'truck.partnersDisabled');
  if (!name?.trim()) throw new AppError(400, 'PARTNER_NAME_REQUIRED', 'truck.partnerNameRequired');
  const partner = findPartner(setting, name);
  if (!partner) throw new AppError(400, 'PARTNER_UNKNOWN', 'truck.partnerUnknown', { partners: setting.partners.map((p) => p.name) });
  return partner.name;
}

/** Fleet partners (owner colours, partner ownership). Off unless the company switched it on. */
masterDataRouter.get('/fleet/partners', requireAuth, requireTenant, async (req, res, next) => {
  try {
    res.json(await companyFleetPartners(req.tenant!.companyId));
  } catch (err) {
    next(err);
  }
});

/**
 * Edit the company's vehicle partners (add / rename / recolour / remove). Only for companies that
 * already have partners switched on (FMJ) — nothing changes for anyone else. Company admins only.
 * - Rename: the partner's trucks and partner bills follow the new name.
 * - Remove: refused while active trucks are still owned by that partner (move them first).
 * - At least one partner must remain (an empty list would switch partner features off).
 */
masterDataRouter.put('/fleet/partners', requireAuth, requireTenant, requireAbility('settings'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const current = await companyFleetPartners(companyId);
    if (!current.enabled) throw new AppError(403, 'PARTNERS_DISABLED', 'truck.partnersDisabled');
    const body = z.object({
      partners: z.array(z.object({
        name: z.string().trim().min(1).max(120),
        color: z.enum(PARTNER_COLORS),
        /** The partner's name before this edit (absent for a new partner). */
        previousName: z.string().trim().max(120).nullable().optional(),
      })).min(1).max(30),
    }).parse(req.body);

    const keys = body.partners.map((p) => partnerKey(p.name));
    if (new Set(keys).size !== keys.length) throw new AppError(400, 'PARTNER_DUPLICATE', 'partner.duplicate');

    // Renames (previousName → name) and removals (configured before, not kept now).
    const renames = body.partners
      .filter((p) => p.previousName && findPartner(current, p.previousName) && partnerKey(p.previousName) !== partnerKey(p.name))
      .map((p) => ({ from: findPartner(current, p.previousName)!.name, to: p.name }));
    const kept = new Set(body.partners.map((p) => partnerKey(p.previousName || p.name)));
    const removed = current.partners.filter((p) => !kept.has(partnerKey(p.name)));
    if (removed.length) {
      const trucks = await prisma.truck.findMany({
        where: { companyId, active: true, ownershipType: 'PARTNER', businessPartnerName: { in: removed.map((p) => p.name) } },
        select: { unitNumber: true, businessPartnerName: true },
      });
      if (trucks.length) {
        throw new AppError(409, 'PARTNER_IN_USE', 'partner.inUse', { trucks: trucks.map((t) => `${t.unitNumber} (${t.businessPartnerName})`) });
      }
    }

    const value = normalizeFleetPartners({ enabled: true, partners: body.partners.map(({ name, color }) => ({ name, color })) });
    await prisma.$transaction(async (tx) => {
      await tx.appSetting.update({ where: { companyId_key: { companyId, key: FLEET_PARTNERS_KEY } }, data: { value: value as object } });
      for (const r of renames) {
        await tx.truck.updateMany({ where: { companyId, ownershipType: 'PARTNER', businessPartnerName: r.from }, data: { businessPartnerName: r.to } });
        await tx.billReceipt.updateMany({ where: { companyId, partnerName: r.from }, data: { partnerName: r.to } });
        await tx.billReceipt.updateMany({ where: { companyId, supplierName: r.from }, data: { supplierName: r.to } });
        await tx.billReceipt.updateMany({ where: { companyId, vendor: r.from }, data: { vendor: r.to } });
      }
    });
    await writeAudit({ req, action: 'FLEET_PARTNERS_UPDATED', entityType: 'AppSetting', entityId: FLEET_PARTNERS_KEY, previousValue: current, newValue: { ...value, renames, removed: removed.map((p) => p.name) } });
    res.json(value);
  } catch (err) {
    next(err);
  }
});

async function assertTenantDriver(companyId: string, driverId: string | null | undefined): Promise<void> {
  if (!driverId) return;
  const driver = await prisma.driver.findFirst({ where: { id: driverId, companyId, active: true }, select: { id: true } });
  if (!driver) throw new AppError(404, 'DRIVER_NOT_FOUND', 'driver.notFound');
}

const truckCreateSchema = z.object({
  unitNumber: z.string().min(1).max(32),
  plate: z.string().min(1).max(16),
  equipmentTypeId: z.string().min(1),
  make: z.string().max(64).nullable().optional(),
  model: z.string().max(64).nullable().optional(),
  year: z.coerce.number().int().min(1980).max(2040).nullable().optional(),
  assignedDriverId: z.string().min(1).max(64).nullable().optional(),
  cardHint: z.string().trim().max(64).nullable().optional(),
  vin: z
    .string()
    .transform(normalizeVin)
    .refine((v) => v === '' || isVinFormatValid(v), 'A VIN has 17 characters: digits and letters except I, O and Q')
    .transform((v) => v || null)
    .nullable()
    .optional(),
  registrationExpiry: z.string().regex(/^d{4}-d{2}-d{2}$/).nullable().optional(),
  insuranceExpiry: z.string().regex(/^d{4}-d{2}-d{2}$/).nullable().optional(),
  ownershipType: z.enum(['COMPANY', 'PARTNER']).default('COMPANY'),
  businessPartnerName: z.string().trim().max(120).nullable().optional(),
  odometerKm: z.coerce.number().int().min(0).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

masterDataRouter.get('/trucks', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const q = String(req.query.q ?? '').trim();
    const status = req.query.status ? String(req.query.status) : undefined;
    const items = await prisma.truck.findMany({
      where: {
        companyId,
        active: true,
        ...(q
          ? {
              OR: [
                { unitNumber: { contains: q } },
                { plate: { contains: q } },
                { make: { contains: q } },
                { model: { contains: q } },
                { businessPartnerName: { contains: q } },
                { cardHint: { contains: q } },
                { vin: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        equipmentType: true,
        trailer: true,
        _count: { select: { assignments: true, workOrders: true, fuelReceipts: true } },
      },
      orderBy: { unitNumber: 'asc' },
    });
    const now = new Date();
    const activeMaintenance = await prisma.maintenanceRecord.findMany({
      where: { companyId, status: 'open', unavailableStart: { lte: now }, unavailableEnd: { gt: now } },
      select: { vehicleId: true, unavailableStart: true, unavailableEnd: true, serviceType: true },
    });
    const maintenanceByTruck = new Map(activeMaintenance.map((record) => [record.vehicleId, record]));
    const documentCounts = await prisma.document.groupBy({
      by: ['truckId'],
      where: { companyId, truckId: { in: items.map((item) => item.id) } },
      _count: { _all: true },
    });
    const documentsByTruck = new Map(documentCounts.map((row) => [row.truckId, row._count._all]));
    const resolved = items.map((item) => {
      const maintenance = maintenanceByTruck.get(item.id);
      const documentCount = documentsByTruck.get(item.id) ?? 0;
      return maintenance
        ? { ...item, documentCount, status: TruckStatus.IN_GARAGE, activeMaintenance: maintenance }
        : { ...item, documentCount, activeMaintenance: null };
    });
    res.json({ items: status && ['AVAILABLE', 'ASSIGNED', 'IN_GARAGE', 'OUT_OF_SERVICE'].includes(status) ? resolved.filter((item) => item.status === status) : resolved });
  } catch (err) {
    next(err);
  }
});

masterDataRouter.get('/trucks/:id', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const truck = await prisma.truck.findFirst({
      where: { id: String(req.params.id), companyId: req.tenant!.companyId },
      include: {
        equipmentType: true,
        trailer: true,
        statusHistory: { orderBy: { at: 'desc' }, take: 25 },
        workOrders: { orderBy: { enteredAt: 'desc' }, take: 20 },
        fuelReceipts: { orderBy: { createdAt: 'desc' }, take: 20 },
        assignments: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: { job: { select: { id: true, jobNumber: true, clientNameSnapshot: true, serviceDate: true } }, driver: { select: { id: true, fullName: true } } },
        },
      },
    });
    if (!truck) throw new AppError(404, 'NOT_FOUND', 'truck.notFound');
    res.json(truck);
  } catch (err) {
    next(err);
  }
});

masterDataRouter.post('/trucks', requireAuth, requireTenant, requirePermission('trucks.manage'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const data = truckCreateSchema.parse(req.body);
    const partnerName = await resolvePartnerName(companyId, data.ownershipType, data.businessPartnerName);
    await assertTenantDriver(companyId, data.assignedDriverId);
    const unitNumber = data.unitNumber.trim();
    const plate = data.plate.trim().toUpperCase();
    // Re-adding a truck that was deleted (soft-deleted) restores that record instead of creating a duplicate.
    const deletedMatches = await prisma.truck.findMany({
      where: { companyId, active: false, OR: [{ unitNumber }, { plate }, ...(data.vin ? [{ vin: data.vin }] : [])] },
      select: { id: true, status: true },
    });
    const restore = deletedMatches.length === 1 ? deletedMatches[0]! : undefined;
    await assertTruckUnique(companyId, { unitNumber, plate, vin: data.vin }, restore?.id);
    if (restore) {
      const restored = await prisma.$transaction(async (tx) => {
        const t = await tx.truck.update({
          where: { id: restore.id },
          data: {
            unitNumber, plate, equipmentTypeId: data.equipmentTypeId,
            make: data.make || null, model: data.model || null, year: data.year ?? null,
            assignedDriverId: data.assignedDriverId ?? null, cardHint: data.cardHint || null,
            vin: data.vin ?? null, registrationExpiry: dateOrNull(data.registrationExpiry), insuranceExpiry: dateOrNull(data.insuranceExpiry),
            ownershipType: data.ownershipType,
            businessPartnerName: partnerName,
            odometerKm: data.odometerKm ?? null, notes: data.notes || null,
            active: true, status: TruckStatus.AVAILABLE, version: { increment: 1 },
          },
          include: { equipmentType: true },
        });
        await tx.fleetStatusHistory.create({
          data: { id: ulid(), truckId: t.id, fromStatus: restore.status, toStatus: TruckStatus.AVAILABLE, reason: 'Restored (re-added after delete)', actorId: req.principal!.userId },
        });
        await writeAudit({ req, action: 'TRUCK_RESTORED', entityType: 'Truck', entityId: t.id, newValue: t }, tx);
        return t;
      });
      res.status(201).json({ ...restored, restored: true });
      return;
    }
    const created = await prisma.$transaction(async (tx) => {
      const t = await tx.truck.create({
        data: {
          id: ulid(),
          companyId,
          unitNumber: data.unitNumber.trim(),
          plate: data.plate.trim().toUpperCase(),
          equipmentTypeId: data.equipmentTypeId,
          make: data.make || null,
          model: data.model || null,
          year: data.year ?? null,
          assignedDriverId: data.assignedDriverId ?? null,
          cardHint: data.cardHint || null,
          vin: data.vin ?? null,
          registrationExpiry: dateOrNull(data.registrationExpiry),
          insuranceExpiry: dateOrNull(data.insuranceExpiry),
          ownershipType: data.ownershipType,
          businessPartnerName: partnerName,
          odometerKm: data.odometerKm ?? null,
          notes: data.notes || null,
          status: TruckStatus.AVAILABLE,
        },
        include: { equipmentType: true },
      });
      await tx.fleetStatusHistory.create({
        data: {
          id: ulid(),
          truckId: t.id,
          fromStatus: null,
          toStatus: TruckStatus.AVAILABLE,
          reason: 'Initial registration',
          actorId: req.principal!.userId,
        },
      });
      await writeAudit({ req, action: 'TRUCK_CREATED', entityType: 'Truck', entityId: t.id, newValue: t }, tx);
      return t;
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

masterDataRouter.patch('/trucks/:id', requireAuth, requireTenant, requirePermission('trucks.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const prev = await prisma.truck.findFirst({ where: { id, companyId: req.tenant!.companyId } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'truck.notFound');
    const data = truckCreateSchema.partial().extend({ active: z.boolean().optional() }).parse(req.body);
    await assertTenantDriver(req.tenant!.companyId, data.assignedDriverId);
    await assertTruckUnique(req.tenant!.companyId, { unitNumber: data.unitNumber?.trim(), plate: data.plate?.trim().toUpperCase(), vin: data.vin }, id);
    // Ownership after this update: a company truck never keeps a partner name; a partner truck needs one.
    const nextOwnership = data.ownershipType ?? (prev.ownershipType === 'PARTNER' ? 'PARTNER' : 'COMPANY');
    // Changing ownership/partner is checked against the company's partner list; untouched stays as is.
    const ownershipTouched = data.ownershipType !== undefined || data.businessPartnerName !== undefined;
    const nextPartnerName = nextOwnership === 'COMPANY'
      ? null
      : ownershipTouched
        ? await resolvePartnerName(req.tenant!.companyId, 'PARTNER', data.businessPartnerName !== undefined ? data.businessPartnerName : prev.businessPartnerName)
        : prev.businessPartnerName;
    const updated = await prisma.truck.update({
      where: { id },
      data: {
        ...(data.unitNumber !== undefined ? { unitNumber: data.unitNumber.trim() } : {}),
        ...(data.plate !== undefined ? { plate: data.plate.trim().toUpperCase() } : {}),
        ...(data.equipmentTypeId !== undefined ? { equipmentTypeId: data.equipmentTypeId } : {}),
        ...(data.make !== undefined ? { make: data.make } : {}),
        ...(data.model !== undefined ? { model: data.model } : {}),
        ...(data.year !== undefined ? { year: data.year } : {}),
        ...(data.assignedDriverId !== undefined ? { assignedDriverId: data.assignedDriverId } : {}),
        ...(data.cardHint !== undefined ? { cardHint: data.cardHint || null } : {}),
        ...(data.vin !== undefined ? { vin: data.vin } : {}),
        ...(data.registrationExpiry !== undefined ? { registrationExpiry: dateOrNull(data.registrationExpiry) } : {}),
        ...(data.insuranceExpiry !== undefined ? { insuranceExpiry: dateOrNull(data.insuranceExpiry) } : {}),
        ownershipType: nextOwnership,
        businessPartnerName: nextPartnerName,
        ...(data.odometerKm !== undefined ? { odometerKm: data.odometerKm } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        version: { increment: 1 },
      },
      include: { equipmentType: true },
    });
    await writeAudit({ req, action: 'TRUCK_UPDATED', entityType: 'Truck', entityId: id, previousValue: prev, newValue: updated });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

masterDataRouter.delete('/trucks/:id', requireAuth, requireTenant, requirePermission('trucks.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const prev = await prisma.truck.findFirst({ where: { id, companyId } });
    if (!prev) throw new AppError(404, 'NOT_FOUND', 'truck.notFound');
    await prisma.truck.update({
      where: { id },
      data: { active: false, status: TruckStatus.OUT_OF_SERVICE, version: { increment: 1 } },
    });
    await writeAudit({ req, action: 'TRUCK_DELETED', entityType: 'Truck', entityId: id, previousValue: prev });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Explicit garage/release/out-of-service transitions (R-GAR-03, AT-08)
const truckActionSchema = z.object({
  reason: z.string().max(500).optional(),
});

async function runTruckAction(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction, action: TruckAction) {
  try {
    const id = String(req.params.id);
    const { reason } = truckActionSchema.parse(req.body ?? {});
    const updated = await prisma.$transaction(async (tx) => {
      const truck = await tx.truck.findFirst({ where: { id, companyId: req.tenant!.companyId } });
      if (!truck) throw new AppError(404, 'NOT_FOUND', 'truck.notFound');
      const transition = truckStep(truck.status, action);
      if (!transition.ok) {
        throw new AppError(409, 'INVALID_TRUCK_TRANSITION', 'truck.invalidTransition', { from: truck.status, action });
      }
      const nextTruck = await tx.truck.update({
        where: { id },
        data: { status: transition.to as TruckStatus, version: { increment: 1 } },
        include: { equipmentType: true },
      });
      await tx.fleetStatusHistory.create({
        data: {
          id: ulid(),
          truckId: id,
          fromStatus: truck.status,
          toStatus: transition.to as TruckStatus,
          reason: reason ?? action,
          actorId: req.principal!.userId,
        },
      });
      if (action === 'RELEASE') {
        await tx.maintenanceWorkOrder.updateMany({
          where: { truckId: id, status: 'COMPLETED', releasedAt: null },
          data: { releasedAt: new Date(), releasedById: req.principal!.userId },
        });
      }
      await writeAudit(
        {
          req,
          action: `TRUCK_${action}`,
          entityType: 'Truck',
          entityId: id,
          previousValue: { status: truck.status },
          newValue: { status: transition.to },
          reason: reason ?? null,
        },
        tx,
      );
      return nextTruck;
    });
    void notifyCompanyStaff(req.tenant!.companyId, {
      excludeUserId: req.principal!.userId,
      eventType: action === 'RELEASE' ? 'VEHICLE_RELEASED' : 'VEHICLE_UNAVAILABLE',
      entityType: 'Truck',
      entityId: id,
      title: `Vehicle ${updated.unitNumber} · ${updated.status}`,
      body: `Unit ${updated.unitNumber} (${updated.plate}) status changed to ${updated.status}${reason ? ` — ${reason}` : ''}.`,
      priority: action === 'MARK_OUT_OF_SERVICE' ? 'high' : 'normal',
      category: 'fleet',
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
}

masterDataRouter.post('/trucks/:id/enter-garage', requireAuth, requireTenant, requirePermission('maintenance.manage'), (req, res, next) =>
  runTruckAction(req, res, next, 'ENTER_GARAGE'),
);
masterDataRouter.post('/trucks/:id/release', requireAuth, requireTenant, requirePermission('trucks.release'), (req, res, next) =>
  runTruckAction(req, res, next, 'RELEASE'),
);
masterDataRouter.post('/trucks/:id/out-of-service', requireAuth, requireTenant, requirePermission('maintenance.manage'), (req, res, next) =>
  runTruckAction(req, res, next, 'MARK_OUT_OF_SERVICE'),
);

// ── Reference master data catalogues ───────────────────────────────────────
masterDataRouter.get('/master-data/catalogues', requireAuth, async (_req, res, next) => {
  try {
    const [equipmentTypes, workTypes, materials, billingMethods, expenseCategories, maintenanceCategories, technicians, locations] =
      await Promise.all([
        prisma.equipmentType.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.workType.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.material.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
        prisma.billingMethod.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.expenseCategory.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.maintenanceCategory.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.technician.findMany({ where: { active: true }, orderBy: { fullName: 'asc' } }),
        prisma.location.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      ]);
    res.json({
      equipmentTypes,
      workTypes,
      materials,
      billingMethods,
      expenseCategories,
      maintenanceCategories,
      technicians,
      locations,
    });
  } catch (err) {
    next(err);
  }
});
