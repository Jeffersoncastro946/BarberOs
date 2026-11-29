import cron from 'node-cron';
import { prisma } from '../../lib/prisma';
import { notifyClient } from '../bookings/bookings.service';

const HOUR = 60 * 60_000;
/** Remind appointments starting within the next 24 h. */
export const REMINDER_WINDOW = 24 * HOUR;
/** Bookings made this close to their time already got the confirmation; no reminder. */
export const MIN_BOOKING_LEAD = 3 * HOUR;

/**
 * Sends due reminders once per appointment. Each one is claimed with a conditional update
 * on `reminderSentAt IS NULL` before sending, so overlapping runs (or several API
 * instances) never email twice. Rescheduling clears `reminderSentAt`.
 */
export async function sendDueReminders(now = new Date()) {
  const due = await prisma.cita.findMany({
    where: {
      status: { in: ['PENDING', 'CONFIRMED'] },
      reminderSentAt: null,
      startsAt: { gt: now, lte: new Date(now.getTime() + REMINDER_WINDOW) },
      cliente: { email: { not: null } },
    },
    orderBy: { startsAt: 'asc' },
    take: 200,
    select: { id: true, startsAt: true, createdAt: true },
  });

  let sent = 0;
  let skipped = 0;
  for (const cita of due) {
    const claimed = await prisma.cita.updateMany({
      where: { id: cita.id, reminderSentAt: null },
      data: { reminderSentAt: now },
    });
    if (claimed.count === 0) continue;
    if (cita.startsAt.getTime() - cita.createdAt.getTime() < MIN_BOOKING_LEAD) {
      skipped += 1;
      continue;
    }
    try {
      await notifyClient(cita.id, 'reminder');
      sent += 1;
    } catch (err) {
      console.error(`[reminders] cita ${cita.id}:`, err);
    }
  }
  return { sent, skipped };
}

/** Every 10 minutes. A run still in progress is not overlapped by the next one. */
export function startReminderJob() {
  let running = false;
  return cron.schedule('*/10 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const r = await sendDueReminders();
      if (r.sent > 0) console.log(`[reminders] ${r.sent} recordatorio(s) enviados`);
    } catch (err) {
      console.error('[reminders] falló la ejecución:', err);
    } finally {
      running = false;
    }
  });
}
