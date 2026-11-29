import { Router } from 'express';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    services: {
      database: dbOk ? 'up' : 'down',
      smsProvider: env.SMS_PROVIDER ? 'configured' : 'not_configured',
      smtp: env.SMTP_HOST ? 'configured' : 'not_configured',
      localAi: env.LOCAL_AI_ENABLED === 'true' ? 'enabled' : 'disabled',
    },
  });
});
