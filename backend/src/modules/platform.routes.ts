import { Router } from 'express';
import { CompanyStatus, RoleKey } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { z } from 'zod';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { requireAuth, requirePlatformAdmin } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writePlatformAudit } from '../services/audit.ts';
import { generateSecureToken, sha256Hex } from '../utils/jwt.ts';
import { sendAccountUpdatedEmail, sendApplicationApprovedEmail, sendLoginEmailChangedNoticeEmail } from '../services/email.ts';
import { primaryZoneForCountry } from '../domain/time/countryZones.ts';

export const platformRouter = Router();

const COMPANY_ADMIN_ROLES: RoleKey[] = [RoleKey.COMPANY_OWNER, RoleKey.COMPANY_ADMIN, RoleKey.ADMIN];

platformRouter.use('/platform', requireAuth, requirePlatformAdmin);

function slugify(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return base || 'company';
}

// ── Platform Dashboard KPIs & Charts ───────────────────────────────────────
platformRouter.get('/platform/dashboard', async (_req, res, next) => {
  try {
    const [
      appsByStatus,
      companiesByStatus,
      companiesByCountry,
      totalUsers,
      totalTrucks,
      totalDrivers,
      recentApplications,
      recentAudit,
    ] = await Promise.all([
      prisma.companyApplication.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.company.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.company.groupBy({ by: ['country'], _count: { _all: true } }),
      prisma.user.count({ where: { isPlatformAdmin: false, active: true } }),
      prisma.truck.count({ where: { active: true } }),
      prisma.driver.count({ where: { active: true } }),
      prisma.companyApplication.findMany({ orderBy: { submittedAt: 'desc' }, take: 8 }),
      prisma.platformAuditLog.findMany({ orderBy: { at: 'desc' }, take: 10 }),
    ]);

    const appMap = Object.fromEntries(appsByStatus.map((g) => [g.status, g._count._all]));
    const compMap = Object.fromEntries(companiesByStatus.map((g) => [g.status, g._count._all]));

    res.json({
      kpis: {
        totalApplications: appsByStatus.reduce((s, g) => s + g._count._all, 0),
        pendingApplications: (appMap.PENDING_REVIEW ?? 0) + (appMap.EMAIL_VERIFICATION_PENDING ?? 0),
        underReviewApplications: appMap.UNDER_REVIEW ?? 0,
        approvedApplications: appMap.APPROVED ?? 0,
        rejectedApplications: appMap.REJECTED ?? 0,
        activeCompanies: compMap.ACTIVE ?? 0,
        suspendedCompanies: compMap.SUSPENDED ?? 0,
        awaitingActivationCompanies: compMap.AWAITING_ACTIVATION ?? 0,
        totalCompanyUsers: totalUsers,
        totalTrucks,
        totalDrivers,
      },
      appsByStatus: appMap,
      companiesByStatus: compMap,
      companiesByCountry: Object.fromEntries(companiesByCountry.map((g) => [g.country, g._count._all])),
      recentApplications,
      recentAudit: recentAudit.map((a) => ({ ...a, id: a.id.toString() })),
    });
  } catch (err) {
    next(err);
  }
});

// ── Company Applications Review & Approval ─────────────────────────────────
platformRouter.get('/platform/applications', async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const q = String(req.query.q ?? '').trim();
    const items = await prisma.companyApplication.findMany({
      where: {
        ...(status ? { status: status as never } : {}),
        ...(q
          ? {
              OR: [
                { applicationReference: { contains: q } },
                { legalName: { contains: q } },
                { proposedOwnerEmail: { contains: q } },
                { registrationNumber: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { submittedAt: 'desc' },
      take: 100,
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/platform/applications/:id', async (req, res, next) => {
  try {
    const app = await prisma.companyApplication.findUnique({
      where: { id: String(req.params.id) },
      include: {
        statusHistory: { orderBy: { at: 'desc' } },
        notes: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    res.json(app);
  } catch (err) {
    next(err);
  }
});

platformRouter.post('/platform/applications/:id/start-review', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const app = await prisma.companyApplication.findUnique({ where: { id } });
    if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    if (!['PENDING_REVIEW', 'EMAIL_VERIFICATION_PENDING'].includes(app.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', 'application.invalidTransition');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.companyApplication.update({
        where: { id },
        data: { status: 'UNDER_REVIEW', assignedReviewerId: req.principal!.userId },
      });
      await tx.applicationStatusHistory.create({
        data: { id: ulid(), applicationId: id, fromStatus: app.status, toStatus: 'UNDER_REVIEW', actorId: req.principal!.userId, note: 'Review started' },
      });
      await writePlatformAudit({ req, action: 'APPLICATION_REVIEW_STARTED', entityType: 'CompanyApplication', entityId: id }, tx);
      return nextApp;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

platformRouter.post('/platform/applications/:id/notes', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const { body } = z.object({ body: z.string().min(1).max(4000) }).parse(req.body);
    const note = await prisma.applicationReviewNote.create({
      data: { id: ulid(), applicationId: id, body, authorId: req.principal!.userId },
    });
    res.status(201).json(note);
  } catch (err) {
    next(err);
  }
});

platformRouter.post('/platform/applications/:id/request-information', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const { message } = z.object({ message: z.string().min(5).max(2000) }).parse(req.body);
    const app = await prisma.companyApplication.findUnique({ where: { id } });
    if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    if (!['PENDING_REVIEW', 'UNDER_REVIEW'].includes(app.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', 'application.invalidTransition');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.companyApplication.update({
        where: { id },
        data: { status: 'ADDITIONAL_INFORMATION_REQUIRED', additionalInfoRequested: message, applicantMessage: message },
      });
      await tx.applicationStatusHistory.create({
        data: { id: ulid(), applicationId: id, fromStatus: app.status, toStatus: 'ADDITIONAL_INFORMATION_REQUIRED', actorId: req.principal!.userId, note: message },
      });
      await writePlatformAudit({ req, action: 'APPLICATION_INFO_REQUESTED', entityType: 'CompanyApplication', entityId: id, reason: message }, tx);
      return nextApp;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

platformRouter.post('/platform/applications/:id/reject', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const body = z.object({ reason: z.string().min(5).max(1000), applicantExplanation: z.string().min(5).max(2000) }).parse(req.body);
    const app = await prisma.companyApplication.findUnique({ where: { id } });
    if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    if (['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', 'application.invalidTransition');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.companyApplication.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectionReason: body.reason,
          applicantMessage: body.applicantExplanation,
          reviewedAt: new Date(),
        },
      });
      await tx.applicationStatusHistory.create({
        data: { id: ulid(), applicationId: id, fromStatus: app.status, toStatus: 'REJECTED', actorId: req.principal!.userId, note: body.reason },
      });
      await writePlatformAudit({ req, action: 'APPLICATION_REJECTED', entityType: 'CompanyApplication', entityId: id, reason: body.reason }, tx);
      return nextApp;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

/**
 * Concurrency-safe, idempotent Company Approval & Provisioning Transaction (MDP §13)
 */
platformRouter.post('/platform/applications/:id/approve', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const activationToken = generateSecureToken(32);

    const result = await prisma.$transaction(async (tx) => {
      const app = await tx.companyApplication.findUnique({ where: { id } });
      if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');
      if (app.status === 'APPROVED' || app.provisionedCompanyId) {
        throw new AppError(409, 'ALREADY_APPROVED', 'application.alreadyApproved');
      }
      if (['REJECTED', 'WITHDRAWN'].includes(app.status)) {
        throw new AppError(409, 'INVALID_TRANSITION', 'application.invalidTransition');
      }

      // Generate unique company slug
      const baseSlug = slugify(app.tradingName || app.legalName);
      let slug = baseSlug;
      let suffix = 1;
      while (await tx.company.findUnique({ where: { slug } })) {
        suffix++;
        slug = `${baseSlug}-${suffix}`;
      }

      // The company starts in its country's main time zone; admins can refine it in Settings → Region.
      const companyZone = primaryZoneForCountry(app.country) ?? env.DEFAULT_TIMEZONE;
      const company = await tx.company.create({
        data: {
          id: ulid(),
          applicationId: app.id,
          legalName: app.legalName,
          tradingName: app.tradingName,
          slug,
          registrationNumber: app.registrationNumber,
          businessType: app.businessType,
          country: app.country,
          timeZone: companyZone,
          provinceOrState: app.provinceOrState,
          city: app.city,
          address: app.address,
          postalCode: app.postalCode,
          website: app.website,
          email: app.companyEmail,
          phone: app.companyPhone,
          defaultLanguage: app.preferredLanguage,
          status: CompanyStatus.AWAITING_ACTIVATION,
          approvedAt: new Date(),
          approvedById: req.principal!.userId,
        },
      });

      await tx.companyStatusHistory.create({
        data: {
          id: ulid(),
          companyId: company.id,
          fromStatus: null,
          toStatus: CompanyStatus.AWAITING_ACTIVATION,
          reason: `Approved from application ${app.applicationReference}`,
          actorId: req.principal!.userId,
        },
      });

      await tx.companyEntitlement.create({
        data: { id: ulid(), companyId: company.id, planName: 'Standard' },
      });

      await tx.companyOnboardingProgress.create({
        data: { id: ulid(), companyId: company.id, currentStep: 1, completedSteps: [] },
      });

      // Default company settings (never inserts fake operational records)
      const defaultSettings = [
        { key: 'timesheet.weekStartDay', value: 1 },
        { key: 'paidTime.travelIsPaid', value: false },
        { key: 'gps.updateIntervalSeconds', value: 60 },
        { key: 'activation.oneTimeClaim', value: { token: activationToken, revealedAt: null } },
      ];
      for (const s of defaultSettings) {
        await tx.companySetting.create({
          data: { id: ulid(), companyId: company.id, key: s.key, value: s.value, provisional: true },
        });
      }

      // Proposed Company Owner user + INVITED membership with single-use hashed token
      const ownerEmail = app.proposedOwnerEmail.toLowerCase();
      let ownerUser = await tx.user.findUnique({ where: { email: ownerEmail } });
      if (!ownerUser) {
        ownerUser = await tx.user.create({
          data: {
            id: ulid(),
            email: ownerEmail,
            displayName: `${app.proposedOwnerFirstName} ${app.proposedOwnerLastName}`.trim(),
            active: true,
          },
        });
        await tx.userPreference.create({
          data: { userId: ownerUser.id, locale: app.preferredLanguage, timeZone: companyZone, theme: 'system' },
        });
      }

      const membership = await tx.companyMembership.create({
        data: {
          id: ulid(),
          companyId: company.id,
          userId: ownerUser.id,
          roleKey: RoleKey.COMPANY_OWNER,
          status: 'INVITED',
          invitationTokenHash: sha256Hex(activationToken),
          invitationExpiresAt: new Date(Date.now() + 7 * 86400_000),
          invitedById: req.principal!.userId,
        },
      });

      await tx.companyApplication.update({
        where: { id: app.id },
        data: {
          status: 'APPROVED',
          provisionedCompanyId: company.id,
          reviewedAt: new Date(),
          applicantMessage: 'Your company workspace has been approved. Use your activation link to set your password and complete onboarding.',
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          id: ulid(),
          applicationId: app.id,
          fromStatus: app.status,
          toStatus: 'APPROVED',
          actorId: req.principal!.userId,
          note: `Provisioned company ${company.slug}`,
        },
      });

      await writePlatformAudit(
        {
          req,
          companyId: company.id,
          action: 'COMPANY_APPLICATION_APPROVED',
          entityType: 'Company',
          entityId: company.id,
          newValue: { slug: company.slug, legalName: company.legalName, ownerEmail },
        },
        tx,
      );

      return { company, membership, ownerEmail, ownerName: `${app.proposedOwnerFirstName} ${app.proposedOwnerLastName}`.trim() };
    });

    const activationLink = `${env.APP_URL}/activate-account?token=${activationToken}`;
    const emailSent = await sendApplicationApprovedEmail({
      to: result.ownerEmail,
      ownerName: result.ownerName,
      companyName: result.company.legalName,
      activationToken,
      activationLink,
    });
    res.status(201).json({
      company: result.company,
      activationDeliveryStatus: emailSent ? 'SENT' : 'ONE_TIME_PORTAL_CLAIM',
      activationToken,
      activationLink,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Reissue a fresh single-use activation key for an approved company whose owner
 * lost or already viewed their previous one-time key (invalidates the old key).
 */
platformRouter.post('/platform/applications/:id/reissue-activation', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const activationToken = generateSecureToken(32);

    const result = await prisma.$transaction(async (tx) => {
      const app = await tx.companyApplication.findUnique({ where: { id } });
      if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');
      if (app.status !== 'APPROVED' || !app.provisionedCompanyId) {
        throw new AppError(409, 'NOT_APPROVED', 'application.notApproved');
      }

      const company = await tx.company.findUnique({ where: { id: app.provisionedCompanyId } });
      if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'company.notFound');

      const ownerEmail = app.proposedOwnerEmail.toLowerCase();
      const ownerUser = await tx.user.findUnique({ where: { email: ownerEmail } });
      if (!ownerUser) throw new AppError(404, 'OWNER_NOT_FOUND', 'user.notFound');

      const membership = await tx.companyMembership.findUnique({
        where: { companyId_userId: { companyId: company.id, userId: ownerUser.id } },
      });
      if (!membership) throw new AppError(404, 'MEMBERSHIP_NOT_FOUND', 'membership.notFound');
      if (membership.status === 'ACTIVE') {
        throw new AppError(409, 'ALREADY_ACTIVATED', 'application.alreadyActivated');
      }

      await tx.companyMembership.update({
        where: { id: membership.id },
        data: {
          invitationTokenHash: sha256Hex(activationToken),
          invitationExpiresAt: new Date(Date.now() + 7 * 86400_000),
          invitedById: req.principal!.userId,
        },
      });

      const existingSetting = await tx.companySetting.findFirst({
        where: { companyId: company.id, key: 'activation.oneTimeClaim' },
      });
      if (existingSetting) {
        await tx.companySetting.update({
          where: { id: existingSetting.id },
          data: { value: { token: activationToken, revealedAt: null } },
        });
      } else {
        await tx.companySetting.create({
          data: {
            id: ulid(),
            companyId: company.id,
            key: 'activation.oneTimeClaim',
            value: { token: activationToken, revealedAt: null },
            provisional: true,
          },
        });
      }

      await writePlatformAudit(
        {
          req,
          companyId: company.id,
          action: 'COMPANY_ACTIVATION_REISSUED',
          entityType: 'Company',
          entityId: company.id,
          newValue: { slug: company.slug, ownerEmail },
        },
        tx,
      );

      return { company, ownerEmail, ownerName: `${app.proposedOwnerFirstName} ${app.proposedOwnerLastName}`.trim() };
    });

    const activationLink = `${env.APP_URL}/activate-account?token=${activationToken}`;
    const emailSent = await sendApplicationApprovedEmail({
      to: result.ownerEmail,
      ownerName: result.ownerName,
      companyName: result.company.legalName,
      activationToken,
      activationLink,
      reissued: true,
    });
    res.json({
      company: result.company,
      activationDeliveryStatus: emailSent ? 'SENT' : 'ONE_TIME_PORTAL_CLAIM',
      activationToken,
      activationLink,
    });
  } catch (err) {
    next(err);
  }
});

// ── Platform Company Register & Lifecycle Management ───────────────────────
platformRouter.get('/platform/companies', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim();
    const status = req.query.status ? String(req.query.status) : undefined;
    const companies = await prisma.company.findMany({
      where: {
        ...(status ? { status: status as CompanyStatus } : {}),
        ...(q ? { OR: [{ legalName: { contains: q } }, { slug: { contains: q } }, { email: { contains: q } }] } : {}),
      },
      include: {
        entitlement: true,
        memberships: {
          where: { roleKey: { in: COMPANY_ADMIN_ROLES } },
          include: { user: { select: { id: true, email: true, displayName: true, active: true } } },
          orderBy: { createdAt: 'asc' },
        },
        _count: { select: { memberships: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const items = await Promise.all(
      companies.map(async (c) => {
        const [trucks, drivers, jobs] = await Promise.all([
          prisma.truck.count({ where: { companyId: c.id, active: true } }),
          prisma.driver.count({ where: { companyId: c.id, active: true } }),
          prisma.job.count({ where: { companyId: c.id } }),
        ]);
        return {
          ...c,
          usage: { users: c._count.memberships, trucks, drivers, jobs },
          owner: c.memberships.find((membership) => membership.roleKey === RoleKey.COMPANY_OWNER)?.user ?? null,
          adminAccounts: c.memberships.map((membership) => ({ ...membership.user, roleKey: membership.roleKey })),
        };
      }),
    );

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

/**
 * Change a tenant administrator's login credentials without replacing the user or membership.
 * All company data, entitlements, settings and feature flags remain attached to companyId/userId.
 */
platformRouter.patch('/platform/companies/:companyId/admin-accounts/:userId/credentials', async (req, res, next) => {
  try {
    const companyId = String(req.params.companyId);
    const userId = String(req.params.userId);
    const body = z.object({
      email: z.string().trim().email().max(254).optional(),
      password: z.string().min(8).max(128).optional(),
    }).refine((value) => value.email !== undefined || value.password !== undefined, {
      message: 'Email or password is required',
    }).parse(req.body);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId } },
      include: { user: true, company: { select: { legalName: true, tradingName: true } } },
    });
    if (!membership || !COMPANY_ADMIN_ROLES.includes(membership.roleKey)) {
      throw new AppError(404, 'ADMIN_ACCOUNT_NOT_FOUND', 'user.notFound');
    }

    const email = body.email?.toLowerCase();
    const emailChanged = Boolean(email && email !== membership.user.email?.toLowerCase());
    if (!emailChanged && !body.password) {
      throw new AppError(400, 'NO_CREDENTIAL_CHANGES', 'validation.noChanges');
    }
    if (emailChanged) {
      const taken = await prisma.user.findFirst({ where: { email, NOT: { id: userId } }, select: { id: true } });
      if (taken) throw new AppError(409, 'EMAIL_ALREADY_IN_USE', 'user.emailAlreadyExists');
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(emailChanged ? { email, emailVerifiedAt: new Date() } : {}),
          ...(body.password ? {
            passwordHash: await argon2.hash(body.password, { type: argon2.argon2id }),
            mustChangePassword: true,
            failedLoginCount: 0,
            lockedUntil: null,
          } : {}),
        },
      });
      await tx.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'CREDENTIALS_CHANGED_BY_PLATFORM_ADMIN' },
      });
      await writePlatformAudit({
        req,
        companyId,
        action: 'COMPANY_ADMIN_CREDENTIALS_UPDATED',
        entityType: 'User',
        entityId: userId,
        previousValue: { email: membership.user.email, roleKey: membership.roleKey },
        newValue: { email: emailChanged ? email : membership.user.email, passwordReset: Boolean(body.password), roleKey: membership.roleKey },
      }, tx);
    });

    const companyName = membership.company.tradingName || membership.company.legalName;
    const destination = emailChanged ? email! : membership.user.email;
    const changes = [
      ...(emailChanged ? [{ label: 'Login email', value: email! }] : []),
      ...(body.password ? [{ label: 'Password', value: 'Reset by the Platform Super Admin' }] : []),
    ];
    let emailSent: boolean | null = null;
    if (destination && changes.length) {
      emailSent = await sendAccountUpdatedEmail({
        to: destination,
        name: membership.user.displayName,
        companyName,
        changes,
        newPassword: body.password ?? null,
      }).catch(() => false);
      if (emailChanged && membership.user.email) {
        await sendLoginEmailChangedNoticeEmail({
          to: membership.user.email,
          driverName: membership.user.displayName,
          companyName,
          newEmail: email!,
        }).catch(() => false);
      }
    }

    res.json({
      id: userId,
      email: emailChanged ? email : membership.user.email,
      companyId,
      membershipId: membership.id,
      emailSent,
      credentialsChanged: true,
    });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/platform/companies/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const company = await prisma.company.findUnique({
      where: { id },
      include: {
        entitlement: true,
        onboarding: true,
        statusHistory: { orderBy: { at: 'desc' }, take: 20 },
        memberships: { include: { user: { select: { id: true, email: true, displayName: true, active: true } } } },
      },
    });
    if (!company) throw new AppError(404, 'NOT_FOUND', 'company.notFound');

    const [trucks, drivers, jobs, documents] = await Promise.all([
      prisma.truck.count({ where: { companyId: id, active: true } }),
      prisma.driver.count({ where: { companyId: id, active: true } }),
      prisma.job.count({ where: { companyId: id } }),
      prisma.document.count({ where: { companyId: id } }),
    ]);

    res.json({ ...company, usage: { trucks, drivers, jobs, documents } });
  } catch (err) {
    next(err);
  }
});

async function transitionCompanyStatus(
  req: import('express').Request,
  res: import('express').Response,
  next: import('express').NextFunction,
  toStatus: CompanyStatus,
  auditAction: string,
) {
  try {
    const id = String(req.params.id);
    const reason = z.object({ reason: z.string().min(3).max(1000) }).parse(req.body).reason;
    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) throw new AppError(404, 'NOT_FOUND', 'company.notFound');

    const updated = await prisma.$transaction(async (tx) => {
      const nextComp = await tx.company.update({
        where: { id },
        data: { status: toStatus, ...(toStatus === CompanyStatus.ARCHIVED ? { archivedAt: new Date() } : {}) },
      });
      await tx.companyStatusHistory.create({
        data: { id: ulid(), companyId: id, fromStatus: company.status, toStatus, reason, actorId: req.principal!.userId },
      });
      if (toStatus === CompanyStatus.SUSPENDED) {
        const members = await tx.companyMembership.findMany({ where: { companyId: id }, select: { userId: true } });
        await tx.authSession.updateMany({
          where: { userId: { in: members.map((m) => m.userId) }, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'COMPANY_SUSPENDED' },
        });
      }
      await writePlatformAudit({ req, companyId: id, action: auditAction, entityType: 'Company', entityId: id, previousValue: { status: company.status }, newValue: { status: toStatus }, reason }, tx);
      return nextComp;
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
}

platformRouter.post('/platform/companies/:id/suspend', (req, res, next) =>
  transitionCompanyStatus(req, res, next, CompanyStatus.SUSPENDED, 'COMPANY_SUSPENDED'),
);
platformRouter.post('/platform/companies/:id/reactivate', (req, res, next) =>
  transitionCompanyStatus(req, res, next, CompanyStatus.ACTIVE, 'COMPANY_REACTIVATED'),
);
platformRouter.post('/platform/companies/:id/archive', (req, res, next) =>
  transitionCompanyStatus(req, res, next, CompanyStatus.ARCHIVED, 'COMPANY_ARCHIVED'),
);

platformRouter.patch('/platform/companies/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const body = z
      .object({
        planName: z.string().max(64).optional(),
        maxTrucks: z.coerce.number().int().positive().nullable().optional(),
        maxDrivers: z.coerce.number().int().positive().nullable().optional(),
        maxUsers: z.coerce.number().int().positive().nullable().optional(),
      })
      .parse(req.body);

    const updated = await prisma.companyEntitlement.upsert({
      where: { companyId: id },
      update: {
        ...(body.planName !== undefined ? { planName: body.planName } : {}),
        ...(body.maxTrucks !== undefined ? { maxTrucks: body.maxTrucks } : {}),
        ...(body.maxDrivers !== undefined ? { maxDrivers: body.maxDrivers } : {}),
        ...(body.maxUsers !== undefined ? { maxUsers: body.maxUsers } : {}),
      },
      create: {
        id: ulid(),
        companyId: id,
        planName: body.planName ?? 'Standard',
        maxTrucks: body.maxTrucks ?? null,
        maxDrivers: body.maxDrivers ?? null,
        maxUsers: body.maxUsers ?? null,
      },
    });
    await writePlatformAudit({ req, companyId: id, action: 'COMPANY_ENTITLEMENTS_UPDATED', entityType: 'CompanyEntitlement', entityId: updated.id, newValue: updated });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/platform/audit', async (_req, res, next) => {
  try {
    const items = await prisma.platformAuditLog.findMany({ orderBy: { at: 'desc' }, take: 100 });
    res.json({ items: items.map((i) => ({ ...i, id: i.id.toString() })) });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/platform/system-health', async (_req, res, next) => {
  try {
    let dbOk = false;
    try { await prisma.$queryRaw`SELECT 1`; dbOk = true; } catch { dbOk = false; }
    res.json({
      status: dbOk ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        mysql: dbOk ? 'up' : 'down',
        smtp: env.SMTP_HOST ? 'configured' : 'not_configured',
        sms: env.SMS_PROVIDER ? 'configured' : 'not_configured',
        localAi: env.LOCAL_AI_ENABLED === 'true' ? 'enabled' : 'disabled',
      },
    });
  } catch (err) {
    next(err);
  }
});
