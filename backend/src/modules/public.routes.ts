import { Router } from 'express';
import { Locale, type Prisma } from '@prisma/client';
import { ulid } from 'ulid';
import { z } from 'zod';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { generateSecureToken, sha256Hex } from '../utils/jwt.ts';
import { writePlatformAudit } from '../services/audit.ts';
import { sendApplicationSubmittedEmail } from '../services/email.ts';
import { isKnownCountry } from '../domain/time/countryZones.ts';
import { notifyPlatformAdmins } from '../services/notifications.ts';

export const publicRouter = Router();

const applicationSchema = z.object({
  legalName: z.string().min(2).max(180),
  tradingName: z.string().max(180).nullable().optional(),
  registrationNumber: z.string().max(64).nullable().optional(),
  businessType: z.string().max(64).nullable().optional(),
  country: z
    .string()
    .transform((c) => c.trim().toUpperCase())
    .refine(isKnownCountry, 'Unknown country code')
    .default('CA'),
  provinceOrState: z.string().max(64).nullable().optional(),
  city: z.string().max(120).nullable().optional(),
  address: z.string().max(255).nullable().optional(),
  postalCode: z.string().max(24).nullable().optional(),
  website: z.string().max(255).nullable().optional(),
  companyEmail: z.string().email(),
  companyPhone: z.string().min(7).max(32),
  fleetInformation: z.object({
    trucks: z.coerce.number().int().min(1).max(10000),
    drivers: z.coerce.number().int().min(1).max(10000),
    officeStaff: z.coerce.number().int().min(0).max(5000).default(1),
    locations: z.coerce.number().int().min(1).max(500).default(1),
    activities: z.array(z.string()).default([]),
    regions: z.array(z.string()).default([]),
    currentMethod: z.string().max(255).optional(),
    requiredModules: z.array(z.string()).default([]),
    additionalRequirements: z.string().max(2000).optional(),
  }),
  proposedOwnerFirstName: z.string().min(1).max(80),
  proposedOwnerLastName: z.string().min(1).max(80),
  proposedOwnerTitle: z.string().max(80).nullable().optional(),
  proposedOwnerEmail: z.string().email(),
  proposedOwnerPhone: z.string().min(7).max(32),
  preferredLanguage: z.enum(['fr-CA', 'en-CA']).default('fr-CA'),
  consentAccepted: z.literal(true),
  policyVersion: z.string().max(32).default('2026-01'),
});

async function generateApplicationReference(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const count = await prisma.companyApplication.count();
  return `VF-APP-${year}-${String(count + 1).padStart(6, '0')}`;
}

publicRouter.post('/public/company-applications', async (req, res, next) => {
  try {
    const data = applicationSchema.parse(req.body);
    const ownerEmail = data.proposedOwnerEmail.toLowerCase();

    const duplicate = await prisma.companyApplication.findFirst({
      where: {
        proposedOwnerEmail: ownerEmail,
        status: { in: ['EMAIL_VERIFICATION_PENDING', 'PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'] },
      },
    });
    if (duplicate) {
      throw new AppError(409, 'DUPLICATE_APPLICATION', 'application.duplicate', {
        applicationReference: duplicate.applicationReference,
      });
    }

    const ref = await generateApplicationReference();
    const verifyToken = generateSecureToken(24);
    const statusToken = generateSecureToken(24);

    const created = await prisma.companyApplication.create({
      data: {
        id: ulid(),
        applicationReference: ref,
        legalName: data.legalName.trim(),
        tradingName: data.tradingName?.trim() || null,
        registrationNumber: data.registrationNumber?.trim() || null,
        businessType: data.businessType?.trim() || null,
        country: data.country,
        provinceOrState: data.provinceOrState?.trim() || null,
        city: data.city?.trim() || null,
        address: data.address?.trim() || null,
        postalCode: data.postalCode?.trim() || null,
        website: data.website?.trim() || null,
        companyEmail: data.companyEmail.toLowerCase(),
        companyPhone: data.companyPhone.trim(),
        fleetInformation: data.fleetInformation as Prisma.InputJsonValue,
        proposedOwnerFirstName: data.proposedOwnerFirstName.trim(),
        proposedOwnerLastName: data.proposedOwnerLastName.trim(),
        proposedOwnerTitle: data.proposedOwnerTitle?.trim() || null,
        proposedOwnerEmail: ownerEmail,
        proposedOwnerPhone: data.proposedOwnerPhone.trim(),
        preferredLanguage: data.preferredLanguage === 'en-CA' ? Locale.en_CA : Locale.fr_CA,
        emailVerified: false,
        emailVerifyTokenHash: sha256Hex(verifyToken),
        emailVerifyExpiresAt: new Date(Date.now() + 24 * 3600_000),
        statusTokenHash: sha256Hex(statusToken),
        status: 'EMAIL_VERIFICATION_PENDING',
        policyVersion: data.policyVersion,
        statusHistory: {
          create: {
            id: ulid(),
            fromStatus: null,
            toStatus: 'EMAIL_VERIFICATION_PENDING',
            note: 'Public company access request submitted',
          },
        },
      },
    });

    await writePlatformAudit({
      req,
      action: 'COMPANY_APPLICATION_SUBMITTED',
      entityType: 'CompanyApplication',
      entityId: created.id,
      newValue: { reference: ref, legalName: created.legalName },
    });

    void notifyPlatformAdmins({
      eventType: 'COMPANY_APPLICATION_SUBMITTED',
      entityType: 'CompanyApplication',
      entityId: created.id,
      title: `New Company Application · ${created.legalName}`,
      body: `${created.proposedOwnerFirstName} ${created.proposedOwnerLastName} (${created.proposedOwnerEmail}) submitted application ${ref}.`,
      priority: 'high',
      category: 'platform',
      actions: [
        { id: 'review_app', label: 'Review Company', kind: 'navigate', to: '/platform/applications', tone: 'primary' },
      ],
    });

    const smtpConfigured = Boolean(env.SMTP_HOST);
    if (smtpConfigured) {
      void sendApplicationSubmittedEmail({
        to: created.proposedOwnerEmail,
        ownerName: `${created.proposedOwnerFirstName} ${created.proposedOwnerLastName}`.trim(),
        companyName: created.legalName,
        applicationReference: created.applicationReference,
      });
    }
    res.status(201).json({
      applicationReference: created.applicationReference,
      status: created.status,
      submittedAt: created.submittedAt,
      emailDeliveryStatus: smtpConfigured ? 'QUEUED' : 'NOT_CONFIGURED',
      // In development when SMTP is unconfigured, expose verification/status tokens so end-to-end testing works truthfully
      ...(env.NODE_ENV !== 'production' && !smtpConfigured
        ? { devVerificationToken: verifyToken, devStatusToken: statusToken }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/public/company-applications/verify-email', async (req, res, next) => {
  try {
    const { token } = z.object({ token: z.string().min(8) }).parse(req.body);
    const hash = sha256Hex(token);
    const app = await prisma.companyApplication.findUnique({ where: { emailVerifyTokenHash: hash } });
    if (!app) throw new AppError(400, 'INVALID_TOKEN', 'application.invalidVerifyToken');
    if (app.emailVerified) throw new AppError(409, 'ALREADY_VERIFIED', 'application.alreadyVerified');
    if (app.emailVerifyExpiresAt && app.emailVerifyExpiresAt < new Date()) {
      throw new AppError(410, 'TOKEN_EXPIRED', 'application.tokenExpired');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.companyApplication.update({
        where: { id: app.id },
        data: {
          emailVerified: true,
          emailVerifyTokenHash: null,
          status: 'PENDING_REVIEW',
        },
      });
      await tx.applicationStatusHistory.create({
        data: {
          id: ulid(),
          applicationId: app.id,
          fromStatus: app.status,
          toStatus: 'PENDING_REVIEW',
          note: 'Applicant email verified',
        },
      });
      return nextApp;
    });

    res.json({
      applicationReference: updated.applicationReference,
      status: updated.status,
      emailVerified: true,
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.get('/public/company-applications/status', async (req, res, next) => {
  try {
    const ref = String(req.query.ref ?? '').trim();
    const token = String(req.query.token ?? '').trim();
    const email = String(req.query.email ?? '').trim().toLowerCase();
    if (!ref || (!token && !email)) {
      throw new AppError(400, 'VERIFICATION_REQUIRED', 'application.statusVerificationRequired');
    }

    const app = await prisma.companyApplication.findUnique({
      where: { applicationReference: ref },
      include: { statusHistory: { orderBy: { at: 'asc' } } },
    });
    if (!app) throw new AppError(404, 'NOT_FOUND', 'application.notFound');

    const tokenMatches = token ? app.statusTokenHash === sha256Hex(token) : false;
    const emailMatches = email ? app.proposedOwnerEmail.toLowerCase() === email : false;
    if (!tokenMatches && !emailMatches) {
      throw new AppError(403, 'FORBIDDEN', 'application.invalidCredentials');
    }

    let activationStatus: 'AVAILABLE' | 'ALREADY_REVEALED' | 'ACTIVATED' | 'EXPIRED' | null = null;
    if (app.status === 'APPROVED' && app.provisionedCompanyId) {
      const ownerUser = await prisma.user.findUnique({ where: { email: app.proposedOwnerEmail.toLowerCase() } });
      const membership = ownerUser
        ? await prisma.companyMembership.findUnique({
            where: { companyId_userId: { companyId: app.provisionedCompanyId, userId: ownerUser.id } },
          })
        : null;
      if (membership?.status === 'ACTIVE') {
        activationStatus = 'ACTIVATED';
      } else if (membership?.invitationExpiresAt && membership.invitationExpiresAt < new Date()) {
        activationStatus = 'EXPIRED';
      } else {
        const claim = await prisma.companySetting.findFirst({
          where: { companyId: app.provisionedCompanyId, key: 'activation.oneTimeClaim' },
        });
        const val = (claim?.value ?? null) as { token?: string | null; revealedAt?: string | null } | null;
        if (val?.token && !val.revealedAt) {
          activationStatus = 'AVAILABLE';
        } else {
          activationStatus = 'ALREADY_REVEALED';
        }
      }
    }

    // Never expose internal review notes!
    res.json({
      applicationReference: app.applicationReference,
      companyName: app.legalName,
      submittedAt: app.submittedAt,
      status: app.status,
      emailVerified: app.emailVerified,
      applicantMessage: app.applicantMessage,
      additionalInfoRequested: app.additionalInfoRequested,
      activationStatus,
      timeline: app.statusHistory.map((h) => ({
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        at: h.at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * One-time reveal of the company owner's activation key from the Status page.
 * Once revealed once, the plaintext token is permanently wiped; if needed again,
 * the Platform Super Admin must issue a new activation key.
 */
publicRouter.post('/public/company-applications/claim-activation-key', async (req, res, next) => {
  try {
    const body = z
      .object({
        applicationReference: z.string().min(3).max(40),
        email: z.string().email(),
      })
      .parse(req.body);

    const app = await prisma.companyApplication.findUnique({
      where: { applicationReference: body.applicationReference.trim() },
    });
    if (!app || app.proposedOwnerEmail.toLowerCase() !== body.email.trim().toLowerCase()) {
      throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    }
    if (app.status !== 'APPROVED' || !app.provisionedCompanyId) {
      throw new AppError(409, 'NOT_APPROVED', 'application.notApproved');
    }

    const companyId = app.provisionedCompanyId;
    const claimed = await prisma.$transaction(async (tx) => {
      const claim = await tx.companySetting.findFirst({
        where: { companyId, key: 'activation.oneTimeClaim' },
      });
      const val = (claim?.value ?? null) as { token?: string | null; revealedAt?: string | null } | null;
      if (!claim || !val?.token || val.revealedAt) {
        throw new AppError(409, 'ACTIVATION_KEY_ALREADY_REVEALED', 'application.activationKeyAlreadyRevealed');
      }

      await tx.companySetting.update({
        where: { id: claim.id },
        data: { value: { token: null, revealedAt: new Date().toISOString() } },
      });

      return val.token;
    });

    res.json({
      activationKey: claimed,
      activationLink: `${env.APP_URL}/activate-account?token=${claimed}`,
      oneTimeNotice: true,
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/public/company-applications/additional-information', async (req, res, next) => {
  try {
    const body = z
      .object({
        applicationReference: z.string().min(4),
        email: z.string().email(),
        response: z.string().min(3).max(4000),
      })
      .parse(req.body);

    const app = await prisma.companyApplication.findUnique({ where: { applicationReference: body.applicationReference } });
    if (!app || app.proposedOwnerEmail.toLowerCase() !== body.email.toLowerCase()) {
      throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    }
    if (app.status !== 'ADDITIONAL_INFORMATION_REQUIRED') {
      throw new AppError(409, 'INVALID_STATUS', 'application.notAwaitingInfo');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.companyApplication.update({
        where: { id: app.id },
        data: {
          additionalInfoResponse: { text: body.response, submittedAt: new Date().toISOString() },
          status: 'UNDER_REVIEW',
        },
      });
      await tx.applicationStatusHistory.create({
        data: {
          id: ulid(),
          applicationId: app.id,
          fromStatus: 'ADDITIONAL_INFORMATION_REQUIRED',
          toStatus: 'UNDER_REVIEW',
          note: 'Applicant submitted requested additional information',
        },
      });
      return nextApp;
    });

    res.json({ applicationReference: updated.applicationReference, status: updated.status });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/public/company-applications/withdraw', async (req, res, next) => {
  try {
    const body = z.object({ applicationReference: z.string().min(4), email: z.string().email() }).parse(req.body);
    const app = await prisma.companyApplication.findUnique({ where: { applicationReference: body.applicationReference } });
    if (!app || app.proposedOwnerEmail.toLowerCase() !== body.email.toLowerCase()) {
      throw new AppError(404, 'NOT_FOUND', 'application.notFound');
    }
    if (app.status === 'APPROVED' || app.status === 'WITHDRAWN') {
      throw new AppError(409, 'INVALID_STATUS', 'application.cannotWithdraw');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.companyApplication.update({ where: { id: app.id }, data: { status: 'WITHDRAWN' } });
      await tx.applicationStatusHistory.create({
        data: { id: ulid(), applicationId: app.id, fromStatus: app.status, toStatus: 'WITHDRAWN', note: 'Withdrawn by applicant' },
      });
      return nextApp;
    });
    res.json({ applicationReference: updated.applicationReference, status: updated.status });
  } catch (err) {
    next(err);
  }
});
