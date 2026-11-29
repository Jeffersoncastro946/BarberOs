import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { cajaMovementSchema, closeCajaSchema, openCajaSchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { conflict } from '../../lib/errors';
import { getAuth, requireRole } from '../../middleware/auth';

export const cajaRouter = Router();
cajaRouter.use(requireRole('OWNER'));

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

/** Esperado = fondo inicial + ingresos en efectivo − egresos. */
async function cajaSummary(cajaId: string) {
  const caja = await prisma.caja.findUniqueOrThrow({
    where: { id: cajaId },
    include: { movimientos: { orderBy: { createdAt: 'desc' } } },
  });
  const income = caja.movimientos
    .filter((m) => m.type === 'INCOME')
    .reduce((a, m) => a.add(m.amount), D(0));
  const expense = caja.movimientos
    .filter((m) => m.type === 'EXPENSE')
    .reduce((a, m) => a.add(m.amount), D(0));
  const users = await prisma.usuario.findMany({
    where: { id: { in: [caja.openedById, ...(caja.closedById ? [caja.closedById] : [])] } },
    select: { id: true, name: true },
  });
  const nameOf = (id: string | null) => users.find((u) => u.id === id)?.name ?? null;
  return {
    ...caja,
    openedByName: nameOf(caja.openedById),
    closedByName: nameOf(caja.closedById),
    totals: {
      income: income.toFixed(2),
      expense: expense.toFixed(2),
      expected: caja.openingAmount.add(income).sub(expense).toFixed(2),
    },
  };
}

cajaRouter.get(
  '/current',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const open = await prisma.caja.findFirst({ where: { barberiaId, status: 'OPEN' } });
    res.json({ caja: open ? await cajaSummary(open.id) : null });
  }),
);

cajaRouter.get(
  '/history',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const cajas = await prisma.caja.findMany({
      where: { barberiaId, status: 'CLOSED' },
      orderBy: { openedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        openedAt: true,
        closedAt: true,
        openingAmount: true,
        expectedAmount: true,
        countedAmount: true,
        difference: true,
      },
    });
    res.json({ cajas });
  }),
);

cajaRouter.post(
  '/open',
  ah(async (req, res) => {
    const { barberiaId, userId } = getAuth(req);
    const { openingAmount } = openCajaSchema.parse(req.body);
    try {
      const caja = await prisma.caja.create({
        data: { barberiaId, openingAmount: D(openingAmount), openedById: userId },
      });
      res.status(201).json({ caja: await cajaSummary(caja.id) });
    } catch (err) {
      // Partial unique index: only one OPEN caja per barbería.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflict('Ya hay una caja abierta', 'CAJA_ALREADY_OPEN');
      }
      throw err;
    }
  }),
);

cajaRouter.post(
  '/movements',
  ah(async (req, res) => {
    const { barberiaId, userId } = getAuth(req);
    const input = cajaMovementSchema.parse(req.body);
    const caja = await prisma.caja.findFirst({ where: { barberiaId, status: 'OPEN' } });
    if (!caja) throw conflict('No hay una caja abierta', 'CAJA_CLOSED');
    await prisma.movimientoCaja.create({
      data: {
        barberiaId,
        cajaId: caja.id,
        type: input.type,
        source: 'MANUAL',
        amount: D(input.amount),
        description: input.description,
        createdById: userId,
      },
    });
    res.status(201).json({ caja: await cajaSummary(caja.id) });
  }),
);

cajaRouter.post(
  '/close',
  ah(async (req, res) => {
    const { barberiaId, userId } = getAuth(req);
    const { countedAmount, notes } = closeCajaSchema.parse(req.body);
    const open = await prisma.caja.findFirst({ where: { barberiaId, status: 'OPEN' } });
    if (!open) throw conflict('No hay una caja abierta', 'CAJA_CLOSED');

    const summary = await cajaSummary(open.id);
    const expected = D(summary.totals.expected);
    const counted = D(countedAmount);
    const r = await prisma.caja.updateMany({
      where: { id: open.id, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closedById: userId,
        expectedAmount: expected,
        countedAmount: counted,
        difference: counted.sub(expected),
        closingNotes: notes || null,
      },
    });
    if (r.count === 0) throw conflict('La caja ya fue cerrada', 'CAJA_CLOSED');
    res.json({ caja: await cajaSummary(open.id) });
  }),
);
