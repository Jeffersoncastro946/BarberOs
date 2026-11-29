import { Router } from 'express';
import { z } from 'zod';
import { createBarberSchema, horarioSchema, updateBarberSchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { conflict, notFound } from '../../lib/errors';
import { hashPassword } from '../../lib/password';
import { getAuth, requireRole } from '../../middleware/auth';

export const teamRouter = Router();
teamRouter.use(requireRole('OWNER'));

const idParam = z.object({ id: z.string().min(1) });

const barberSelect = {
  id: true,
  displayName: true,
  bio: true,
  photoUrl: true,
  active: true,
  createdAt: true,
  usuario: { select: { name: true, email: true, phone: true } },
  horarios: { orderBy: { weekday: 'asc' } },
  reglasComision: { where: { servicioId: null } },
} as const;

async function findBarber(barberiaId: string, id: string) {
  const m = await prisma.membresia.findFirst({
    where: { id, barberiaId, role: 'BARBER', deletedAt: null },
    select: { id: true },
  });
  if (!m) throw notFound('Barbero no encontrado');
  return m;
}

teamRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const barbers = await prisma.membresia.findMany({
      where: { barberiaId, role: 'BARBER', deletedAt: null },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
      select: barberSelect,
    });
    res.json({ barbers });
  }),
);

teamRouter.post(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const input = createBarberSchema.parse(req.body);

    const existing = await prisma.usuario.findUnique({ where: { email: input.email } });
    if (existing) throw conflict('Ya existe una cuenta con ese correo', 'EMAIL_TAKEN');

    const passwordHash = await hashPassword(input.password);
    const barberia = await prisma.barberia.findUniqueOrThrow({
      where: { id: barberiaId },
      select: { openingHours: true },
    });
    // Start with the shop's general hours so the barber is bookable right away.
    const opening = barberia.openingHours as unknown as {
      weekday: number;
      openMin: number;
      closeMin: number;
    }[];

    const barber = await prisma.$transaction(async (tx) => {
      const usuario = await tx.usuario.create({
        data: { email: input.email, name: input.name, phone: input.phone, passwordHash },
      });
      const m = await tx.membresia.create({
        data: {
          barberiaId,
          usuarioId: usuario.id,
          role: 'BARBER',
          displayName: input.displayName,
          bio: input.bio,
        },
      });
      await tx.horarioBarbero.createMany({
        data: opening.map((o) => ({
          barberiaId,
          barberId: m.id,
          weekday: o.weekday,
          startMin: o.openMin,
          endMin: o.closeMin,
        })),
      });
      await tx.reglaComision.create({
        data: { barberiaId, barberId: m.id, type: 'PERCENT', percent: input.commissionPercent },
      });
      return tx.membresia.findUniqueOrThrow({ where: { id: m.id }, select: barberSelect });
    });
    res.status(201).json({ barber });
  }),
);

teamRouter.put(
  '/:id',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const input = updateBarberSchema.parse(req.body);
    await findBarber(barberiaId, id);
    const barber = await prisma.membresia.update({
      where: { id },
      data: input,
      select: barberSelect,
    });
    res.json({ barber });
  }),
);

/** Replaces the whole weekly schedule. Days not sent = day off. */
teamRouter.put(
  '/:id/horario',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const days = horarioSchema.parse(req.body);
    await findBarber(barberiaId, id);
    await prisma.$transaction([
      prisma.horarioBarbero.deleteMany({ where: { barberId: id, barberiaId } }),
      prisma.horarioBarbero.createMany({
        data: days.map((d) => ({ ...d, barberiaId, barberId: id })),
      }),
    ]);
    const barber = await prisma.membresia.findUniqueOrThrow({
      where: { id },
      select: barberSelect,
    });
    res.json({ barber });
  }),
);
