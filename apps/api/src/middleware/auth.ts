import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { forbidden, unauthorized } from '../lib/errors';
import { ACCESS_COOKIE } from '../lib/cookies';
import { verifyAccessToken } from '../lib/tokens';

/**
 * Verifies the access cookie and re-checks the membership against the DB on every request,
 * so a deactivated barber loses access immediately (not when the token expires).
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[ACCESS_COOKIE] as string | undefined;
  if (!token) return next(unauthorized());

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return next(unauthorized('Sesión expirada', 'TOKEN_EXPIRED'));
    }
    return next(unauthorized());
  }

  const membership = await prisma.membresia.findFirst({
    where: {
      id: payload.mid,
      usuarioId: payload.sub,
      barberiaId: payload.bid,
      active: true,
      deletedAt: null,
    },
    select: { id: true, role: true, barberiaId: true, usuarioId: true },
  });
  if (!membership) return next(unauthorized('Tu acceso a esta barbería ya no está activo'));

  req.auth = {
    userId: membership.usuarioId,
    barberiaId: membership.barberiaId,
    membresiaId: membership.id,
    role: membership.role,
  };
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!roles.includes(req.auth.role)) return next(forbidden());
    next();
  };
}

/** Narrowing helper for route handlers that run after requireAuth. */
export function getAuth(req: Request) {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
