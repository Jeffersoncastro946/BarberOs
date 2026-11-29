import { TIMEZONE } from '@barberos/shared';

/** Today's calendar date in Tegucigalpa, "yyyy-MM-dd". */
export function todayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function ymdOf(iso: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date(iso));
}

const noonUtc = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, 12));
};

/** Parts for a day chip: { weekday: "lun", day: "4", month: "nov" }. */
export function dayParts(ymd: string) {
  const date = noonUtc(ymd);
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-HN', { timeZone: 'UTC', ...o }).format(date).replace('.', '');
  return {
    weekday: f({ weekday: 'short' }),
    day: f({ day: 'numeric' }),
    month: f({ month: 'short' }),
  };
}

/** "martes 4 de noviembre" */
export function longDay(ymd: string) {
  return new Intl.DateTimeFormat('es-HN', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(noonUtc(ymd));
}

/** Minutes since local midnight (Tegucigalpa) of an instant. */
export function minutesOf(iso: string | Date) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(iso))
    .split(':')
    .map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** First day of the month of a "yyyy-MM-dd". */
export const monthStart = (ymd: string) => `${ymd.slice(0, 8)}01`;

/** Last day of the month of a "yyyy-MM-dd". */
export function monthEnd(ymd: string) {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Shifts a "yyyy-MM-dd" by whole months, landing on the 1st. */
export function addMonthsYmd(ymd: string, months: number) {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
}

/** "noviembre de 2026" */
export function monthLabel(ymd: string) {
  return new Intl.DateTimeFormat('es-HN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(noonUtc(ymd));
}

export function weekdayOfYmd(ymd: string) {
  return noonUtc(ymd).getUTCDay();
}

export const WEEKDAYS_MON_FIRST = [
  [1, 'Lunes'],
  [2, 'Martes'],
  [3, 'Miércoles'],
  [4, 'Jueves'],
  [5, 'Viernes'],
  [6, 'Sábado'],
  [0, 'Domingo'],
] as const;

export const toHHmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const fromHHmm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
