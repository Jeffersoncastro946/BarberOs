import nodemailer from 'nodemailer';
import { formatDate, formatHNL, formatTime } from '@barberos/shared';
import { env } from '../env';

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Fire-and-forget: a failing SMTP server must never fail a booking.
 * Errors are logged; tests skip sending entirely.
 */
export function sendMail(mail: Mail): void {
  if (env.NODE_ENV === 'test') return;
  transport
    .sendMail({ from: env.MAIL_FROM, ...mail })
    .catch((err: unknown) => console.error(`[mail] no se pudo enviar a ${mail.to}:`, err));
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export interface BookingMailData {
  to: string;
  clientName: string;
  barberiaName: string;
  barberiaAddress: string | null;
  serviceName: string;
  barberName: string;
  startsAt: Date;
  price: string;
  manageUrl: string;
  cancellationHours: number;
  kind: 'confirmed' | 'rescheduled' | 'cancelled' | 'reminder';
}

const SUBJECT: Record<BookingMailData['kind'], string> = {
  confirmed: 'Tu cita está confirmada',
  rescheduled: 'Tu cita cambió de hora',
  cancelled: 'Tu cita fue cancelada',
  reminder: 'Recordatorio de tu cita',
};

export function sendBookingMail(d: BookingMailData) {
  const when = `${formatDate(d.startsAt)}, ${formatTime(d.startsAt)}`;
  const subject = `${SUBJECT[d.kind]}: ${d.barberiaName}`;
  const canManage = d.kind !== 'cancelled';
  const policy =
    d.cancellationHours > 0
      ? `Puedes cancelar o cambiar la hora hasta ${d.cancellationHours} h antes.`
      : 'Puedes cancelar o cambiar la hora cuando quieras.';

  const text = [
    `Hola ${d.clientName},`,
    '',
    `${SUBJECT[d.kind]}.`,
    '',
    `${d.serviceName} con ${d.barberName}`,
    when,
    formatHNL(d.price),
    d.barberiaAddress ?? '',
    '',
    canManage ? `${policy}\n${d.manageUrl}` : '',
    '',
    d.barberiaName,
  ].join('\n');

  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#5d636c;width:96px">${label}</td><td style="padding:6px 0;color:#15171a">${esc(value)}</td></tr>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f5;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
<div style="max-width:480px;margin:0 auto;padding:32px 20px">
<p style="margin:0 0 4px;color:#5d636c;font-size:14px">${esc(d.barberiaName)}</p>
<h1 style="margin:0 0 20px;font-size:22px;color:#15171a">${SUBJECT[d.kind]}</h1>
<p style="margin:0 0 16px;color:#15171a">Hola ${esc(d.clientName)},</p>
<table style="width:100%;border-collapse:collapse;font-size:15px;border-top:1px solid #dfe2e6;border-bottom:1px solid #dfe2e6;margin-bottom:20px">
${row('Servicio', d.serviceName)}${row('Barbero', d.barberName)}${row('Cuándo', when)}${row('Precio', formatHNL(d.price))}${d.barberiaAddress ? row('Dónde', d.barberiaAddress) : ''}
</table>
${
  canManage
    ? `<p style="margin:0 0 16px;color:#5d636c;font-size:14px">${esc(policy)}</p>
<a href="${d.manageUrl}" style="display:inline-block;background:#c2410c;color:#fff7f2;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:600;font-size:15px">Ver o cambiar mi cita</a>`
    : ''
}
</div></body></html>`;

  sendMail({ to: d.to, subject, text, html });
}
