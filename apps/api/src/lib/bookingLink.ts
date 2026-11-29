import jwt from 'jsonwebtoken';
import { env } from '../env';

interface LinkPayload {
  cid: string; // citaId
  v: number; // Cita.linkVersion at signing time
}

const LINK_TTL_SEC = 60 * 24 * 60 * 60;

/** Signed link token for a client to manage one appointment. Bumping linkVersion revokes it. */
export function signBookingLink(citaId: string, version: number): string {
  return jwt.sign({ cid: citaId, v: version } satisfies LinkPayload, env.BOOKING_LINK_SECRET, {
    algorithm: 'HS256',
    expiresIn: LINK_TTL_SEC,
    audience: 'booking-link',
  });
}

export function verifyBookingLink(token: string): LinkPayload | null {
  try {
    return jwt.verify(token, env.BOOKING_LINK_SECRET, {
      algorithms: ['HS256'],
      audience: 'booking-link',
    }) as LinkPayload;
  } catch {
    return null;
  }
}

export const bookingLinkUrl = (token: string) => `${env.APP_URL}/reserva/${token}`;
