import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { resolvePermissions, type Permission, type Principal, type Role } from '../domain/rbac/permissions.ts';
import { verifyAccessToken } from '../utils/jwt.ts';
import { AppError } from './errorHandler.ts';
import { ROLE_ABILITIES, type Ability, type VeloceRole } from '../domain/rbac/abilities.ts';

export interface TenantContext {
  companyId: string;
  companySlug: string;
  membershipId: string;
  roleKey: string;
}

declare global {
  namespace Express {
    interface Request {
      principal?: Principal & {
        email: string | null;
        isPlatformAdmin: boolean;
        companyId: string | null;
        companySlug: string | null;
        membershipId: string | null;
        companyRole: string | null;
        veloceRole: VeloceRole;
        abilities: ReadonlySet<Ability>;
      };
      tenant?: TenantContext;
    }
  }
}

export function mapCompanyRoleToVeloceRole(roleKey: string | null, isPlatformAdmin = false): VeloceRole {
  if (isPlatformAdmin || roleKey === 'SUPER_ADMIN') return 'super_admin';
  if (roleKey === 'ADMIN' || roleKey === 'COMPANY_OWNER' || roleKey === 'COMPANY_ADMIN') return 'admin';
  if (roleKey === 'DISPATCHER' || roleKey === 'DISPATCHER_ADMIN' || roleKey === 'OFFICE_STAFF') return 'dispatcher';
  if (roleKey === 'GARAGE_SUPERVISOR') return 'supervisor';
  if (roleKey === 'DRIVER') return 'driver';
  if (roleKey === 'CLIENT') return 'client';
  if (roleKey === 'REPORT_VIEWER' || roleKey === 'MANAGEMENT') return 'report_viewer';
  return 'report_viewer';
}

export function mapCompanyRoleToDomainRoles(roleKey: string | null, fallbackRoles: readonly Role[] = []): Role[] {
  if (!roleKey) return [...fallbackRoles];
  if (roleKey === 'COMPANY_OWNER' || roleKey === 'COMPANY_ADMIN' || roleKey === 'DISPATCHER_ADMIN') {
    return ['DISPATCHER_ADMIN'];
  }
  if (roleKey === 'OFFICE_STAFF' || roleKey === 'DRIVER' || roleKey === 'GARAGE_SUPERVISOR' || roleKey === 'MANAGEMENT') {
    return [roleKey];
  }
  return [...fallbackRoles];
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized'));
    return;
  }
  const payload = verifyAccessToken(token, env.AUTH_SECRET);
  if (!payload) {
    next(new AppError(401, 'INVALID_TOKEN', 'auth.invalidToken'));
    return;
  }
  const effectiveRoles = mapCompanyRoleToDomainRoles(payload.companyRole, payload.roles);
  const veloceRole = mapCompanyRoleToVeloceRole(payload.companyRole, Boolean(payload.isPlatformAdmin));
  req.principal = {
    userId: payload.sub,
    email: payload.email,
    roles: effectiveRoles,
    permissions: resolvePermissions(effectiveRoles),
    driverId: payload.driverId,
    isPlatformAdmin: Boolean(payload.isPlatformAdmin),
    companyId: payload.companyId ?? null,
    companySlug: payload.companySlug ?? null,
    membershipId: payload.membershipId ?? null,
    companyRole: payload.companyRole ?? null,
    veloceRole,
    abilities: new Set(ROLE_ABILITIES[veloceRole]),
  };
  next();
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.principal) {
    next(new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized'));
    return;
  }
  if (!req.principal.isPlatformAdmin) {
    next(new AppError(403, 'PLATFORM_ADMIN_REQUIRED', 'auth.platformAdminRequired'));
    return;
  }
  next();
}

/**
 * Resolves and strictly validates the authenticated user's active company tenant.
 * Never trusts companyId from request body; verifies live membership + ACTIVE company status in MySQL.
 */
export async function requireTenant(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.principal) {
      next(new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized'));
      return;
    }
    const companyId = req.principal.companyId;
    if (!companyId) {
      next(new AppError(403, 'NO_ACTIVE_COMPANY', 'tenant.noActiveCompany'));
      return;
    }
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: req.principal.userId } },
      include: { company: true },
    });
    if (!membership || membership.status !== 'ACTIVE') {
      next(new AppError(403, 'MEMBERSHIP_INACTIVE', 'tenant.membershipInactive'));
      return;
    }
    if (membership.company.status === 'SUSPENDED') {
      next(new AppError(403, 'COMPANY_SUSPENDED', 'tenant.companySuspended'));
      return;
    }
    if (membership.company.status !== 'ACTIVE') {
      next(new AppError(403, 'COMPANY_NOT_ACTIVE', 'tenant.companyNotActive'));
      return;
    }

    const effectiveRoles = mapCompanyRoleToDomainRoles(membership.roleKey, req.principal.roles);
    const veloceRole = mapCompanyRoleToVeloceRole(membership.roleKey, req.principal.isPlatformAdmin);
    req.principal.roles = effectiveRoles;
    req.principal.permissions = resolvePermissions(effectiveRoles);
    req.principal.veloceRole = veloceRole;
    req.principal.abilities = new Set(ROLE_ABILITIES[veloceRole]);
    req.tenant = {
      companyId: membership.companyId,
      companySlug: membership.company.slug,
      membershipId: membership.id,
      roleKey: membership.roleKey,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAbility(ability: Ability) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.principal) {
      next(new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized'));
      return;
    }
    if (!req.principal.abilities.has(ability)) {
      next(new AppError(403, 'FORBIDDEN', 'auth.forbidden', { required: ability }));
      return;
    }
    next();
  };
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.principal) {
      next(new AppError(401, 'UNAUTHORIZED', 'auth.unauthorized'));
      return;
    }
    if (!req.principal.permissions.has(permission)) {
      next(new AppError(403, 'FORBIDDEN', 'auth.forbidden', { required: permission }));
      return;
    }
    next();
  };
}
