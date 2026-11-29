import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { TIMEZONE } from '@barberos/shared';

/** UTC instant for a local wall-clock time in the barbería's timezone. */
export function localToUtc(dateYmd: string, minutes: number, tz = TIMEZONE): Date {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return fromZonedTime(`${dateYmd}T${hh}:${mm}:00`, tz);
}

/** Local calendar date "yyyy-MM-dd" of an instant. */
export function utcToLocalYmd(date: Date, tz = TIMEZONE): string {
  const z = toZonedTime(date, tz);
  const y = z.getFullYear();
  const m = String(z.getMonth() + 1).padStart(2, '0');
  const d = String(z.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Minutes since local midnight of an instant. */
export function utcToLocalMinutes(date: Date, tz = TIMEZONE): number {
  const z = toZonedTime(date, tz);
  return z.getHours() * 60 + z.getMinutes();
}

/** Weekday (0 = Sunday) of a "yyyy-MM-dd" calendar date. */
export function weekdayOf(dateYmd: string): number {
  const [y, m, d] = dateYmd.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Adds whole days to a "yyyy-MM-dd" calendar date. */
export function addDaysYmd(dateYmd: string, days: number): string {
  const [y, m, d] = dateYmd.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
