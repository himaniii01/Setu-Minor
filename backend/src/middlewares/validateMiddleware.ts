import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { sendStandardError } from '../utils/helpers';

export const validateBody = (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors.map((e) => `${e.path.join('.') || 'body'}: ${e.message}`).join('; ');
        return sendStandardError(res, 400, 'VALIDATION_ERROR', message);
      }
      next(err);
    }
  };
};

export const validateQuery = (schema: ZodSchema) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      req.query = schema.parse(req.query) as any;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors.map((e) => `${e.path.join('.') || 'query'}: ${e.message}`).join('; ');
        return sendStandardError(res, 400, 'VALIDATION_ERROR', message);
      }
      next(err);
    }
  };
};
