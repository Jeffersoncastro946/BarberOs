import type { CitaSource, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { bookingLinkUrl, signBookingLink } from '../../lib/bookingLink';
import { sendBookingMail, type BookingMailData } from '../../lib/mailer';
import { addDaysYmd, localToUtc, utcToLocalYmd } from '../../lib/time';
import { ACTIVE_CITA_STATUSES, getAvailability } from '../availability/availability.service';

/** Postgres exclusion violation on Cita_no_overlap: someone else got the slot first. */
export function isOverlapError(err: unknown): boolean {
  const text = `${(err as Error)?.message ?? ''} ${JSON.stringify((err as { meta?: unknown })?.meta ?? {})}`;
  return text.includes('Cita_no_overlap') || text.includes('23P01');
}

const SLOT_TAKEN = () =>
  conflict('Esa hora acaba de ser reservada. Elige otra, por favor.', 'SLOT_TAKEN');

const digits = (phone: string) => phone.replace(/\D/g, '');

interface PickArgs {
  barberiaId: string;
  servicioId: string;
  barberId: string | 'any';
  startsAt: Date;
  excludeCitaId?: string;
  enforceLead: boolean;
}

/**
 * Checks the requested start is a real free slot and resolves "any" to a concrete barber
 * (the one with fewest appointments that day, to spread the work).
 */
async function resolveSlot(a: PickArgs): Promise<string> {
  const date = utcToLocalYmd(a.startsAt);
  const slots = await getAvailability({
    barberiaId: a.barberiaId,
    servicioId: a.servicioId,
    barberId: a.barberId,
    date,
    excludeCitaId: a.excludeCitaId,
    enforceLead: a.enforceLead,
  });
  const slot = slots.find((s) => s.startsAt === a.startsAt.toISOString());
  if (!slot) throw SLOT_TAKEN();
  if (a.barberId !== 'any') return a.barberId;

  const counts = await prisma.cita.groupBy({
    by: ['barberId'],
    where: {
      barberiaId: a.barberiaId,
      barberId: { in: slot.barberIds },
      status: { in: [...ACTIVE_CITA_STATUSES] },
      startsAt: { gte: localToUtc(date, 0), lt: localToUtc(addDaysYmd(date, 1), 0) },
    },
    _count: true,
  });
  const load = new Map(counts.map((c) => [c.barberId, c._count]));
  return [...slot.barberIds].sort((x, y) => (load.get(x) ?? 0) - (load.get(y) ?? 0))[0]!;
}

export interface CreateBookingArgs {
  barberiaId: string;
  servicioId: string;
  barberId: string | 'any';
  startsAt: Date;
  /** Either an existing client of this barbería, or contact data to match/create one. */
  cliente: { id: string } | { name: string; phone: string; email: string | null };
  notes?: string;
  source: CitaSource;
  /** Admin bookings may land inside the lead window. */
  enforceLead?: boolean;
}

export async function createBooking(a: CreateBookingArgs) {
  const servicio = await prisma.servicio.findFirst({
    where: { id: a.servicioId, barberiaId: a.barberiaId, active: true, deletedAt: null },
  });
  if (!servicio) throw badRequest('Servicio no disponible');

  const barberId = await resolveSlot({
    barberiaId: a.barberiaId,
    servicioId: a.servicioId,
    barberId: a.barberId,
    startsAt: a.startsAt,
    enforceLead: a.enforceLead ?? true,
  });

  try {
    const cita = await prisma.$transaction(async (tx) => {
      let clienteId: string;
      if ('id' in a.cliente) {
        const found = await tx.cliente.findFirst({
          where: { id: a.cliente.id, barberiaId: a.barberiaId, deletedAt: null },
          select: { id: true },
        });
        if (!found) throw badRequest('Cliente no encontrado');
        clienteId = found.id;
      } else {
        clienteId = await upsertCliente(tx, a.barberiaId, a.cliente);
      }
      return tx.cita.create({
        data: {
          barberiaId: a.barberiaId,
          clienteId,
          barberId,
          servicioId: servicio.id,
          startsAt: a.startsAt,
          endsAt: new Date(a.startsAt.getTime() + servicio.durationMin * 60_000),
          status: 'CONFIRMED',
          source: a.source,
          serviceNameApplied: servicio.name,
          priceApplied: servicio.price,
          durationApplied: servicio.durationMin,
          notes: a.notes || null,
        },
      });
    });
    const { token } = await notifyClient(cita.id, 'confirmed');
    return { cita, token };
  } catch (err) {
    if (isOverlapError(err)) throw SLOT_TAKEN();
    throw err;
  }
}

/** Matches an existing client by phone (digits only), then by email; otherwise creates one. */
async function upsertCliente(
  tx: Prisma.TransactionClient,
  barberiaId: string,
  c: { name: string; phone: string; email: string | null },
): Promise<string> {
  const phoneDigits = digits(c.phone);
  const candidates = await tx.cliente.findMany({
    where: {
      barberiaId,
      deletedAt: null,
      OR: [{ phone: { not: null } }, ...(c.email ? [{ email: c.email }] : [])],
    },
    select: { id: true, phone: true, email: true },
  });
  const match =
    candidates.find((x) => x.phone && digits(x.phone) === phoneDigits) ??
    (c.email ? candidates.find((x) => x.email === c.email) : undefined);

  if (match) {
    await tx.cliente.update({
      where: { id: match.id },
      data: { name: c.name, ...(c.email && !match.email ? { email: c.email } : {}) },
    });
    return match.id;
  }
  const created = await tx.cliente.create({
    data: { barberiaId, name: c.name, phone: c.phone, email: c.email },
  });
  return created.id;
}

const MANAGEABLE = ['PENDING', 'CONFIRMED'] as const;

/** Whether the cancellation policy still allows the client to change this appointment. */
export function withinPolicy(startsAt: Date, cancellationHours: number, now = new Date()) {
  return startsAt.getTime() - now.getTime() >= cancellationHours * 3_600_000;
}

export async function loadCitaForLink(citaId: string, version: number) {
  const cita = await prisma.cita.findUnique({
    where: { id: citaId },
    include: {
      barberia: {
        select: {
          id: true,
          name: true,
          slug: true,
          address: true,
          phone: true,
          cancellationHours: true,
        },
      },
      barber: { select: { id: true, displayName: true, usuario: { select: { name: true } } } },
      cliente: { select: { name: true } },
    },
  });
  if (!cita || cita.linkVersion !== version) throw notFound('Este enlace ya no es válido');
  return cita;
}

export async function cancelByClient(citaId: string, version: number) {
  const cita = await loadCitaForLink(citaId, version);
  if (!(MANAGEABLE as readonly string[]).includes(cita.status)) {
    throw conflict('Esta cita ya no se puede cancelar', 'NOT_MANAGEABLE');
  }
  if (!withinPolicy(cita.startsAt, cita.barberia.cancellationHours)) {
    throw conflict(
      `Solo se puede cancelar hasta ${cita.barberia.cancellationHours} h antes. Llama a la barbería.`,
      'POLICY',
    );
  }
  // Conditional update: a concurrent cancel/charge can't be overwritten.
  const res = await prisma.cita.updateMany({
    where: { id: cita.id, status: { in: [...MANAGEABLE] }, linkVersion: version },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      cancelReason: 'Cancelada por el cliente',
    },
  });
  if (res.count === 0) throw conflict('Esta cita ya no se puede cancelar', 'NOT_MANAGEABLE');
  await notifyClient(cita.id, 'cancelled');
}

export async function rescheduleByClient(citaId: string, version: number, startsAt: Date) {
  const cita = await loadCitaForLink(citaId, version);
  if (!(MANAGEABLE as readonly string[]).includes(cita.status)) {
    throw conflict('Esta cita ya no se puede cambiar', 'NOT_MANAGEABLE');
  }
  if (!withinPolicy(cita.startsAt, cita.barberia.cancellationHours)) {
    throw conflict(
      `Solo se puede cambiar hasta ${cita.barberia.cancellationHours} h antes. Llama a la barbería.`,
      'POLICY',
    );
  }
  await resolveSlot({
    barberiaId: cita.barberiaId,
    servicioId: cita.servicioId,
    barberId: cita.barberId,
    startsAt,
    excludeCitaId: cita.id,
    enforceLead: true,
  });

  try {
    const res = await prisma.cita.updateMany({
      where: { id: cita.id, status: { in: [...MANAGEABLE] }, linkVersion: version },
      data: {
        startsAt,
        // Keeps the duration that was applied at booking time.
        endsAt: new Date(startsAt.getTime() + cita.durationApplied * 60_000),
        linkVersion: { increment: 1 },
        reminderSentAt: null,
      },
    });
    if (res.count === 0) throw conflict('Esta cita ya no se puede cambiar', 'NOT_MANAGEABLE');
  } catch (err) {
    if (isOverlapError(err)) throw SLOT_TAKEN();
    throw err;
  }
  return notifyClient(cita.id, 'rescheduled');
}

/**
 * Emails the client (if they left an email) with a fresh signed link.
 * Returns the manage token so the public page can redirect to it after a reschedule.
 */
export async function notifyClient(citaId: string, kind: BookingMailData['kind']) {
  const cita = await prisma.cita.findUniqueOrThrow({
    where: { id: citaId },
    include: {
      barberia: { select: { name: true, address: true, cancellationHours: true } },
      barber: { select: { displayName: true, usuario: { select: { name: true } } } },
      cliente: { select: { name: true, email: true } },
    },
  });
  const token = signBookingLink(cita.id, cita.linkVersion);
  if (cita.cliente.email) {
    sendBookingMail({
      kind,
      to: cita.cliente.email,
      clientName: cita.cliente.name.split(' ')[0] ?? cita.cliente.name,
      barberiaName: cita.barberia.name,
      barberiaAddress: cita.barberia.address,
      serviceName: cita.serviceNameApplied,
      barberName: cita.barber.displayName ?? cita.barber.usuario.name,
      startsAt: cita.startsAt,
      price: cita.priceApplied.toFixed(2),
      manageUrl: bookingLinkUrl(token),
      cancellationHours: cita.barberia.cancellationHours,
    });
  }
  return { token };
}

// ---------------- Staff actions (agenda) ----------------
// No cancellation-policy limit here: the policy protects the shop from clients, not from itself.

export async function rescheduleByStaff(
  barberiaId: string,
  citaId: string,
  startsAt: Date,
  barberId: string,
) {
  const cita = await prisma.cita.findFirst({
    where: { id: citaId, barberiaId, status: { in: [...MANAGEABLE] } },
  });
  if (!cita) throw conflict('Esta cita ya no se puede mover', 'NOT_MANAGEABLE');

  await resolveSlot({
    barberiaId,
    servicioId: cita.servicioId,
    barberId,
    startsAt,
    excludeCitaId: cita.id,
    enforceLead: false,
  });
  try {
    const r = await prisma.cita.updateMany({
      where: { id: cita.id, status: { in: [...MANAGEABLE] } },
      data: {
        startsAt,
        endsAt: new Date(startsAt.getTime() + cita.durationApplied * 60_000),
        barberId,
        linkVersion: { increment: 1 },
        reminderSentAt: null,
      },
    });
    if (r.count === 0) throw conflict('Esta cita ya no se puede mover', 'NOT_MANAGEABLE');
  } catch (err) {
    if (isOverlapError(err)) throw SLOT_TAKEN();
    throw err;
  }
  await notifyClient(cita.id, 'rescheduled');
}

export async function cancelByStaff(barberiaId: string, citaId: string, reason: string) {
  const r = await prisma.cita.updateMany({
    where: { id: citaId, barberiaId, status: { in: [...MANAGEABLE] } },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      cancelReason: reason || 'Cancelada por la barbería',
    },
  });
  if (r.count === 0) throw conflict('Esta cita ya no se puede cancelar', 'NOT_MANAGEABLE');
  await notifyClient(citaId, 'cancelled');
}
