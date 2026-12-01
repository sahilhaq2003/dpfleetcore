import type { Prisma, PrismaClient } from '@prisma/client';
import type { Request } from 'express';
import { ulid } from 'ulid';
import { prisma } from '../config/prisma.ts';
import { sha256Hex } from '../utils/jwt.ts';

type CreateOnly<Args, Result> = { create(args: Args): PromiseLike<Result> };
export type DbClient = {
  auditLog: CreateOnly<Prisma.AuditLogCreateArgs, unknown>;
  platformAuditLog: CreateOnly<Prisma.PlatformAuditLogCreateArgs, unknown>;
  notification: CreateOnly<Prisma.NotificationCreateArgs, Prisma.NotificationGetPayload<object>>;
};

export interface AuditInput {
  req?: Request;
  companyId?: string | null;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
}

export async function writeAudit(input: AuditInput, db: DbClient = prisma): Promise<void> {
  const correlationId = input.req ? String(input.req.id ?? ulid()) : ulid();
  const ipHash = input.req?.ip ? sha256Hex(input.req.ip) : null;
  await db.auditLog.create({
    data: {
      companyId: input.companyId ?? input.req?.tenant?.companyId ?? input.req?.principal?.companyId ?? null,
      actorId: input.actorId ?? input.req?.principal?.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      previousValue: (input.previousValue ?? undefined) as Prisma.InputJsonValue | undefined,
      newValue: (input.newValue ?? undefined) as Prisma.InputJsonValue | undefined,
      reason: input.reason ?? null,
      correlationId,
      ipHash,
    },
  });
}

export async function writePlatformAudit(input: AuditInput, db: DbClient = prisma): Promise<void> {
  const correlationId = input.req ? String(input.req.id ?? ulid()) : ulid();
  await db.platformAuditLog.create({
    data: {
      actorId: input.actorId ?? input.req?.principal?.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      companyId: input.companyId ?? null,
      previousValue: (input.previousValue ?? undefined) as Prisma.InputJsonValue | undefined,
      newValue: (input.newValue ?? undefined) as Prisma.InputJsonValue | undefined,
      reason: input.reason ?? null,
      correlationId,
    },
  });
}

export interface NotifyInput {
  companyId?: string | null;
  userId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
}

export async function createNotification(input: NotifyInput, db: DbClient = prisma) {
  return db.notification.create({
    data: {
      id: ulid(),
      companyId: input.companyId ?? null,
      userId: input.userId,
      eventType: input.eventType,
      entityType: input.entityType,
      entityId: input.entityId,
      payload: input.payload as Prisma.InputJsonValue,
    },
  });
}
