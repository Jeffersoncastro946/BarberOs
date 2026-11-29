import { env } from './env';
import { createApp } from './app';
import { prisma } from './lib/prisma';
import { startReminderJob } from './modules/reminders/reminders';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`BarberOS API escuchando en http://localhost:${env.PORT}`);
});

const reminders = env.REMINDERS_ENABLED && env.NODE_ENV !== 'test' ? startReminderJob() : null;

async function shutdown() {
  reminders?.stop();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
