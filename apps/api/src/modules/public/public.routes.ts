import { Router } from 'express';
import { z } from 'zod';
import {
  availabilityQuerySchema,
  publicBookingSchema,
  rescheduleSchema,
  slugSchema,
  ymdSchema,
} from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { notFound } from '../../lib/errors';
import { verifyBookingLink } from '../../lib/bookingLink';
import { publicBookingLimiter } from '../../middleware/rateLimits';
import { getAvailability } from '../availability/availability.service';
import {
  cancelByClient,
  createBooking,
  loadCitaForLink,
  rescheduleByClient,
  withinPolicy,
} from '../bookings/bookings.service';

/** Unauthenticated routes. The tenant is resolved from the slug or a signed link, never from ids. */
export const publicRouter = Router();

async function barberiaBySlug(rawSlug: string) {
  const slug = slugSchema.safeParse(rawSlug);
  if (!slug.success) throw notFound('Barbería no encontrada');
  const b = await prisma.barberia.findUnique({ where: { slug: slug.data } });
  if (!b || b.estadoSuscripcion === 'CANCELLED') throw notFound('Barbería no encontrada');
  return b;
}

const publicBarber = {
  id: true,
  displayName: true,
  bio: true,
  photoUrl: true,
  usuario: { select: { name: true } },
} as const;

publicRouter.get(
  '/b/:slug',
  ah(async (req, res) => {
    const b = await barberiaBySlug(req.params.slug!);
    const [servicios, barbers] = await Promise.all([
      prisma.servicio.findMany({
        where: { barberiaId: b.id, active: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, description: true, durationMin: true, price: true },
      }),
      prisma.membresia.findMany({
        where: { barberiaId: b.id, role: 'BARBER', active: true, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: publicBarber,
      }),
    ]);
    res.json({
      barberia: {
        name: b.name,
        slug: b.slug,
        phone: b.phone,
        address: b.address,
        description: b.description,
        openingHours: b.openingHours,
        cancellationHours: b.cancellationHours,
      },
      servicios,
      barbers: barbers.map((m) => ({
        id: m.id,
        name: m.displayName ?? m.usuario.name,
        bio: m.bio,
        photoUrl: m.photoUrl,
      })),
    });
  }),
);

publicRouter.get(
  '/b/:slug/availability',
  ah(async (req, res) => {
    const b = await barberiaBySlug(req.params.slug!);
    const q = availabilityQuerySchema.parse(req.query);
    res.json({ slots: await getAvailability({ barberiaId: b.id, ...q }) });
  }),
);

publicRouter.post(
  '/b/:slug/bookings',
  publicBookingLimiter,
  ah(async (req, res) => {
    const b = await barberiaBySlug(req.params.slug!);
    const input = publicBookingSchema.parse(req.body);
    const { cita, token } = await createBooking({
      barberiaId: b.id,
      servicioId: input.servicioId,
      barberId: input.barberId,
      startsAt: new Date(input.startsAt),
      cliente: { name: input.name, phone: input.phone, email: input.email || null },
      notes: input.notes,
      source: 'PUBLIC',
    });
    res
      .status(201)
      .json({ booking: { id: cita.id, startsAt: cita.startsAt, barberId: cita.barberId }, token });
  }),
);

// ---- Manage an appointment through the signed email link ----

function linkFrom(token: string) {
  const payload = verifyBookingLink(token);
  if (!payload) throw notFound('Este enlace ya no es válido');
  return payload;
}

publicRouter.get(
  '/bookings/:token',
  ah(async (req, res) => {
    const link = linkFrom(req.params.token!);
    const c = await loadCitaForLink(link.cid, link.v);
    const manageable = c.status === 'PENDING' || c.status === 'CONFIRMED';
    res.json({
      booking: {
        status: c.status,
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        serviceName: c.serviceNameApplied,
        price: c.priceApplied,
        durationMin: c.durationApplied,
        barberName: c.barber.displayName ?? c.barber.usuario.name,
        clientName: c.cliente.name,
        canModify: manageable && withinPolicy(c.startsAt, c.barberia.cancellationHours),
      },
      barberia: {
        name: c.barberia.name,
        slug: c.barberia.slug,
        address: c.barberia.address,
        phone: c.barberia.phone,
        cancellationHours: c.barberia.cancellationHours,
      },
    });
  }),
);

publicRouter.get(
  '/bookings/:token/availability',
  ah(async (req, res) => {
    const link = linkFrom(req.params.token!);
    const { date } = z.object({ date: ymdSchema }).parse(req.query);
    const c = await loadCitaForLink(link.cid, link.v);
    const slots = await getAvailability({
      barberiaId: c.barberiaId,
      servicioId: c.servicioId,
      barberId: c.barberId,
      date,
      excludeCitaId: c.id,
    });
    res.json({ slots });
  }),
);

publicRouter.post(
  '/bookings/:token/cancel',
  publicBookingLimiter,
  ah(async (req, res) => {
    const link = linkFrom(req.params.token!);
    await cancelByClient(link.cid, link.v);
    res.status(204).end();
  }),
);

publicRouter.post(
  '/bookings/:token/reschedule',
  publicBookingLimiter,
  ah(async (req, res) => {
    const link = linkFrom(req.params.token!);
    const { startsAt } = rescheduleSchema.parse(req.body);
    const { token } = await rescheduleByClient(link.cid, link.v, new Date(startsAt));
    res.json({ token });
  }),
);
