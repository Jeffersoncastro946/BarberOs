import { Router } from 'express';
import { loginSchema, registerSchema } from '@barberos/shared';
import { ah } from '../../lib/asyncHandler';
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from '../../lib/cookies';
import { unauthorized } from '../../lib/errors';
import { getAuth, requireAuth } from '../../middleware/auth';
import { authLimiter } from '../../middleware/rateLimits';
import * as auth from './auth.service';

export const authRouter = Router();

authRouter.post(
  '/register',
  authLimiter,
  ah(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const membership = await auth.registerBarberia(input);
    const session = await auth.issueSession(membership, req.get('user-agent'));
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.status(201).json({ user: await auth.getSessionUser(membership.id) });
  }),
);

authRouter.post(
  '/login',
  authLimiter,
  ah(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const membership = await auth.login(input);
    const session = await auth.issueSession(membership, req.get('user-agent'));
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.json({ user: await auth.getSessionUser(membership.id) });
  }),
);

authRouter.post(
  '/refresh',
  authLimiter,
  ah(async (req, res) => {
    const presented = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!presented) throw unauthorized('Sesión no válida', 'INVALID_REFRESH');
    try {
      const session = await auth.rotateRefreshToken(presented, req.get('user-agent'));
      setAuthCookies(res, session.accessToken, session.refreshToken);
      res.status(204).end();
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  }),
);

authRouter.post(
  '/logout',
  ah(async (req, res) => {
    const presented = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (presented) await auth.revokeRefreshToken(presented);
    clearAuthCookies(res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    res.json({ user: await auth.getSessionUser(getAuth(req).membresiaId) });
  }),
);
