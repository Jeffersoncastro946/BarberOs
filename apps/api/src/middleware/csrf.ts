import type { NextFunction, Request, Response } from 'express';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defense in depth on top of sameSite=lax cookies: state-changing requests must be JSON,
 * which a cross-site HTML form cannot send without triggering a CORS preflight.
 */
export function requireJsonForMutations(req: Request, res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) return next();
  const hasBody = Number(req.headers['content-length'] ?? 0) > 0;
  if (hasBody && !req.is('application/json')) {
    return res
      .status(415)
      .json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Se requiere JSON' } });
  }
  next();
}
