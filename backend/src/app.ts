import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import rateLimit from 'express-rate-limit';
import { ulid } from 'ulid';
import { corsOrigins, env } from './config/env.ts';
import { errorHandler } from './middleware/errorHandler.ts';
import { healthRouter } from './modules/health.routes.ts';
import { publicRouter } from './modules/public.routes.ts';
import { platformRouter } from './modules/platform.routes.ts';
import { companyRouter } from './modules/company.routes.ts';
import { authRouter } from './modules/auth.routes.ts';
import { dashboardRouter } from './modules/dashboard.routes.ts';
import { masterDataRouter } from './modules/masterData.routes.ts';
import { adminRouter } from './modules/admin.routes.ts';
import { officeRouter } from './modules/office.routes.ts';
import { garageReportsRouter } from './modules/garageReports.routes.ts';
import { sampleDataRouter } from './modules/sampleData.routes.ts';
import { operationsRouter } from './modules/operations.routes.ts';
import { subcontractorsRouter } from './modules/subcontractors.routes.ts';

function isAllowedOrigin(origin: string): boolean {
  if (corsOrigins.includes(origin)) return true;
  if (env.NODE_ENV === 'development' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return true;
  }
  return false;
}

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use((req, res, next) => {
    const origin = req.header('origin');
    if (origin && isAllowedOrigin(origin)) {
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Vary', 'Origin');
      res.header('Access-Control-Allow-Credentials', 'true');
      res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key, If-Match');
      res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(
    pinoHttp({
      genReqId: (req) => (req.headers['x-correlation-id'] as string | undefined) ?? ulid(),
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const authLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  app.use('/api/v1/auth', authLimiter);
  app.use('/api/v1/public', authLimiter);
  app.use('/api/v1', healthRouter);
  app.use('/api/v1', publicRouter);
  app.use('/api/v1', platformRouter);
  app.use('/api/v1', companyRouter);
  app.use('/api/v1', authRouter);
  app.use('/api/v1', dashboardRouter);
  app.use('/api/v1', masterDataRouter);
  app.use('/api/v1', adminRouter);
  app.use('/api/v1', operationsRouter);
  app.use('/api/v1', officeRouter);
  app.use('/api/v1', garageReportsRouter);
  app.use('/api/v1', sampleDataRouter);
  app.use('/api/v1', subcontractorsRouter);

  app.use(errorHandler);
  return app;
}
