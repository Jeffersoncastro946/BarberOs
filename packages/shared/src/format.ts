export const TIMEZONE = 'America/Tegucigalpa';
export const LOCALE = 'es-HN';

const moneyFmt = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats a decimal amount as lempiras: "L 1,250.00". Accepts strings from Prisma Decimal JSON. */
export function formatHNL(value: number | string): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return `L ${moneyFmt.format(Number.isFinite(n) ? n : 0)}`;
}

/** dd/MM/yyyy in Tegucigalpa time. */
export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(date));
}

/** 12-hour time in Tegucigalpa: "3:15 p. m.". */
export function formatTime(date: Date | string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(date));
}

/** Minutes since midnight to "9:30 a. m.". */
export function formatMinutes(min: number): string {
  const d = new Date(Date.UTC(2000, 0, 1, Math.floor(min / 60), min % 60));
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}
