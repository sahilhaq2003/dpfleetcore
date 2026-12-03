import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly messageKey: string;
  readonly details?: unknown;

  constructor(status: number, code: string, messageKey: string, details?: unknown) {
    super(messageKey);
    this.status = status;
    this.code = code;
    this.messageKey = messageKey;
    this.details = details;
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const correlationId = String(req.id ?? '');

  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        messageKey: err.messageKey,
        details: err.details ?? null,
        correlationId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        messageKey: 'error.validation',
        details: err.flatten(),
        correlationId,
      },
    });
    return;
  }

  // Unique constraint (e.g. two trucks with the same plate): a conflict, not a server crash.
  if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'P2002') {
    const target = (err as { meta?: { target?: unknown } }).meta?.target;
    res.status(409).json({
      error: {
        code: 'DUPLICATE',
        messageKey: 'error.duplicate',
        details: { fields: Array.isArray(target) ? target : typeof target === 'string' ? [target] : [] },
        correlationId,
      },
    });
    return;
  }

  req.log?.error({ err }, 'unhandled request error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      messageKey: 'error.internal',
      details: null,
      correlationId,
    },
  });
}
