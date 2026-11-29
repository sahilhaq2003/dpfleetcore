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
