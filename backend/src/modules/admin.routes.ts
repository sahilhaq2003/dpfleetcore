import { Router } from 'express';
import { Prisma, RoleKey } from '@prisma/client';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { z } from 'zod';
import { prisma } from '../config/prisma.ts';
import { canManageUser, mayDeactivateSuperAdmin, VELOCE_ROLES, type VeloceRole } from '../domain/rbac/abilities.ts';
import { mapCompanyRoleToVeloceRole, requireAbility, requireAuth, requirePermission, requireTenant } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { writeAudit } from '../services/audit.ts';
import { sendStaffWelcomeEmail } from '../services/email.ts';
import {
  dispatchNotification,
  getUserPushSubscriptions,
  getVapidKeys,
  notifyCompanyStaff,
  notifyDriverById,
  removeUserPushSubscription,
  saveUserPushSubscription,
} from '../services/notifications.ts';

export const adminRouter = Router();

const VELOCE_TO_ROLE_KEY: Record<VeloceRole, RoleKey> = {
  super_admin: RoleKey.SUPER_ADMIN,
  admin: RoleKey.ADMIN,
  dispatcher: RoleKey.DISPATCHER,
  supervisor: RoleKey.GARAGE_SUPERVISOR,
  driver: RoleKey.DRIVER,
  client: RoleKey.CLIENT,
  report_viewer: RoleKey.REPORT_VIEWER,
};

// ── Users (Server-enforced §2 Role Hierarchy) ──────────────────────────────
adminRouter.get('/users', requireAuth, requireTenant, requireAbility('manage_users'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const memberships = await prisma.companyMembership.findMany({
      where: { companyId },
      include: {
        user: {
          include: {
            preferences: true,
            driver: { select: { id: true, employeeNo: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      items: memberships.map((m) => ({
        id: m.user.id,
        email: m.user.email,
        phoneE164: m.user.phoneE164,
        displayName: m.user.displayName,
        active: m.user.active && m.status === 'ACTIVE',
        role: mapCompanyRoleToVeloceRole(m.roleKey, m.user.isPlatformAdmin),
        roleKey: m.roleKey,
        roles: [m.roleKey],
        locale: m.user.preferences?.locale === 'fr_CA' ? 'fr-CA' : 'en-CA',
        driverId: m.user.driver?.id ?? null,
        createdAt: m.user.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

const createUserSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(120),
  password: z.string().min(8).max(128),
  role: z.enum(VELOCE_ROLES).default('dispatcher'),
});

adminRouter.post('/users', requireAuth, requireTenant, requireAbility('manage_users'), async (req, res, next) => {
  try {
    const data = createUserSchema.parse(req.body);
    const actorRole = req.principal!.veloceRole;
    if (!canManageUser(actorRole, 1, data.role, 2, data.role)) {
      throw new AppError(403, 'ROLE_HIERARCHY_VIOLATION', 'auth.roleHierarchyViolation');
    }
    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) throw new AppError(409, 'EMAIL_ALREADY_IN_USE', 'user.emailAlreadyExists');

    const companyId = req.tenant!.companyId;
    const roleKey = VELOCE_TO_ROLE_KEY[data.role];
    const passwordHash = await argon2.hash(data.password, { type: argon2.argon2id });
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: ulid(),
          email: data.email.toLowerCase(),
          emailVerifiedAt: new Date(),
          passwordHash,
          displayName: data.displayName.trim(),
          isPlatformAdmin: data.role === 'super_admin',
          // Admin-issued password: the user is asked to replace it after signing in.
          mustChangePassword: true,
          active: true,
        },
      });
      await tx.companyMembership.create({
        data: {
          id: ulid(),
          companyId,
          userId: user.id,
          roleKey,
          status: 'ACTIVE',
          invitedById: req.principal!.userId,
          joinedAt: new Date(),
        },
      });
      const dbRole = await tx.role.findUnique({ where: { key: roleKey } });
      if (dbRole) {
        await tx.userRole.create({ data: { userId: user.id, roleId: dbRole.id } });
      }
      await tx.userPreference.create({ data: { userId: user.id, locale: 'en_CA', timeZone: 'America/Toronto', theme: 'system' } });
      await writeAudit({ req, action: 'USER_CREATED', entityType: 'User', entityId: user.id, newValue: { email: user.email, role: data.role } }, tx);
      return user;
    });
    // Email the new user their username + temporary password. The account is already saved, so a
    // delivery failure must not fail the request — report it so the admin can share them manually.
    let welcomeEmailSent: boolean | null = null;
    if (created.email && data.role !== 'driver') {
      const company = await prisma.company.findUnique({ where: { id: companyId }, select: { tradingName: true, legalName: true } });
      const roleText: Partial<Record<VeloceRole, { label: string; access: string }>> = {
        supervisor: { label: 'Fleet & Maintenance Supervisor', access: 'You can use the fleet & maintenance dashboard, the fleet (trucks and their documents) and maintenance — on the web and in the mobile app.' },
        admin: { label: 'Administrator', access: 'You can manage dispatch, fleet, drivers, billing, reports and company settings.' },
        dispatcher: { label: 'Dispatcher', access: 'You can manage dispatch, jobs, fleet, drivers and billing.' },
        report_viewer: { label: 'Report Viewer', access: 'You can view the dashboard, reports and the live map.' },
        client: { label: 'Client', access: 'You can send and follow your job requests.' },
        super_admin: { label: 'Super Administrator', access: 'You have full access to the platform.' },
      };
      const text = roleText[data.role];
      welcomeEmailSent = await sendStaffWelcomeEmail({
        to: created.email,
        name: created.displayName,
        companyName: company?.tradingName || company?.legalName || 'DP FleetCore',
        password: data.password,
        roleLabel: text?.label ?? data.role,
        accessSummary: text?.access,
      }).catch(() => false);
    }
    res.status(201).json({ id: created.id, email: created.email, displayName: created.displayName, role: data.role, roleKey, active: created.active, welcomeEmailSent });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/users/:id', requireAuth, requireTenant, requireAbility('manage_users'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const body = z.object({ displayName: z.string().min(1).max(120).optional(), role: z.enum(VELOCE_ROLES).optional() }).parse(req.body);
    const membership = await prisma.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId: id } }, include: { user: true } });
    if (!membership) throw new AppError(404, 'USER_NOT_FOUND', 'user.notFound');

    const targetRole = mapCompanyRoleToVeloceRole(membership.roleKey, membership.user.isPlatformAdmin);
    const nextRole = body.role ?? targetRole;
    const actorIdNum = req.principal!.userId === id ? 1 : 1;
    const targetIdNum = req.principal!.userId === id ? 1 : 2;
    if (!canManageUser(req.principal!.veloceRole, actorIdNum, targetRole, targetIdNum, nextRole)) {
      throw new AppError(403, 'ROLE_HIERARCHY_VIOLATION', 'auth.roleHierarchyViolation');
    }

    await prisma.$transaction(async (tx) => {
      if (body.displayName) {
        await tx.user.update({ where: { id }, data: { displayName: body.displayName.trim() } });
      }
      if (body.role) {
        await tx.companyMembership.update({ where: { id: membership.id }, data: { roleKey: VELOCE_TO_ROLE_KEY[body.role] } });
      }
      await writeAudit({ req, action: 'USER_UPDATED', entityType: 'User', entityId: id, previousValue: { role: targetRole }, newValue: { role: nextRole, displayName: body.displayName } }, tx);
    });
    res.json({ id, role: nextRole });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/users/:id/deactivate', requireAuth, requireTenant, requireAbility('manage_users'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const membership = await prisma.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId: id } }, include: { user: true } });
    if (!membership) throw new AppError(404, 'USER_NOT_FOUND', 'user.notFound');

    const targetRole = mapCompanyRoleToVeloceRole(membership.roleKey, membership.user.isPlatformAdmin);
    const targetIdNum = req.principal!.userId === id ? 1 : 2;
    if (!canManageUser(req.principal!.veloceRole, 1, targetRole, targetIdNum, targetRole)) {
      throw new AppError(403, 'ROLE_HIERARCHY_VIOLATION', 'auth.roleHierarchyViolation');
    }

    const activeSuperAdmins = await prisma.user.count({ where: { active: true, isPlatformAdmin: true } });
    if (!mayDeactivateSuperAdmin(activeSuperAdmins, targetRole)) {
      throw new AppError(409, 'LAST_SUPER_ADMIN', 'user.cannotDeactivateLastSuperAdmin');
    }

    const user = await prisma.user.update({ where: { id }, data: { active: false, deactivatedAt: new Date() } });
    await prisma.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'USER_DEACTIVATED' } });
    await writeAudit({ req, action: 'USER_DEACTIVATED', entityType: 'User', entityId: id });
    res.json({ id: user.id, active: user.active });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/users/:id/activate', requireAuth, requireTenant, requireAbility('manage_users'), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const companyId = req.tenant!.companyId;
    const membership = await prisma.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId: id } }, include: { user: true } });
    if (!membership) throw new AppError(404, 'USER_NOT_FOUND', 'user.notFound');
    const targetRole = mapCompanyRoleToVeloceRole(membership.roleKey, membership.user.isPlatformAdmin);
    if (!canManageUser(req.principal!.veloceRole, 1, targetRole, 2, targetRole)) {
      throw new AppError(403, 'ROLE_HIERARCHY_VIOLATION', 'auth.roleHierarchyViolation');
    }
    const user = await prisma.user.update({ where: { id }, data: { active: true, deactivatedAt: null, failedLoginCount: 0, lockedUntil: null } });
    await writeAudit({ req, action: 'USER_ACTIVATED', entityType: 'User', entityId: id });
    res.json({ id: user.id, active: user.active });
  } catch (err) {
    next(err);
  }
});

// ── Settings ───────────────────────────────────────────────────────────────
adminRouter.get('/settings', requireAuth, async (_req, res, next) => {
  try {
    const items = await prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

const settingUpdateSchema = z.object({
  value: z.unknown(),
  provisional: z.boolean().optional(),
});

adminRouter.put('/settings/:key', requireAuth, requirePermission('settings.manage'), async (req, res, next) => {
  try {
    const key = String(req.params.key);
    const body = settingUpdateSchema.parse(req.body);
    const prev = await prisma.systemSetting.findUnique({ where: { key } });
    const updated = await prisma.systemSetting.upsert({
      where: { key },
      update: {
        value: body.value as Prisma.InputJsonValue,
        provisional: body.provisional ?? false,
        updatedById: req.principal!.userId,
      },
      create: {
        key,
        value: body.value as Prisma.InputJsonValue,
        provisional: body.provisional ?? false,
        updatedById: req.principal!.userId,
      },
    });
    await writeAudit({ req, action: 'SETTING_UPDATED', entityType: 'SystemSetting', entityId: key, previousValue: prev, newValue: updated });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ── Audit Logs (strictly tenant-scoped) ───────────────────────────────────
adminRouter.get('/audit-logs', requireAuth, requireTenant, requirePermission('audit.read'), async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const entityType = req.query.entityType ? String(req.query.entityType) : undefined;
    const action = req.query.action ? String(req.query.action) : undefined;
    const take = Math.min(Number(req.query.pageSize ?? 50), 100);
    const logs = await prisma.auditLog.findMany({
      where: {
        companyId,
        ...(entityType ? { entityType } : {}),
        ...(action ? { action: { contains: action } } : {}),
      },
      orderBy: { at: 'desc' },
      take,
    });
    res.json({
      items: logs.map((l) => ({ ...l, id: l.id.toString() })),
    });
  } catch (err) {
    next(err);
  }
});

// ── Notifications (tenant + user scoped, 7-day auto-expiry) ───────────────
const NOTIFICATION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

adminRouter.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const userId = req.principal!.userId;
    const companyId = req.principal!.companyId ?? null;
    const cutoff = new Date(Date.now() - NOTIFICATION_RETENTION_MS);
    const where = req.principal!.isPlatformAdmin && !companyId
      ? { userId, createdAt: { gte: cutoff } }
      : { userId, createdAt: { gte: cutoff }, ...(companyId ? { OR: [{ companyId }, { companyId: null }] } : {}) };
    const items = await prisma.notification.findMany({
      where,
      include: { deliveries: { select: { channel: true, status: true, sentAt: true } } },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    const unreadCount = items.filter((n) => !n.readAt).length;
    res.json({ items, unreadCount });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/notifications/:id', requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.notification.findFirst({
      where: { id, userId: req.principal!.userId },
      select: { id: true },
    });
    if (!existing) {
      res.status(204).end();
      return;
    }
    await prisma.notificationDelivery.deleteMany({ where: { notificationId: id } });
    await prisma.notification.delete({ where: { id } });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/notifications', requireAuth, async (req, res, next) => {
  try {
    const userId = req.principal!.userId;
    const rows = await prisma.notification.findMany({
      where: { userId },
      select: { id: true },
    });
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      await prisma.notificationDelivery.deleteMany({ where: { notificationId: { in: ids } } });
      await prisma.notification.deleteMany({ where: { id: { in: ids } } });
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const n = await prisma.notification.findFirst({ where: { id, userId: req.principal!.userId } });
    if (!n) throw new AppError(404, 'NOT_FOUND', 'notification.notFound');
    const updated = await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/read-all', requireAuth, async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.principal!.userId, readAt: null },
      data: { readAt: new Date() },
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ── Background Web Push & Notification Preferences (Admin + Driver) ───────
adminRouter.get('/notifications/push/vapid-public-key', requireAuth, async (_req, res, next) => {
  try {
    const keys = await getVapidKeys();
    res.json({ publicKey: keys.publicKey });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/push/subscribe', requireAuth, async (req, res, next) => {
  try {
    const body = z
      .object({
        endpoint: z.string().url().max(1000),
        keys: z.object({
          p256dh: z.string().min(10).max(300),
          auth: z.string().min(6).max(200),
        }),
      })
      .parse(req.body);
    const userId = req.principal!.userId;
    const deviceCount = await saveUserPushSubscription(userId, {
      endpoint: body.endpoint,
      keys: body.keys,
      userAgent: req.header('user-agent')?.slice(0, 200) ?? null,
    });
    await prisma.userPreference.upsert({
      where: { userId },
      update: { notifyPush: true },
      create: { userId, notifyPush: true, notifyEmail: true, notifySms: false },
    });
    res.status(201).json({ ok: true, notifyPush: true, deviceCount });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/push/unsubscribe', requireAuth, async (req, res, next) => {
  try {
    const body = z.object({ endpoint: z.string().optional(), disableAll: z.boolean().optional() }).parse(req.body ?? {});
    const userId = req.principal!.userId;
    const deviceCount = await removeUserPushSubscription(userId, body.disableAll ? undefined : body.endpoint);
    if (body.disableAll || deviceCount === 0) {
      await prisma.userPreference.upsert({
        where: { userId },
        update: { notifyPush: false },
        create: { userId, notifyPush: false, notifyEmail: true, notifySms: false },
      });
    }
    res.json({ ok: true, deviceCount });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/notifications/preferences', requireAuth, async (req, res, next) => {
  try {
    const userId = req.principal!.userId;
    const [pref, subs] = await Promise.all([
      prisma.userPreference.findUnique({
        where: { userId },
        select: { notifyPush: true, notifyEmail: true, notifySms: true },
      }),
      getUserPushSubscriptions(userId),
    ]);
    res.json({
      notifyPush: pref ? pref.notifyPush : true,
      notifyEmail: pref ? pref.notifyEmail : true,
      notifySms: pref ? pref.notifySms : false,
      deviceCount: subs.length,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/notifications/preferences', requireAuth, async (req, res, next) => {
  try {
    const body = z
      .object({
        notifyPush: z.boolean().optional(),
        notifyEmail: z.boolean().optional(),
        notifySms: z.boolean().optional(),
      })
      .parse(req.body ?? {});
    const userId = req.principal!.userId;
    const pref = await prisma.userPreference.upsert({
      where: { userId },
      update: {
        ...(body.notifyPush !== undefined ? { notifyPush: body.notifyPush } : {}),
        ...(body.notifyEmail !== undefined ? { notifyEmail: body.notifyEmail } : {}),
        ...(body.notifySms !== undefined ? { notifySms: body.notifySms } : {}),
      },
      create: {
        userId,
        notifyPush: body.notifyPush ?? true,
        notifyEmail: body.notifyEmail ?? true,
        notifySms: body.notifySms ?? false,
      },
    });
    const subs = await getUserPushSubscriptions(userId);
    res.json({
      notifyPush: pref.notifyPush,
      notifyEmail: pref.notifyEmail,
      notifySms: pref.notifySms,
      deviceCount: subs.length,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/push/test', requireAuth, async (req, res, next) => {
  try {
    const userId = req.principal!.userId;
    await dispatchNotification({
      companyId: req.principal!.companyId ?? null,
      userId,
      eventType: 'PUSH_TEST',
      entityType: 'User',
      entityId: userId,
      title: 'DP FleetCore Push Active',
      body: 'Background & screen-off notifications are working on this device.',
      priority: 'high',
      category: 'system',
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/sos', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const body = z.object({
      message: z.string().max(500).optional(),
      latitude: z.number().min(-90).max(90).nullable().optional(),
      longitude: z.number().min(-180).max(180).nullable().optional(),
    }).parse(req.body ?? {});
    const driver = req.principal!.driverId
      ? await prisma.driver.findFirst({ where: { id: req.principal!.driverId, companyId }, select: { id: true, fullName: true, phoneE164: true } })
      : null;
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { slug: true } });
    const driverName = driver?.fullName ?? req.principal!.email ?? 'Driver';
    const coordsText = body.latitude != null && body.longitude != null
      ? ` GPS: ${body.latitude.toFixed(5)}, ${body.longitude.toFixed(5)}`
      : '';
    const entityId = driver?.id ?? req.principal!.userId;
    await notifyCompanyStaff(companyId, {
      eventType: 'DRIVER_EMERGENCY_SOS',
      entityType: 'Driver',
      entityId,
      title: `EMERGENCY SOS · ${driverName}`,
      body: `${body.message?.trim() || 'Driver triggered an emergency SOS alert.'}${driver?.phoneE164 ? ` Phone: ${driver.phoneE164}.` : ''}${coordsText}`,
      priority: 'urgent',
      category: 'emergency',
      sendEmailAlert: true,
      actions: [
        { id: 'open_map', label: 'Open Live Map', kind: 'navigate', to: `/app/${company?.slug ?? 'veloce-transport'}/map`, tone: 'danger' },
      ],
    });
    await writeAudit({ req, action: 'DRIVER_EMERGENCY_SOS', entityType: 'Driver', entityId, newValue: body });
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/notifications/announce', requireAuth, requireTenant, async (req, res, next) => {
  try {
    if (!req.principal!.abilities.has('dispatch') && !req.principal!.abilities.has('settings')) {
      throw new AppError(403, 'FORBIDDEN', 'auth.forbidden');
    }
    const companyId = req.tenant!.companyId;
    const body = z.object({
      title: z.string().min(2).max(140),
      message: z.string().min(2).max(1000),
      priority: z.enum(['normal', 'high', 'urgent']).default('normal'),
      driverId: z.string().max(64).nullable().optional(),
    }).parse(req.body);
    const announcementId = ulid();
    if (body.driverId) {
      await notifyDriverById(companyId, body.driverId, {
        eventType: 'COMPANY_ANNOUNCEMENT',
        entityType: 'Announcement',
        entityId: announcementId,
        title: body.title.trim(),
        body: body.message.trim(),
        priority: body.priority,
        category: 'announcement',
      });
      res.status(201).json({ ok: true, recipients: 1 });
      return;
    }
    const drivers = await prisma.driver.findMany({
      where: { companyId, active: true, userId: { not: null } },
      select: { userId: true },
    });
    await Promise.all(
      drivers
        .filter((d): d is { userId: string } => Boolean(d.userId))
        .map((d) =>
          dispatchNotification({
            companyId,
            userId: d.userId,
            eventType: 'COMPANY_ANNOUNCEMENT',
            entityType: 'Announcement',
            entityId: announcementId,
            title: body.title.trim(),
            body: body.message.trim(),
            priority: body.priority,
            category: 'announcement',
          }),
        ),
    );
    res.status(201).json({ ok: true, recipients: drivers.length });
  } catch (err) {
    next(err);
  }
});

// ── Global Search (Ctrl+K, strictly tenant-scoped) ─────────────────────────
adminRouter.get('/search', requireAuth, requireTenant, async (req, res, next) => {
  try {
    const companyId = req.tenant!.companyId;
    const q = String(req.query.q ?? '').trim();
    if (!q) {
      res.json({ jobs: [], clients: [], drivers: [], trucks: [], tickets: [], workOrders: [] });
      return;
    }
    // Fleet & maintenance supervisors only search trucks and work orders.
    if (req.principal!.veloceRole === 'supervisor') {
      const [trucks, workOrders] = await Promise.all([
        prisma.truck.findMany({ where: { companyId, OR: [{ unitNumber: { contains: q } }, { plate: { contains: q } }], active: true }, take: 5, select: { id: true, unitNumber: true, plate: true, status: true } }),
        prisma.maintenanceWorkOrder.findMany({ where: { companyId, OR: [{ number: { contains: q } }, { reportedIssue: { contains: q } }] }, take: 5, select: { id: true, number: true, status: true } }),
      ]);
      res.json({ jobs: [], clients: [], drivers: [], trucks, tickets: [], workOrders });
      return;
    }
    const [jobs, clients, drivers, trucks, tickets, workOrders] = await Promise.all([
      prisma.job.findMany({
        where: { companyId, OR: [{ jobNumber: { contains: q } }, { clientReference: { contains: q } }, { projectName: { contains: q } }, { clientNameSnapshot: { contains: q } }] },
        take: 6,
        select: { id: true, jobNumber: true, clientReference: true, clientNameSnapshot: true, status: true, serviceDate: true },
      }),
      prisma.client.findMany({ where: { companyId, name: { contains: q }, active: true }, take: 5, select: { id: true, name: true } }),
      prisma.driver.findMany({ where: { companyId, fullName: { contains: q }, active: true }, take: 5, select: { id: true, fullName: true, employeeNo: true } }),
      prisma.truck.findMany({ where: { companyId, OR: [{ unitNumber: { contains: q } }, { plate: { contains: q } }], active: true }, take: 5, select: { id: true, unitNumber: true, plate: true, status: true } }),
      prisma.jobTicket.findMany({ where: { companyId, OR: [{ stableId: { contains: q } }, { ticketNumber: { contains: q } }] }, take: 5, select: { id: true, stableId: true, ticketNumber: true, status: true } }),
      prisma.maintenanceWorkOrder.findMany({ where: { companyId, OR: [{ number: { contains: q } }, { reportedIssue: { contains: q } }] }, take: 5, select: { id: true, number: true, status: true } }),
    ]);
    res.json({ jobs, clients, drivers, trucks, tickets, workOrders });
  } catch (err) {
    next(err);
  }
});
