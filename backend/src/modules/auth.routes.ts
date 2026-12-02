import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { CompanyStatus, Locale } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { z } from 'zod';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import type { Role } from '../domain/rbac/permissions.ts';
import { mapCompanyRoleToDomainRoles, mapCompanyRoleToVeloceRole, requireAuth } from '../middleware/auth.ts';
import { ROLE_ABILITIES } from '../domain/rbac/abilities.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit, writePlatformAudit } from '../services/audit.ts';
import { sendPasswordResetOtpEmail } from '../services/email.ts';
import { generateRefreshToken, sha256Hex, signAccessToken } from '../utils/jwt.ts';

export const authRouter = Router();

const REFRESH_COOKIE = 'vf_refresh';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const prefSchema = z.object({
  locale: z.enum(['fr-CA', 'en-CA']).optional(),
  timeZone: z.string().min(1).max(64).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
});

function setRefreshCookie(res: import('express').Response, token: string, ttlDays = env.REFRESH_TOKEN_TTL_DAYS): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: ttlDays * 86400 * 1000,
    path: '/api/v1/auth',
  });
}

authRouter.post('/auth/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        roles: { include: { role: true } },
        memberships: {
          where: { status: 'ACTIVE' },
          include: { company: true },
          orderBy: { createdAt: 'asc' },
        },
        preferences: true,
        driver: true,
      },
    });

    if (!user || !user.active || !user.passwordHash) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'auth.invalidCredentials');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError(429, 'ACCOUNT_LOCKED', 'auth.accountLocked', { lockedUntil: user.lockedUntil.toISOString() });
    }

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) {
      const nextCount = user.failedLoginCount + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount,
          ...(nextCount >= 5 ? { lockedUntil: new Date(Date.now() + 15 * 60_000) } : {}),
        },
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'auth.invalidCredentials');
    }

    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
    }

    const activeMemberships = user.memberships.filter((m) => m.company.status === CompanyStatus.ACTIVE);
    if (!user.isPlatformAdmin && user.memberships.length > 0 && activeMemberships.length === 0) {
      const suspended = user.memberships.some((m) => m.company.status === CompanyStatus.SUSPENDED);
      if (suspended) throw new AppError(403, 'COMPANY_SUSPENDED', 'tenant.companySuspended');
      throw new AppError(403, 'COMPANY_NOT_ACTIVE', 'tenant.companyNotActive');
    }

    const activeMembership = activeMemberships[0] ?? null;
    const legacyRoles = user.roles.map((r) => r.role.key as Role);
    const roles = mapCompanyRoleToDomainRoles(activeMembership?.roleKey ?? null, legacyRoles);
    const role = mapCompanyRoleToVeloceRole(activeMembership?.roleKey ?? null, user.isPlatformAdmin);

    const accessToken = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        roles,
        driverId: user.driver?.id ?? null,
        isPlatformAdmin: user.isPlatformAdmin,
        companyId: activeMembership?.companyId ?? null,
        companySlug: activeMembership?.company.slug ?? null,
        membershipId: activeMembership?.id ?? null,
        companyRole: activeMembership?.roleKey ?? null,
      },
      env.AUTH_SECRET,
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    const refreshToken = generateRefreshToken();
    const ttlDays = role === 'driver' ? 365 : env.REFRESH_TOKEN_TTL_DAYS;
    const expiresAt = new Date(Date.now() + ttlDays * 86400 * 1000);
    await prisma.authSession.create({
      data: {
        id: ulid(),
        userId: user.id,
        refreshTokenHash: sha256Hex(refreshToken),
        userAgent: req.header('user-agent')?.slice(0, 255) ?? null,
        ipHash: req.ip ? sha256Hex(req.ip) : null,
        expiresAt,
      },
    });
    setRefreshCookie(res, refreshToken, ttlDays);

    res.json({
      accessToken,
      ...(role === 'driver' ? { refreshToken } : {}),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        mustChangePassword: user.mustChangePassword,
        isPlatformAdmin: user.isPlatformAdmin,
        roles,
        role,
        abilities: ROLE_ABILITIES[role],
        companyRole: activeMembership?.roleKey ?? null,
        driverId: user.driver?.id ?? null,
        locale: user.preferences?.locale === 'fr_CA' ? 'fr-CA' : 'en-CA',
        timeZone: user.preferences?.timeZone ?? env.DEFAULT_TIMEZONE,
        theme: user.preferences?.theme ?? 'system',
        activeCompany: activeMembership
          ? {
              id: activeMembership.company.id,
              slug: activeMembership.company.slug,
              legalName: activeMembership.company.legalName,
              tradingName: activeMembership.company.tradingName,
              status: activeMembership.company.status,
              roleKey: activeMembership.roleKey,
            }
          : null,
        memberships: activeMemberships.map((m) => ({
          membershipId: m.id,
          companyId: m.company.id,
          slug: m.company.slug,
          legalName: m.company.legalName,
          tradingName: m.company.tradingName,
          roleKey: m.roleKey,
          status: m.company.status,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/refresh', async (req, res, next) => {
  try {
    const bodyToken = typeof (req.body as { refreshToken?: unknown } | undefined)?.refreshToken === 'string'
      ? (req.body as { refreshToken: string }).refreshToken
      : undefined;
    const rawToken = (req.cookies?.[REFRESH_COOKIE] as string | undefined) || bodyToken;
    if (!rawToken) throw new AppError(401, 'REFRESH_REQUIRED', 'auth.unauthorized');

    const session = await prisma.authSession.findFirst({
      where: { refreshTokenHash: sha256Hex(rawToken), revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!session) throw new AppError(401, 'SESSION_EXPIRED', 'auth.sessionExpired');

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        roles: { include: { role: true } },
        memberships: {
          where: { status: 'ACTIVE' },
          include: { company: true },
          orderBy: { createdAt: 'asc' },
        },
        preferences: true,
        driver: true,
      },
    });
    if (!user || !user.active) throw new AppError(401, 'USER_INACTIVE', 'auth.unauthorized');

    const activeMemberships = user.memberships.filter((m) => m.company.status === CompanyStatus.ACTIVE);
    const activeMembership = activeMemberships[0] ?? null;
    const legacyRoles = user.roles.map((r) => r.role.key as Role);
    const roles = mapCompanyRoleToDomainRoles(activeMembership?.roleKey ?? null, legacyRoles);
    const role = mapCompanyRoleToVeloceRole(activeMembership?.roleKey ?? null, user.isPlatformAdmin);

    const accessToken = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        roles,
        driverId: user.driver?.id ?? null,
        isPlatformAdmin: user.isPlatformAdmin,
        companyId: activeMembership?.companyId ?? null,
        companySlug: activeMembership?.company.slug ?? null,
        membershipId: activeMembership?.id ?? null,
        companyRole: activeMembership?.roleKey ?? null,
      },
      env.AUTH_SECRET,
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    if (role === 'driver') {
      const extended = new Date(Date.now() + 365 * 86400 * 1000);
      await prisma.authSession.update({ where: { id: session.id }, data: { expiresAt: extended } });
      setRefreshCookie(res, rawToken, 365);
    }

    res.json({
      accessToken,
      ...(role === 'driver' ? { refreshToken: rawToken } : {}),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        mustChangePassword: user.mustChangePassword,
        isPlatformAdmin: user.isPlatformAdmin,
        roles,
        role,
        abilities: ROLE_ABILITIES[role],
        companyRole: activeMembership?.roleKey ?? null,
        driverId: user.driver?.id ?? null,
        locale: user.preferences?.locale === 'fr_CA' ? 'fr-CA' : 'en-CA',
        timeZone: user.preferences?.timeZone ?? env.DEFAULT_TIMEZONE,
        theme: user.preferences?.theme ?? 'system',
        activeCompany: activeMembership
          ? {
              id: activeMembership.company.id,
              slug: activeMembership.company.slug,
              legalName: activeMembership.company.legalName,
              tradingName: activeMembership.company.tradingName,
              status: activeMembership.company.status,
              roleKey: activeMembership.roleKey,
            }
          : null,
        memberships: activeMemberships.map((m) => ({
          membershipId: m.id,
          companyId: m.company.id,
          slug: m.company.slug,
          legalName: m.company.legalName,
          tradingName: m.company.tradingName,
          roleKey: m.roleKey,
          status: m.company.status,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/auth/memberships', requireAuth, async (req, res, next) => {
  try {
    const memberships = await prisma.companyMembership.findMany({
      where: { userId: req.principal!.userId, status: 'ACTIVE' },
      include: { company: true },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      items: memberships.map((m) => ({
        membershipId: m.id,
        companyId: m.companyId,
        slug: m.company.slug,
        legalName: m.company.legalName,
        tradingName: m.company.tradingName,
        roleKey: m.roleKey,
        status: m.company.status,
      })),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/switch-company', requireAuth, async (req, res, next) => {
  try {
    const { companyId } = z.object({ companyId: z.string().min(1) }).parse(req.body);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: req.principal!.userId } },
      include: { company: true, user: { include: { driver: true, preferences: true } } },
    });
    if (!membership || membership.status !== 'ACTIVE') {
      throw new AppError(403, 'FORBIDDEN', 'tenant.membershipInactive');
    }
    if (membership.company.status !== CompanyStatus.ACTIVE) {
      throw new AppError(403, 'COMPANY_NOT_ACTIVE', 'tenant.companyNotActive');
    }

    const roles = mapCompanyRoleToDomainRoles(membership.roleKey);
    const role = mapCompanyRoleToVeloceRole(membership.roleKey, membership.user.isPlatformAdmin);
    const accessToken = signAccessToken(
      {
        sub: membership.userId,
        email: membership.user.email,
        roles,
        driverId: membership.user.driver?.id ?? null,
        isPlatformAdmin: membership.user.isPlatformAdmin,
        companyId: membership.companyId,
        companySlug: membership.company.slug,
        membershipId: membership.id,
        companyRole: membership.roleKey,
      },
      env.AUTH_SECRET,
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    res.json({
      accessToken,
      activeCompany: {
        id: membership.company.id,
        slug: membership.company.slug,
        legalName: membership.company.legalName,
        tradingName: membership.company.tradingName,
        status: membership.company.status,
        roleKey: membership.roleKey,
      },
      role,
      abilities: ROLE_ABILITIES[role],
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Single-use secure account & company workspace activation (MDP §15)
 */
authRouter.post('/auth/activate-invitation', async (req, res, next) => {
  try {
    const body = z
      .object({
        token: z.string().min(16),
        password: z.string().min(8).max(128),
        preferredLanguage: z.enum(['fr-CA', 'en-CA']).default('fr-CA'),
        acceptTerms: z.literal(true),
      })
      .parse(req.body);

    const hash = sha256Hex(body.token);
    const membership = await prisma.companyMembership.findUnique({
      where: { invitationTokenHash: hash },
      include: { company: true, user: { include: { driver: true } } },
    });
    if (!membership || membership.status !== 'INVITED') {
      throw new AppError(400, 'INVALID_INVITATION', 'auth.invalidInvitation');
    }
    if (membership.invitationExpiresAt && membership.invitationExpiresAt < new Date()) {
      throw new AppError(410, 'INVITATION_EXPIRED', 'auth.invitationExpired');
    }

    const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id });

    const activated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: membership.userId },
        data: { passwordHash, emailVerifiedAt: new Date(), active: true },
      });
      await tx.userPreference.upsert({
        where: { userId: membership.userId },
        update: { locale: body.preferredLanguage === 'en-CA' ? Locale.en_CA : Locale.fr_CA },
        create: {
          userId: membership.userId,
          locale: body.preferredLanguage === 'en-CA' ? Locale.en_CA : Locale.fr_CA,
          timeZone: 'America/Toronto',
          theme: 'system',
        },
      });
      await tx.companyMembership.update({
        where: { id: membership.id },
        data: { status: 'ACTIVE', joinedAt: new Date(), invitationTokenHash: null, invitationExpiresAt: null },
      });

      let company = membership.company;
      if (company.status === CompanyStatus.AWAITING_ACTIVATION) {
        company = await tx.company.update({
          where: { id: company.id },
          data: { status: CompanyStatus.ACTIVE, activatedAt: new Date() },
        });
        await tx.companyStatusHistory.create({
          data: {
            id: ulid(),
            companyId: company.id,
            fromStatus: CompanyStatus.AWAITING_ACTIVATION,
            toStatus: CompanyStatus.ACTIVE,
            reason: 'Company owner completed account activation',
            actorId: membership.userId,
          },
        });
        await writePlatformAudit(
          { req, companyId: company.id, actorId: membership.userId, action: 'COMPANY_ACTIVATED', entityType: 'Company', entityId: company.id },
          tx,
        );
      }
      await writeAudit(
        { req, companyId: company.id, actorId: membership.userId, action: 'MEMBERSHIP_ACTIVATED', entityType: 'CompanyMembership', entityId: membership.id },
        tx,
      );
      return company;
    });

    const roles = mapCompanyRoleToDomainRoles(membership.roleKey);
    const role = mapCompanyRoleToVeloceRole(membership.roleKey, membership.user.isPlatformAdmin);
    const accessToken = signAccessToken(
      {
        sub: membership.userId,
        email: membership.user.email,
        roles,
        driverId: membership.user.driver?.id ?? null,
        isPlatformAdmin: membership.user.isPlatformAdmin,
        companyId: activated.id,
        companySlug: activated.slug,
        membershipId: membership.id,
        companyRole: membership.roleKey,
      },
      env.AUTH_SECRET,
      env.ACCESS_TOKEN_TTL_SECONDS,
    );

    res.json({
      accessToken,
      user: {
        id: membership.user.id,
        email: membership.user.email,
        displayName: membership.user.displayName,
        isPlatformAdmin: membership.user.isPlatformAdmin,
        roles,
        role,
        abilities: ROLE_ABILITIES[role],
        companyRole: membership.roleKey,
        driverId: membership.user.driver?.id ?? null,
        locale: body.preferredLanguage,
        timeZone: 'America/Toronto',
        theme: 'system',
        activeCompany: {
          id: activated.id,
          slug: activated.slug,
          legalName: activated.legalName,
          tradingName: activated.tradingName,
          status: activated.status,
          roleKey: membership.roleKey,
        },
        memberships: [
          {
            membershipId: membership.id,
            companyId: activated.id,
            slug: activated.slug,
            legalName: activated.legalName,
            tradingName: activated.tradingName,
            roleKey: membership.roleKey,
            status: activated.status,
          },
        ],
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/logout', async (req, res, next) => {
  try {
    const bodyToken = typeof (req.body as { refreshToken?: unknown } | undefined)?.refreshToken === 'string'
      ? (req.body as { refreshToken: string }).refreshToken
      : undefined;
    const token = (req.cookies?.[REFRESH_COOKIE] as string | undefined) || bodyToken;
    if (token) {
      await prisma.authSession.updateMany({
        where: { refreshTokenHash: sha256Hex(token), revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
      });
    }
    res.clearCookie(REFRESH_COOKIE, {
      path: '/api/v1/auth',
      sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
      secure: env.NODE_ENV === 'production',
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

authRouter.get('/users/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.principal!.userId },
      include: { preferences: true, driver: true },
    });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'user.notFound');

    res.json({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      mustChangePassword: user.mustChangePassword,
      isPlatformAdmin: user.isPlatformAdmin,
      roles: req.principal!.roles,
      companyRole: req.principal!.companyRole,
      companyId: req.principal!.companyId,
      companySlug: req.principal!.companySlug,
      permissions: [...req.principal!.permissions],
      role: req.principal!.veloceRole,
      abilities: [...req.principal!.abilities],
      driverId: user.driver?.id ?? null,
      locale: user.preferences?.locale === 'fr_CA' ? 'fr-CA' : 'en-CA',
      timeZone: user.preferences?.timeZone ?? env.DEFAULT_TIMEZONE,
      theme: user.preferences?.theme ?? 'system',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.patch('/users/me/preferences', requireAuth, async (req, res, next) => {
  try {
    const body = prefSchema.parse(req.body);
    const pref = await prisma.userPreference.upsert({
      where: { userId: req.principal!.userId },
      update: {
        ...(body.locale ? { locale: body.locale === 'en-CA' ? 'en_CA' : 'fr_CA' } : {}),
        ...(body.timeZone ? { timeZone: body.timeZone } : {}),
        ...(body.theme ? { theme: body.theme } : {}),
      },
      create: {
        userId: req.principal!.userId,
        locale: body.locale === 'fr-CA' ? 'fr_CA' : 'en_CA',
        timeZone: body.timeZone ?? env.DEFAULT_TIMEZONE,
        theme: body.theme ?? 'system',
      },
    });
    res.json({
      locale: pref.locale === 'en_CA' ? 'en-CA' : 'fr-CA',
      timeZone: pref.timeZone,
      theme: pref.theme,
    });
  } catch (err) {
    next(err);
  }
});

// ── Forgot Password (6-digit Email OTP from info@dpfleetcore.com) ─────────
const OTP_EXPIRY_MINUTES = 10;
const OTP_COOLDOWN_MS = 30_000;
const OTP_MAX_ATTEMPTS = 5;

interface ResetTokenPayload {
  sub: string;
  cid: string;
  purpose: 'PASSWORD_RESET';
  exp: number;
}

function signPasswordResetToken(userId: string, challengeId: string): string {
  const payload: ResetTokenPayload = {
    sub: userId,
    cid: challengeId,
    purpose: 'PASSWORD_RESET',
    exp: Math.floor(Date.now() / 1000) + OTP_EXPIRY_MINUTES * 60,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', env.AUTH_SECRET).update(`pwdreset.${body}`).digest('base64url');
  return `${body}.${sig}`;
}

function verifyPasswordResetToken(token: string): ResetTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts as [string, string];
  const expected = createHmac('sha256', env.AUTH_SECRET).update(`pwdreset.${body}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ResetTokenPayload;
    if (parsed.purpose !== 'PASSWORD_RESET' || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

const forgotRequestSchema = z.object({
  email: z.string().trim().email().max(254),
});

const forgotVerifySchema = z.object({
  email: z.string().trim().email().max(254),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

const forgotResetSchema = z
  .object({
    resetToken: z.string().min(10),
    newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

authRouter.post('/auth/forgot-password/request', async (req, res, next) => {
  try {
    const { email } = forgotRequestSchema.parse(req.body);
    const normalized = email.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalized },
      select: { id: true, email: true, displayName: true, active: true },
    });

    // Always respond 200 for unknown emails to prevent account enumeration
    if (!user || !user.active || !user.email) {
      res.json({ ok: true, expiresInMinutes: OTP_EXPIRY_MINUTES });
      return;
    }

    // Rate-limit resend within 30 seconds
    const recent = await prisma.otpChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        consumedAt: null,
        createdAt: { gt: new Date(Date.now() - OTP_COOLDOWN_MS) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) {
      throw new AppError(429, 'OTP_COOLDOWN', 'auth.otpCooldown');
    }

    // Expire any previous unconsumed password reset challenges
    await prisma.otpChallenge.updateMany({
      where: { userId: user.id, purpose: 'PASSWORD_RESET', consumedAt: null },
      data: { consumedAt: new Date() },
    });

    const otp = String(randomInt(100000, 1000000));
    const codeHash = sha256Hex(`${user.id}:${otp}`);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60_000);

    const challenge = await prisma.otpChallenge.create({
      data: {
        id: ulid(),
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        codeHash,
        attempts: 0,
        expiresAt,
      },
    });

    const sent = await sendPasswordResetOtpEmail({
      to: user.email,
      displayName: user.displayName,
      otp,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });
    if (!sent) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } }).catch(() => undefined);
      throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'auth.emailDeliveryFailed');
    }

    res.json({ ok: true, expiresInMinutes: OTP_EXPIRY_MINUTES });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/forgot-password/verify', async (req, res, next) => {
  try {
    const { email, otp } = forgotVerifySchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, active: true },
    });
    if (!user || !user.active) {
      throw new AppError(400, 'INVALID_OTP', 'auth.invalidOtp');
    }

    const challenge = await prisma.otpChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) {
      throw new AppError(400, 'OTP_EXPIRED', 'auth.otpExpired');
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      throw new AppError(429, 'OTP_TOO_MANY_ATTEMPTS', 'auth.otpTooManyAttempts');
    }

    const expectedHash = sha256Hex(`${user.id}:${otp}`);
    const a = Buffer.from(challenge.codeHash);
    const b = Buffer.from(expectedHash);
    const matched = a.length === b.length && timingSafeEqual(a, b);
    if (!matched) {
      const nextAttempts = challenge.attempts + 1;
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: nextAttempts,
          ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { consumedAt: new Date() } : {}),
        },
      });
      throw new AppError(400, 'INVALID_OTP', 'auth.invalidOtp', {
        remainingAttempts: Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts),
      });
    }

    const resetToken = signPasswordResetToken(user.id, challenge.id);
    res.json({ ok: true, resetToken });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/forgot-password/reset', async (req, res, next) => {
  try {
    const { resetToken, newPassword } = forgotResetSchema.parse(req.body);
    const decoded = verifyPasswordResetToken(resetToken);
    if (!decoded) {
      throw new AppError(400, 'RESET_TOKEN_INVALID', 'auth.resetTokenInvalid');
    }

    const challenge = await prisma.otpChallenge.findFirst({
      where: {
        id: decoded.cid,
        userId: decoded.sub,
        purpose: 'PASSWORD_RESET',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!challenge) {
      throw new AppError(400, 'RESET_TOKEN_EXPIRED', 'auth.resetTokenExpired');
    }

    const passwordHash = await argon2.hash(newPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: decoded.sub },
        data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
      }),
      prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      }),
      prisma.authSession.updateMany({
        where: { userId: decoded.sub, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'PASSWORD_RESET' },
      }),
    ]);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ───────────── Change password while signed in (OTP to the account email) ─────────────

const changeConfirmSchema = z
  .object({
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
    newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string().min(8).max(128),
    refreshToken: z.string().optional(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'•'.repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}

authRouter.post('/auth/change-password/request', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.principal!.userId },
      select: { id: true, email: true, displayName: true, active: true },
    });
    if (!user || !user.active) throw new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized');
    if (!user.email) throw new AppError(400, 'NO_EMAIL_ON_ACCOUNT', 'auth.noEmailOnAccount');

    const recent = await prisma.otpChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'PASSWORD_CHANGE',
        consumedAt: null,
        createdAt: { gt: new Date(Date.now() - OTP_COOLDOWN_MS) },
      },
    });
    if (recent) throw new AppError(429, 'OTP_COOLDOWN', 'auth.otpCooldown');

    await prisma.otpChallenge.updateMany({
      where: { userId: user.id, purpose: 'PASSWORD_CHANGE', consumedAt: null },
      data: { consumedAt: new Date() },
    });

    const otp = String(randomInt(100000, 1000000));
    const challenge = await prisma.otpChallenge.create({
      data: {
        id: ulid(),
        userId: user.id,
        purpose: 'PASSWORD_CHANGE',
        codeHash: sha256Hex(`${user.id}:${otp}`),
        attempts: 0,
        expiresAt: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60_000),
      },
    });

    const sent = await sendPasswordResetOtpEmail({
      to: user.email,
      displayName: user.displayName,
      otp,
      expiresMinutes: OTP_EXPIRY_MINUTES,
      purpose: 'change',
    });
    if (!sent) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } }).catch(() => undefined);
      throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'auth.emailDeliveryFailed');
    }

    res.json({ ok: true, sentTo: maskEmail(user.email), expiresInMinutes: OTP_EXPIRY_MINUTES });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/change-password/confirm', requireAuth, async (req, res, next) => {
  try {
    const { otp, newPassword, refreshToken } = changeConfirmSchema.parse(req.body);
    const userId = req.principal!.userId;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, active: true, passwordHash: true },
    });
    if (!user || !user.active) throw new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized');

    const challenge = await prisma.otpChallenge.findFirst({
      where: { userId, purpose: 'PASSWORD_CHANGE', consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) throw new AppError(400, 'OTP_EXPIRED', 'auth.otpExpired');
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      throw new AppError(429, 'OTP_TOO_MANY_ATTEMPTS', 'auth.otpTooManyAttempts');
    }

    const a = Buffer.from(challenge.codeHash);
    const b = Buffer.from(sha256Hex(`${userId}:${otp}`));
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      const nextAttempts = challenge.attempts + 1;
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: nextAttempts, ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { consumedAt: new Date() } : {}) },
      });
      throw new AppError(400, 'INVALID_OTP', 'auth.invalidOtp', {
        remainingAttempts: Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts),
      });
    }

    if (user.passwordHash && (await argon2.verify(user.passwordHash, newPassword))) {
      throw new AppError(400, 'SAME_PASSWORD', 'auth.samePassword');
    }

    // Sign out every other device; keep the session that made this request signed in.
    const currentToken = (req.cookies?.[REFRESH_COOKIE] as string | undefined) || refreshToken;
    const currentHash = currentToken ? sha256Hex(currentToken) : null;

    const passwordHash = await argon2.hash(newPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
      }),
      prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } }),
      prisma.authSession.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(currentHash ? { NOT: { refreshTokenHash: currentHash } } : {}),
        },
        data: { revokedAt: new Date(), revokedReason: 'PASSWORD_CHANGED' },
      }),
    ]);

    await writeAudit({
      req,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: userId,
      newValue: { via: 'otp' },
    }).catch(() => undefined);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
