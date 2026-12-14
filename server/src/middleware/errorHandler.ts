import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; '),
      issues: err.issues,
    });
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({ error: 'Duplicate key already exists' });
    return;
  }

  console.error('[API Error]', err);
  const msg = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ error: msg });
}
