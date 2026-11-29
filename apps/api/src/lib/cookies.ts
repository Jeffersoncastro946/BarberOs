import type { CookieOptions, Response } from 'express';
import { isProd } from '../env';
import { ACCESS_TTL_SEC, REFRESH_TTL_SEC } from './tokens';

export const ACCESS_COOKIE = 'bos_at';
export const REFRESH_COOKIE = 'bos_rt';

const base: CookieOptions = { httpOnly: true, secure: isProd, sameSite: 'lax' };
const refreshOpts: CookieOptions = { ...base, path: '/api/auth' };

export function setAuthCookies(res: Response, access: string, refresh: string) {
  res.cookie(ACCESS_COOKIE, access, { ...base, path: '/', maxAge: ACCESS_TTL_SEC * 1000 });
  res.cookie(REFRESH_COOKIE, refresh, { ...refreshOpts, maxAge: REFRESH_TTL_SEC * 1000 });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE, refreshOpts);
}
