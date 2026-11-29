import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { gastoSchema, rangeQuerySchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { conflict, notFound } from '../../lib/errors';
import { addDaysYmd, localToUtc, utcToLocalYmd } from '../../lib/time';
import { getAuth, requireRole } from '../../middleware/auth';

export const gastosRouter = Router();
gastosRouter.use(requireRole('OWNER'));

gastosRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { from, to } = rangeQuerySchema.parse(req.query);
    const gastos = await prisma.gasto.findMany({
      where: {
        barberiaId,
        deletedAt: null,
        spentAt: { gte: localToUtc(from, 0), lt: localToUtc(addDaysYmd(to, 1), 0) },
      },
      orderBy: { spentAt: 'desc' },
    });
    res.json({ gastos });
  }),
);

/** A cash expense is paid out of the open caja, atomically with its movement. */
gastosRouter.post(
  '/',
  ah(async (req, res) => {
    const { barberiaId, userId } = getAuth(req);
    const input = gastoSchema.parse(req.body);
    const today = utcToLocalYmd(new Date());
    // Today's expenses keep the real time; back-dated ones land at noon of that day.
    const spentAt = input.spentAt === today ? new Date() : localToUtc(input.spentAt, 12 * 60);
    const amount = new Prisma.Decimal(input.amount);

    const gasto = await prisma.$transaction(async (tx) => {
      const caja =
        input.method === 'CASH'
          ? await tx.caja.findFirst({ where: { barberiaId, status: 'OPEN' } })
          : null;
      if (input.method === 'CASH' && !caja) {
        throw conflict('Abre la caja para registrar un gasto en efectivo', 'CAJA_CLOSED');
      }
      const g = await tx.gasto.create({
        data: {
          barberiaId,
          category: input.category,
          description: input.description,
          amount,
          method: input.method,
          spentAt,
          cajaId: caja?.id ?? null,
          createdById: userId,
        },
      });
      if (caja) {
        await tx.movimientoCaja.create({
          data: {
            barberiaId,
            cajaId: caja.id,
            type: 'EXPENSE',
            source: 'EXPENSE',
            amount,
            description: input.description,
            gastoId: g.id,
            createdById: userId,
          },
        });
      }
      return g;
    });
    res.status(201).json({ gasto });
  }),
);

/** Deleting a cash expense also removes its movement, but only while that caja is still open. */
gastosRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    await prisma.$transaction(async (tx) => {
      const g = await tx.gasto.findFirst({
        where: { id, barberiaId, deletedAt: null },
        include: { caja: { select: { status: true } }, movimiento: { select: { id: true } } },
      });
      if (!g) throw notFound('Gasto no encontrado');
      if (g.caja && g.caja.status === 'CLOSED') {
        throw conflict(
          'Este gasto salió de una caja ya cerrada. Registra un ingreso manual para corregirlo.',
          'CAJA_CLOSED',
        );
      }
      if (g.movimiento) await tx.movimientoCaja.delete({ where: { id: g.movimiento.id } });
      await tx.gasto.update({ where: { id: g.id }, data: { deletedAt: new Date() } });
    });
    res.status(204).end();
  }),
);
