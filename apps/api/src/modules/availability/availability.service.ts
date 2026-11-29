import type { Slot } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound } from '../../lib/errors';
import {
  addDaysYmd,
  localToUtc,
  utcToLocalMinutes,
  utcToLocalYmd,
  weekdayOf,
} from '../../lib/time';
import { computeSlots, mergeBarberSlots } from './engine';

/** Clients can't book closer than this to "now". */
export const BOOKING_LEAD_MIN = 30;
/** How far ahead the calendar opens. */
export const BOOKING_HORIZON_DAYS = 45;

export const ACTIVE_CITA_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED'] as const;

interface OpeningDay {
  weekday: number;
  openMin: number;
  closeMin: number;
}

export interface AvailabilityArgs {
  barberiaId: string;
  servicioId: string;
  barberId: string | 'any';
  date: string;
  /** When rescheduling, ignore this appointment's own slot. */
  excludeCitaId?: string;
  /** Admin can book inside the lead window; clients cannot. */
  enforceLead?: boolean;
  now?: Date;
}

export async function getAvailability(args: AvailabilityArgs): Promise<Slot[]> {
  const now = args.now ?? new Date();
  const today = utcToLocalYmd(now);
  if (args.date < today) return [];
  if (args.date > addDaysYmd(today, BOOKING_HORIZON_DAYS)) return [];

  const [barberia, servicio] = await Promise.all([
    prisma.barberia.findUnique({
      where: { id: args.barberiaId },
      select: { openingHours: true },
    }),
    prisma.servicio.findFirst({
      where: { id: args.servicioId, barberiaId: args.barberiaId, active: true, deletedAt: null },
      select: { durationMin: true },
    }),
  ]);
  if (!barberia) throw notFound('Barbería no encontrada');
  if (!servicio) throw badRequest('Servicio no disponible');

  const weekday = weekdayOf(args.date);
  const opening = (barberia.openingHours as unknown as OpeningDay[]).find(
    (o) => o.weekday === weekday,
  );
  if (!opening) return [];

  const barbers = await prisma.membresia.findMany({
    where: {
      barberiaId: args.barberiaId,
      role: 'BARBER',
      active: true,
      deletedAt: null,
      ...(args.barberId === 'any' ? {} : { id: args.barberId }),
    },
    select: { id: true, horarios: { where: { weekday } } },
  });
  if (args.barberId !== 'any' && barbers.length === 0) throw badRequest('Barbero no disponible');

  const dayStart = localToUtc(args.date, 0);
  const dayEnd = localToUtc(addDaysYmd(args.date, 1), 0);
  const citas = await prisma.cita.findMany({
    where: {
      barberiaId: args.barberiaId,
      barberId: { in: barbers.map((b) => b.id) },
      status: { in: [...ACTIVE_CITA_STATUSES] },
      startsAt: { lt: dayEnd },
      endsAt: { gt: dayStart },
      ...(args.excludeCitaId ? { id: { not: args.excludeCitaId } } : {}),
    },
    select: { barberId: true, startsAt: true, endsAt: true },
  });

  const notBeforeMin =
    args.date === today
      ? utcToLocalMinutes(now) + (args.enforceLead === false ? 0 : BOOKING_LEAD_MIN)
      : undefined;

  const byBarber = new Map<string, number[]>();
  for (const b of barbers) {
    const h = b.horarios[0] ?? null;
    const busy = citas
      .filter((c) => c.barberId === b.id)
      .map((c) => ({
        // Clamp to the day so an appointment crossing midnight still blocks correctly.
        start: c.startsAt < dayStart ? 0 : utcToLocalMinutes(c.startsAt),
        end: c.endsAt >= dayEnd ? 1440 : utcToLocalMinutes(c.endsAt),
      }));
    byBarber.set(
      b.id,
      computeSlots({
        durationMin: servicio.durationMin,
        shop: opening,
        barber: h,
        busy,
        notBeforeMin,
      }),
    );
  }

  return mergeBarberSlots(byBarber).map(({ min, barberIds }) => ({
    startsAt: localToUtc(args.date, min).toISOString(),
    barberIds,
  }));
}
