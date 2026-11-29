import rateLimit from 'express-rate-limit';
import { env } from '../env';

const skip = () => env.NODE_ENV === 'test';
const message = {
  error: { code: 'RATE_LIMITED', message: 'Demasiados intentos. Espera unos minutos.' },
};

export const globalLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip,
  message,
});

export const publicBookingLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message,
});
