import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { sendStandardError } from '../utils/helpers';

export const errorHandler = (err: any, req: Request, res: Response, _next: NextFunction) => {
  const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-err';

  if (err instanceof ZodError) {
    const message = err.errors.map((e) => `${e.path.join('.') || 'input'}: ${e.message}`).join('; ');
    return sendStandardError(res, 400, 'VALIDATION_ERROR', message, traceId);
  }

  // Prisma known errors
  if (err?.code === 'P2002') {
    return sendStandardError(res, 409, 'DUPLICATE_RESOURCE', 'A record with this unique value already exists.', traceId);
  }
  if (err?.code === 'P2025') {
    return sendStandardError(res, 404, 'NOT_FOUND', 'Requested resource was not found.', traceId);
  }

  if (err?.message === 'Not allowed by CORS') {
    return sendStandardError(res, 403, 'CORS_ORIGIN_DENIED', 'Origin is not permitted by CORS policy.', traceId);
  }

  const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
  const isProd = process.env.NODE_ENV === 'production';

  if (statusCode >= 500) {
    console.error(`[${traceId}] Internal Error:`, err?.message || err);
  }

  return sendStandardError(
    res,
    statusCode,
    err?.code || (statusCode >= 500 ? 'SERVER_ERROR' : 'REQUEST_ERROR'),
    isProd && statusCode >= 500 ? 'An unexpected server error occurred.' : (err?.message || 'Request failed'),
    traceId
  );
};
