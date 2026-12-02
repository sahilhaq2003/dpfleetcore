import { Router, type NextFunction, type Request, type Response } from 'express';
import { Locale, RoleKey, type Prisma } from '@prisma/client';
import { ulid } from 'ulid';
import { z } from 'zod';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';
import { isKnownCountry } from '../domain/time/countryZones.ts';
import { generateSecureToken, sha256Hex } from '../utils/jwt.ts';

export const companyRouter = Router();

/** Company admins reach Settings via the 'settings' ability; domain roles via 'settings.manage'. Either may edit the profile. */
function requireSettingsAccess(req: Request, _res: Response, next: NextFunction): void {
  const p = req.principal;
  if (p && (p.permissions.has('settings.manage') || p.abilities.has('settings'))) {
    next();
    return;
  }
  next(new AppError(403, 'FORBIDDEN', 'auth.forbidden', { required: 'settings.manage' }));
}

companyRouter.use('/company', requireAuth, requireTenant);

companyRouter.get('/company/profile', async (req, res, next) => {
  try {
    const company = await prisma.company.findUnique({
      where: { id: req.tenant!.companyId },
      include: { entitlement: true, onboarding: true },
    });
    res.json(company);
  } catch (err) {
    next(err);
  }
});

companyRouter.patch('/company/profile', requireSettingsAccess, async (req, res, next) => {
  try {
    const body = z
      .object({
        tradingName: z.string().max(180).nullable().optional(),
        address: z.string().max(255).nullable().optional(),
        city: z.string().max(120).nullable().optional(),
        provinceOrState: z.string().max(64).nullable().optional(),
        postalCode: z.string().max(24).nullable().optional(),
        phone: z.string().max(32).nullable().optional(),
        email: z.string().email().nullable().optional(),
        country: z.string().transform((c) => c.trim().toUpperCase()).refine(isKnownCountry, 'Unknown country code').optional(),
        timeZone: z
          .string()
          .max(64)
          .refine((tz) => {
            try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); return true; } catch { return false; }
          }, 'Invalid IANA time zone')
          .optional(),
        reportingCurrency: z.enum(['CAD', 'USD']).optional(),
        defaultLanguage: z.enum(['fr-CA', 'en-CA']).optional(),
      })
      .parse(req.body);

    const updated = await prisma.company.update({
      where: { id: req.tenant!.companyId },
      data: {
        ...(body.tradingName !== undefined ? { tradingName: body.tradingName } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.city !== undefined ? { city: body.city } : {}),
        ...(body.provinceOrState !== undefined ? { provinceOrState: body.provinceOrState } : {}),
        ...(body.postalCode !== undefined ? { postalCode: body.postalCode } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.country !== undefined ? { country: body.country } : {}),
        ...(body.timeZone !== undefined ? { timeZone: body.timeZone } : {}),
        ...(body.reportingCurrency !== undefined ? { reportingCurrency: body.reportingCurrency } : {}),
        ...(body.defaultLanguage !== undefined
          ? { defaultLanguage: body.defaultLanguage === 'en-CA' ? Locale.en_CA : Locale.fr_CA }
          : {}),
      },
    });
    await writeAudit({ req, action: 'COMPANY_PROFILE_UPDATED', entityType: 'Company', entityId: updated.id, newValue: body });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

companyRouter.get('/company/users', requirePermission('users.manage'), async (req, res, next) => {
  try {
    const items = await prisma.companyMembership.findMany({
      where: { companyId: req.tenant!.companyId },
      include: { user: { select: { id: true, email: true, displayName: true, active: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

const COMPANY_ASSIGNABLE_ROLES = [
  'COMPANY_ADMIN',
  'DISPATCHER_ADMIN',
  'OFFICE_STAFF',
  'DRIVER',
  'GARAGE_SUPERVISOR',
  'MANAGEMENT',
] as const;

companyRouter.post('/company/invitations', requirePermission('users.manage'), async (req, res, next) => {
  try {
    // Privilege escalation guard: platform roles and COMPANY_OWNER cannot be granted here
    if (req.body?.isPlatformAdmin || req.body?.roleKey === 'PLATFORM_SUPER_ADMIN') {
      throw new AppError(403, 'PRIVILEGE_ESCALATION_BLOCKED', 'auth.forbidden');
    }
    const body = z
      .object({
        email: z.string().email(),
        displayName: z.string().min(2).max(120),
        roleKey: z.enum(COMPANY_ASSIGNABLE_ROLES),
      })
      .parse(req.body);

    const token = generateSecureToken(24);
    const email = body.email.toLowerCase();

    const membership = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email } });
      if (!user) {
        user = await tx.user.create({
          data: { id: ulid(), email, displayName: body.displayName.trim(), active: true },
        });
      }
      const existing = await tx.companyMembership.findUnique({
        where: { companyId_userId: { companyId: req.tenant!.companyId, userId: user.id } },
      });
      if (existing && existing.status === 'ACTIVE') {
        throw new AppError(409, 'ALREADY_MEMBER', 'company.alreadyMember');
      }
      const m = existing
        ? await tx.companyMembership.update({
            where: { id: existing.id },
            data: {
              roleKey: body.roleKey as RoleKey,
              status: 'INVITED',
              invitationTokenHash: sha256Hex(token),
              invitationExpiresAt: new Date(Date.now() + 7 * 86400_000),
              invitedById: req.principal!.userId,
            },
          })
        : await tx.companyMembership.create({
            data: {
              id: ulid(),
              companyId: req.tenant!.companyId,
              userId: user.id,
              roleKey: body.roleKey as RoleKey,
              status: 'INVITED',
              invitationTokenHash: sha256Hex(token),
              invitationExpiresAt: new Date(Date.now() + 7 * 86400_000),
              invitedById: req.principal!.userId,
            },
          });

      if (body.roleKey === 'DRIVER') {
        const hasDriver = await tx.driver.findUnique({ where: { userId: user.id } });
        if (!hasDriver) {
          await tx.driver.create({
            data: { id: ulid(), companyId: req.tenant!.companyId, userId: user.id, fullName: body.displayName.trim() },
          });
        }
      }
      await writeAudit({ req, action: 'EMPLOYEE_INVITED', entityType: 'CompanyMembership', entityId: m.id, newValue: { email, roleKey: body.roleKey } }, tx);
      return m;
    });

    res.status(201).json({
      membership,
      ...(env.NODE_ENV !== 'production' ? { activationLink: `${env.APP_URL}/activate-account?token=${token}`, activationToken: token } : {}),
    });
  } catch (err) {
    next(err);
  }
});

companyRouter.post('/company/memberships/:id/revoke', requirePermission('users.manage'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const m = await prisma.companyMembership.findFirst({ where: { id, companyId: req.tenant!.companyId } });
    if (!m) throw new AppError(404, 'NOT_FOUND', 'membership.notFound');
    const updated = await prisma.companyMembership.update({
      where: { id },
      data: { status: 'REVOKED', invitationTokenHash: null },
    });
    await writeAudit({ req, action: 'MEMBERSHIP_REVOKED', entityType: 'CompanyMembership', entityId: id });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

companyRouter.get('/company/onboarding', async (req, res, next) => {
  try {
    const progress = await prisma.companyOnboardingProgress.upsert({
      where: { companyId: req.tenant!.companyId },
      update: {},
      create: { id: ulid(), companyId: req.tenant!.companyId, currentStep: 1, completedSteps: [] },
    });
    res.json(progress);
  } catch (err) {
    next(err);
  }
});

companyRouter.patch('/company/onboarding', async (req, res, next) => {
  try {
    const body = z
      .object({
        currentStep: z.coerce.number().int().min(1).max(7).optional(),
        completedSteps: z.array(z.number().int().min(1).max(7)).optional(),
        complete: z.boolean().optional(),
      })
      .parse(req.body);

    const updated = await prisma.companyOnboardingProgress.upsert({
      where: { companyId: req.tenant!.companyId },
      update: {
        ...(body.currentStep !== undefined ? { currentStep: body.currentStep } : {}),
        ...(body.completedSteps !== undefined ? { completedSteps: body.completedSteps as Prisma.InputJsonValue } : {}),
        ...(body.complete ? { completedAt: new Date(), currentStep: 7 } : {}),
      },
      create: {
        id: ulid(),
        companyId: req.tenant!.companyId,
        currentStep: body.currentStep ?? 1,
        completedSteps: (body.completedSteps ?? []) as Prisma.InputJsonValue,
        completedAt: body.complete ? new Date() : null,
      },
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

companyRouter.get('/company/settings', async (req, res, next) => {
  try {
    const items = await prisma.companySetting.findMany({ where: { companyId: req.tenant!.companyId }, orderBy: { key: 'asc' } });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

companyRouter.patch('/company/settings', requirePermission('settings.manage'), async (req, res, next) => {
  try {
    const body = z.object({ key: z.string().min(1).max(96), value: z.unknown(), provisional: z.boolean().optional() }).parse(req.body);
    const updated = await prisma.companySetting.upsert({
      where: { companyId_key: { companyId: req.tenant!.companyId, key: body.key } },
      update: { value: body.value as Prisma.InputJsonValue, provisional: body.provisional ?? false, updatedById: req.principal!.userId },
      create: { id: ulid(), companyId: req.tenant!.companyId, key: body.key, value: body.value as Prisma.InputJsonValue, provisional: body.provisional ?? false, updatedById: req.principal!.userId },
    });
    await writeAudit({ req, action: 'COMPANY_SETTING_UPDATED', entityType: 'CompanySetting', entityId: updated.id, newValue: updated });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});
