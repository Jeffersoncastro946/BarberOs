import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  adminCitaSchema,
  adminRescheduleSchema,
  agendaQuerySchema,
  cancelCitaSchema,
  citaStatusSchema,
  ymdSchema,
} from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { addDaysYmd, localToUtc, weekdayOf } from '../../lib/time';
import { getAuth, requireRole } from '../../middleware/auth';
import { getAvailability } from '../availability/availability.service';
import {
  cancelByStaff,
  createBooking,
  isOverlapError,
  rescheduleByStaff,
} from '../bookings/bookings.service';

/**
 * Agenda del personal. OWNER ve y opera a todos los barberos; BARBER solo su propia agenda
 * (el backend fuerza su barberId, no basta con ocultar botones).
 */
export const agendaRouter = Router();
agendaRouter.use(requireRole('OWNER', 'BARBER'));

const idParam = z.object({ id: z.string().min(1) });

/** For BARBER, any requested barberId must be their own membership. */
function scopeBarber(req: Request, requested?: string): string | undefined {
  const auth = getAuth(req);
  if (auth.role === 'OWNER') return requested;
  if (requested && requested !== auth.membresiaId) throw forbidden();
  return auth.membresiaId;
}

async function citaInScope(req: Request, id: string) {
  const auth = getAuth(req);
  const cita = await prisma.cita.findFirst({
    where: {
      id,
      barberiaId: auth.barberiaId,
      ...(auth.role === 'BARBER' ? { barberId: auth.membresiaId } : {}),
    },
  });
  if (!cita) throw notFound('Cita no encontrada');
  return cita;
}

agendaRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const q = agendaQuerySchema.parse(req.query);
    const barberId = scopeBarber(req, q.barberId);
    const weekday = weekdayOf(q.date);

    const [barbers, citas, barberia] = await Promise.all([
      prisma.membresia.findMany({
        where: {
          barberiaId,
          role: 'BARBER',
          deletedAt: null,
          ...(barberId ? { id: barberId } : { active: true }),
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          displayName: true,
          usuario: { select: { name: true } },
          horarios: { where: { weekday } },
        },
      }),
      prisma.cita.findMany({
        where: {
          barberiaId,
          ...(barberId ? { barberId } : {}),
          startsAt: { gte: localToUtc(q.date, 0), lt: localToUtc(addDaysYmd(q.date, 1), 0) },
        },
        orderBy: { startsAt: 'asc' },
        include: {
          cliente: { select: { id: true, name: true, phone: true } },
          venta: { select: { id: true, number: true } },
        },
      }),
      prisma.barberia.findUniqueOrThrow({
        where: { id: barberiaId },
        select: { openingHours: true },
      }),
    ]);

    res.json({
      opening:
        (barberia.openingHours as { weekday: number; openMin: number; closeMin: number }[]).find(
          (o) => o.weekday === weekday,
        ) ?? null,
      barbers: barbers.map((b) => ({
        id: b.id,
        name: b.displayName ?? b.usuario.name,
        horario: b.horarios[0] ?? null,
      })),
      citas,
    });
  }),
);

agendaRouter.get(
  '/availability',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const q = z
      .object({
        servicioId: z.string().min(1),
        barberId: z.string().min(1),
        date: ymdSchema,
        excludeCitaId: z.string().min(1).optional(),
      })
      .parse(req.query);
    const barberId = scopeBarber(req, q.barberId)!;
    const slots = await getAvailability({
      barberiaId,
      servicioId: q.servicioId,
      barberId,
      date: q.date,
      excludeCitaId: q.excludeCitaId,
      enforceLead: false,
    });
    res.json({ slots });
  }),
);

agendaRouter.get(
  '/:id',
  ah(async (req, res) => {
    const { id } = idParam.parse(req.params);
    await citaInScope(req, id);
    const cita = await prisma.cita.findUniqueOrThrow({
      where: { id },
      include: {
        cliente: { select: { id: true, name: true, phone: true } },
        venta: { select: { id: true, number: true } },
      },
    });
    res.json({ cita });
  }),
);

agendaRouter.post(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const input = adminCitaSchema.parse(req.body);
    const barberId = scopeBarber(req, input.barberId)!;
    const { cita } = await createBooking({
      barberiaId,
      servicioId: input.servicioId,
      barberId,
      startsAt: new Date(input.startsAt),
      cliente: input.clienteId
        ? { id: input.clienteId }
        : { name: input.cliente!.name, phone: input.cliente!.phone, email: null },
      notes: input.notes,
      source: 'ADMIN',
      enforceLead: false,
    });
    res.status(201).json({ cita });
  }),
);

agendaRouter.post(
  '/:id/reschedule',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const input = adminRescheduleSchema.parse(req.body);
    await citaInScope(req, id);
    const barberId = scopeBarber(req, input.barberId)!;
    await rescheduleByStaff(barberiaId, id, new Date(input.startsAt), barberId);
    res.status(204).end();
  }),
);

agendaRouter.post(
  '/:id/cancel',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const { reason } = cancelCitaSchema.parse(req.body);
    await citaInScope(req, id);
    await cancelByStaff(barberiaId, id, reason);
    res.status(204).end();
  }),
);

agendaRouter.post(
  '/:id/status',
  ah(async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { status } = citaStatusSchema.parse(req.body);
    const cita = await citaInScope(req, id);

    if (status === 'NO_SHOW') {
      if (cita.startsAt > new Date()) {
        throw conflict('Solo puedes marcar inasistencia cuando ya pasó la hora', 'TOO_EARLY');
      }
      const r = await prisma.cita.updateMany({
        where: { id, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'NO_SHOW' },
      });
      if (r.count === 0) throw conflict('Esta cita ya no admite ese cambio', 'NOT_MANAGEABLE');
    } else {
      // CONFIRMED: confirm a pending one, or undo a mistaken no-show. A no-show frees the
      // slot, so re-confirming can collide with a newer booking: the DB constraint decides.
      try {
        const r = await prisma.cita.updateMany({
          where: { id, status: { in: ['PENDING', 'NO_SHOW'] } },
          data: { status: 'CONFIRMED' },
        });
        if (r.count === 0) throw conflict('Esta cita ya no admite ese cambio', 'NOT_MANAGEABLE');
      } catch (err) {
        if (isOverlapError(err)) {
          throw conflict('Ese espacio ya fue ocupado por otra cita', 'SLOT_TAKEN');
        }
        throw err;
      }
    }
    res.status(204).end();
  }),
);
