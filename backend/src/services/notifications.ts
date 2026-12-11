import { createRequire } from 'node:module';
import type { Prisma } from '@prisma/client';
import type { Server as SocketIOServer } from 'socket.io';
import type WebPushLib from 'web-push';
import { ulid } from 'ulid';
import { prisma } from '../config/prisma.ts';
import { env } from '../config/env.ts';
import { verifyAccessToken } from '../utils/jwt.ts';
import { sendEmail } from './email.ts';
import { isStartReminderDue, jobStartUtcMs } from '../domain/dispatch/startReminder.ts';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushLib;

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string | null;
  createdAt?: string;
}

let cachedVapidKeys: { publicKey: string; privateKey: string } | null = null;

export async function getVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  if (cachedVapidKeys) return cachedVapidKeys;

  const existing = await prisma.appSetting.findFirst({
    where: { companyId: null, key: 'web_push_vapid_keys' },
  });
  if (existing?.value && typeof existing.value === 'object') {
    const val = existing.value as { publicKey?: string; privateKey?: string };
    if (val.publicKey && val.privateKey) {
      cachedVapidKeys = { publicKey: val.publicKey, privateKey: val.privateKey };
      webpush.setVapidDetails('mailto:info@dpfleetcore.com', cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
      return cachedVapidKeys;
    }
  }

  const generated = webpush.generateVAPIDKeys();
  cachedVapidKeys = { publicKey: generated.publicKey, privateKey: generated.privateKey };
  await prisma.appSetting
    .create({
      data: {
        id: ulid(),
        companyId: null,
        key: 'web_push_vapid_keys',
        value: cachedVapidKeys as unknown as Prisma.InputJsonValue,
      },
    })
    .catch(() => undefined);
  webpush.setVapidDetails('mailto:info@dpfleetcore.com', cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
  return cachedVapidKeys;
}

export async function getUserPushSubscriptions(userId: string): Promise<StoredPushSubscription[]> {
  const row = await prisma.appSetting.findFirst({
    where: { companyId: null, key: `push_subs:${userId}` },
  });
  if (!row?.value || !Array.isArray(row.value)) return [];
  return (row.value as unknown as StoredPushSubscription[]).filter(
    (s) => Boolean(s?.endpoint && s?.keys?.p256dh && s?.keys?.auth),
  );
}

export async function saveUserPushSubscription(userId: string, sub: StoredPushSubscription): Promise<number> {
  const key = `push_subs:${userId}`;
  const current = await getUserPushSubscriptions(userId);
  // Deduplicate by endpoint AND by userAgent so the same phone/browser never holds duplicate push endpoints
  const filtered = current.filter(
    (s) => s.endpoint !== sub.endpoint && (!sub.userAgent || s.userAgent !== sub.userAgent),
  );
  const next = [...filtered, { ...sub, createdAt: new Date().toISOString() }].slice(-5);
  const existing = await prisma.appSetting.findFirst({ where: { companyId: null, key }, select: { id: true } });
  if (existing) {
    await prisma.appSetting.update({
      where: { id: existing.id },
      data: { value: next as unknown as Prisma.InputJsonValue },
    });
  } else {
    await prisma.appSetting.create({
      data: { id: ulid(), companyId: null, key, value: next as unknown as Prisma.InputJsonValue },
    });
  }
  return next.length;
}

export async function removeUserPushSubscription(userId: string, endpoint?: string): Promise<number> {
  const key = `push_subs:${userId}`;
  const existing = await prisma.appSetting.findFirst({ where: { companyId: null, key }, select: { id: true, value: true } });
  if (!existing) return 0;
  const current = Array.isArray(existing.value) ? (existing.value as unknown as StoredPushSubscription[]) : [];
  const next = endpoint ? current.filter((s) => s.endpoint !== endpoint) : [];
  await prisma.appSetting.update({
    where: { id: existing.id },
    data: { value: next as unknown as Prisma.InputJsonValue },
  });
  return next.length;
}

/** A button on the phone's notification; tapping it opens the app at `url`. */
export type PushButton = { action: string; title: string; url: string };

async function sendWebPushToUser(
  userId: string,
  payload: { title: string; body: string; priority: NotificationPriority; url?: string; tag?: string; actions?: PushButton[] },
): Promise<boolean> {
  const subs = await getUserPushSubscriptions(userId);
  if (subs.length === 0) return false;
  await getVapidKeys();
  const bodyStr = JSON.stringify({
    title: payload.title,
    body: payload.body,
    priority: payload.priority,
    url: payload.url || '/',
    tag: payload.tag || 'dpfleetcore-alert',
    actions: payload.actions ?? [],
  });
  let delivered = false;
  const expiredEndpoints: string[] = [];
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          bodyStr,
          {
            TTL: 86400,
            urgency: payload.priority === 'urgent' || payload.priority === 'high' ? 'high' : 'normal',
          },
        );
        delivered = true;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    }),
  );
  for (const ep of expiredEndpoints) {
    await removeUserPushSubscription(userId, ep).catch(() => undefined);
  }
  return delivered;
}

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface NotificationAction {
  id: string;
  label: string;
  kind: 'navigate' | 'api';
  to?: string;
  method?: 'POST' | 'PATCH';
  endpoint?: string;
  body?: Record<string, unknown>;
  tone?: 'primary' | 'success' | 'danger' | 'neutral';
}

export interface DispatchNotificationInput {
  companyId?: string | null;
  userId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  title: string;
  body: string;
  priority?: NotificationPriority;
  category?: string;
  actions?: NotificationAction[];
  meta?: Record<string, unknown>;
  sendEmailAlert?: boolean;
  /** Buttons on the phone notification (web push) and the page it opens when tapped. */
  pushActions?: PushButton[];
  pushUrl?: string;
}

let ioServer: SocketIOServer | null = null;
let schedulerStarted = false;

export function registerNotificationSocket(io: SocketIOServer): void {
  ioServer = io;
  io.on('connection', (socket) => {
    const rawToken =
      (typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '') ||
      (typeof socket.handshake.headers.authorization === 'string'
        ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
        : '');
    if (!rawToken) return;
    try {
      const decoded = verifyAccessToken(rawToken, env.AUTH_SECRET);
      if (decoded?.sub) {
        void socket.join(`user:${decoded.sub}`);
      }
      if (decoded?.companyId) {
        void socket.join(`company:${decoded.companyId}`);
      }
    } catch {
      /* ignore invalid socket auth tokens */
    }
  });
}

/** Notify authenticated office clients as soon as a driver GPS fix is stored. */
export function broadcastLiveLocation(companyId: string, payload: {
  driverId: string;
  pingId: string;
  updatedAt: string;
}): void {
  ioServer?.to(`company:${companyId}`).emit('live-map:location', payload);
}

/** Notification text comes from user input (job titles, locations, notes): never inject it as HTML. */
function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export async function dispatchNotification(input: DispatchNotificationInput) {
  const priority: NotificationPriority = input.priority ?? 'normal';
  const payload = {
    title: input.title,
    body: input.body,
    priority,
    category: input.category ?? 'system',
    actions: input.actions ?? [],
    ...(input.meta ?? {}),
  };

  const created = await prisma.notification.create({
    data: {
      id: ulid(),
      companyId: input.companyId ?? null,
      userId: input.userId,
      eventType: input.eventType,
      entityType: input.entityType,
      entityId: input.entityId,
      payload: payload as unknown as Prisma.InputJsonValue,
    },
  });

  // Record in-app delivery
  await prisma.notificationDelivery
    .create({
      data: {
        id: ulid(),
        notificationId: created.id,
        channel: 'PUSH',
        status: 'SENT',
        attempts: 1,
        sentAt: new Date(),
      },
    })
    .catch(() => undefined);

  // Load user notification preferences (defaults to ON if no row yet)
  const prefs = await prisma.userPreference
    .findUnique({
      where: { userId: input.userId },
      select: { notifyPush: true, notifyEmail: true },
    })
    .catch(() => null);
  const allowPush = prefs ? prefs.notifyPush : true;
  const allowEmail = prefs ? prefs.notifyEmail : true;

  // Real-time Socket.IO push to recipient room
  if (ioServer) {
    ioServer.to(`user:${input.userId}`).emit('notification:new', {
      id: created.id,
      companyId: created.companyId,
      eventType: created.eventType,
      entityType: created.entityType,
      entityId: created.entityId,
      payload,
      readAt: null,
      createdAt: created.createdAt.toISOString(),
    });
  }

  // True Background Web Push (delivers even when mobile screen is OFF or PWA is closed)
  if (allowPush || priority === 'urgent') {
    const firstNavUrl = input.actions?.find((a) => a.kind === 'navigate' && a.to)?.to ?? input.pushUrl ?? '/';
    void sendWebPushToUser(input.userId, {
      title: input.title,
      body: input.body,
      priority,
      url: firstNavUrl,
      tag: `notif:${created.id}`,
      actions: input.pushActions,
    }).catch(() => undefined);
  }

  // Optional email delivery for high/urgent or explicitly requested events
  if ((input.sendEmailAlert && allowEmail) || priority === 'urgent') {
    void (async () => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: input.userId },
          select: { email: true, displayName: true },
        });
        if (!user?.email || !env.SMTP_HOST) return;
        const sent = await sendEmail({
          to: user.email,
          subject: `[DP FleetCore${priority === 'urgent' ? ' URGENT' : ''}] ${input.title}`,
          html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
            <div style="background:#0F172A;color:#fff;padding:18px 22px;border-bottom:3px solid ${priority === 'urgent' ? '#EF4444' : '#F59E0B'}">
              <strong style="font-size:16px">DP FleetCore</strong>
              <span style="float:right;font-size:11px;text-transform:uppercase;color:#F59E0B;font-weight:700">${priority}</span>
            </div>
            <div style="padding:22px;color:#1e293b;font-size:14px;line-height:1.6">
              <h2 style="margin:0 0 8px;color:#0F172A;font-size:17px">${escapeHtml(input.title)}</h2>
              <p style="margin:0 0 16px">${escapeHtml(input.body)}</p>
              <a href="${env.APP_URL}" style="display:inline-block;background:#2563EB;color:#fff;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:8px;font-size:13px">Open DP FleetCore</a>
            </div>
          </div>`,
          text: `${input.title}\n\n${input.body}\n\nOpen: ${env.APP_URL}`,
        });
        await prisma.notificationDelivery.create({
          data: {
            id: ulid(),
            notificationId: created.id,
            channel: 'EMAIL',
            status: sent ? 'SENT' : 'FAILED',
            attempts: 1,
            sentAt: sent ? new Date() : null,
            lastError: sent ? null : 'SMTP send failed',
          },
        });
      } catch {
        /* non-blocking email delivery */
      }
    })();
  }

  return created;
}

export async function notifyPlatformAdmins(
  input: Omit<DispatchNotificationInput, 'userId' | 'companyId'> & { companyId?: string | null },
) {
  const admins = await prisma.user.findMany({
    where: { isPlatformAdmin: true, active: true },
    select: { id: true },
  });
  await Promise.all(
    admins.map((a) =>
      dispatchNotification({
        ...input,
        companyId: input.companyId ?? null,
        userId: a.id,
      }).catch(() => undefined),
    ),
  );
}

export async function notifyCompanyStaff(
  companyId: string,
  input: Omit<DispatchNotificationInput, 'userId' | 'companyId'> & { excludeUserId?: string },
) {
  const memberships = await prisma.companyMembership.findMany({
    where: {
      companyId,
      status: 'ACTIVE',
      roleKey: {
        in: [
          'COMPANY_OWNER',
          'COMPANY_ADMIN',
          'ADMIN',
          'DISPATCHER',
          'DISPATCHER_ADMIN',
          'OFFICE_STAFF',
          'GARAGE_SUPERVISOR',
          'MANAGEMENT',
        ],
      },
    },
    select: { userId: true },
  });
  const uniqueIds = Array.from(new Set(memberships.map((m) => m.userId))).filter(
    (uid) => uid !== input.excludeUserId,
  );
  await Promise.all(
    uniqueIds.map((userId) =>
      dispatchNotification({
        ...input,
        companyId,
        userId,
      }).catch(() => undefined),
    ),
  );
}

/**
 * "Accept" on a job sent to a driver: a button in the in-app notification list (calls the API) and on
 * the phone's notification (opens the driver app, which accepts the job). The office sees "Accepted".
 */
export function acceptJobActions(jobId: string) {
  return {
    actions: [{ id: 'accept_job', label: 'Accept', kind: 'api' as const, method: 'POST' as const, endpoint: `/api/v1/jobs/${jobId}/status`, body: { status: 'accepted', note: 'Accepted from notification' }, tone: 'primary' as const }],
    pushActions: [{ action: 'accept_job', title: 'Accept', url: `/?acceptJob=${encodeURIComponent(jobId)}` }],
    pushUrl: `/?openJob=${encodeURIComponent(jobId)}`,
  };
}

export async function notifyDriverById(
  companyId: string,
  driverId: string,
  input: Omit<DispatchNotificationInput, 'userId' | 'companyId'>,
) {
  const driver = await prisma.driver.findFirst({
    where: { id: driverId, companyId, active: true },
    select: { userId: true },
  });
  if (!driver?.userId) return;
  await dispatchNotification({
    ...input,
    companyId,
    userId: driver.userId,
  }).catch(() => undefined);
}

export const NOTIFICATION_RETENTION_DAYS = 7;

export async function pruneExpiredNotifications(): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const expired = await prisma.notification.findMany({
      where: { createdAt: { lt: cutoff } },
      select: { id: true },
      take: 500,
    });
    if (expired.length === 0) return 0;
    const ids = expired.map((n) => n.id);
    await prisma.notificationDelivery.deleteMany({ where: { notificationId: { in: ids } } });
    const res = await prisma.notification.deleteMany({ where: { id: { in: ids } } });
    return res.count;
  } catch {
    return 0;
  }
}

/**
 * Background scheduler that checks every 5 minutes for upcoming trips starting
 * within the next 60 minutes and sends a one-time reminder to the assigned driver,
 * and automatically prunes notifications older than 7 days.
 */
export function startNotificationScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const checkUpcomingTrips = async () => {
    try {
      // Each job's start time is local to the job's own time zone, so compare real instants (UTC),
      // never the server clock's hours. Look at yesterday→tomorrow (UTC dates) to cover every zone.
      const nowMs = Date.now();
      const dayMs = 86_400_000;
      const upcomingJobs = await prisma.job.findMany({
        where: {
          serviceDate: {
            gte: new Date(`${new Date(nowMs - dayMs).toISOString().slice(0, 10)}T00:00:00.000Z`),
            lte: new Date(`${new Date(nowMs + dayMs).toISOString().slice(0, 10)}T00:00:00.000Z`),
          },
          status: { in: ['ASSIGNED', 'ACCEPTED'] },
          assignedDriverId: { not: null },
          startTime: { not: null },
        },
        select: {
          id: true,
          companyId: true,
          jobNumber: true,
          title: true,
          serviceDate: true,
          startTime: true,
          status: true,
          timeZone: true,
          location: true,
          assignedDriverId: true,
        },
        take: 500,
      });

      for (const job of upcomingJobs) {
        if (!job.startTime || !job.assignedDriverId || !job.companyId) continue;
        const startMs = jobStartUtcMs(job.serviceDate.toISOString().slice(0, 10), job.startTime, job.timeZone || 'America/Toronto');
        if (startMs === null || !isStartReminderDue(startMs, nowMs)) continue;
        const minutesLeft = Math.max(1, Math.round((startMs - nowMs) / 60_000));

        const alreadySent = await prisma.notification.findFirst({
          where: {
            companyId: job.companyId,
            eventType: 'JOB_STARTING_SOON',
            entityId: job.id,
          },
          select: { id: true },
        });
        if (alreadySent) continue;

        await notifyDriverById(job.companyId, job.assignedDriverId, {
          eventType: 'JOB_STARTING_SOON',
          entityType: 'Job',
          entityId: job.id,
          title: `Job starts in ${minutesLeft} min · ${job.jobNumber}`,
          ...(job.status === 'ASSIGNED'
            ? {
                body: `${job.title || job.jobNumber} starts at ${job.startTime}${job.location ? ` · ${job.location}` : ''}. You have not accepted this job yet — tap Accept.`,
                ...acceptJobActions(job.id),
              }
            : {
                body: `${job.title || job.jobNumber} starts at ${job.startTime}${job.location ? ` · ${job.location}` : ''}. Tap Start Driving when you leave.`,
                actions: [
                  {
                    id: 'start_driving',
                    label: 'Start Driving',
                    kind: 'api' as const,
                    method: 'POST' as const,
                    endpoint: `/api/v1/jobs/${job.id}/status`,
                    body: { status: 'en_route' },
                    tone: 'primary' as const,
                  },
                ],
              }),
          priority: 'high',
          category: 'dispatch',
        });
      }
    } catch {
      /* ignore transient scheduler errors */
    }
  };

  // Check every minute so the reminder lands close to JOB_START_REMINDER_LEAD_MIN before the start.
  void checkUpcomingTrips();
  setInterval(() => {
    void checkUpcomingTrips();
  }, 60_000);

  // Automatically remove notifications older than 7 days on startup and every hour
  void pruneExpiredNotifications();
  setInterval(() => {
    void pruneExpiredNotifications();
  }, 60 * 60_000);
}
