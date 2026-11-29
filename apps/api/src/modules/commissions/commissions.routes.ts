import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { commissionRulesSchema, payCommissionsSchema, rangeQuerySchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { addDaysYmd, localToUtc } from '../../lib/time';
import { getAuth, requireRole } from '../../middleware/auth';

export const comisionesRouter = Router();

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

/**
 * OWNER: every barber, or one via ?barberId. BARBER: always and only their own commissions.
 * Pending is all-time (what is owed today); paid and the list follow the date range.
 */
comisionesRouter.get(
  '/',
  requireRole('OWNER', 'BARBER'),
  ah(async (req, res) => {
    const auth = getAuth(req);
    const q = rangeQuerySchema.extend({ barberId: z.string().min(1).optional() }).parse(req.query);
    if (auth.role === 'BARBER' && q.barberId && q.barberId !== auth.membresiaId) throw forbidden();
    const barberId = auth.role === 'BARBER' ? auth.membresiaId : q.barberId;

    const range = { gte: localToUtc(q.from, 0), lt: localToUtc(addDaysYmd(q.to, 1), 0) };
    const scope = { barberiaId: auth.barberiaId, ...(barberId ? { barberId } : {}) };

    const [barbers, pending, paid, earned, comisiones] = await Promise.all([
      prisma.membresia.findMany({
        where: {
          barberiaId: auth.barberiaId,
          role: 'BARBER',
          deletedAt: null,
          ...(barberId ? { id: barberId } : {}),
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, displayName: true, active: true, usuario: { select: { name: true } } },
      }),
      prisma.comision.groupBy({
        by: ['barberId'],
        where: { ...scope, status: 'PENDING' },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.comision.groupBy({
        by: ['barberId'],
        where: { ...scope, status: 'PAID', paidAt: range },
        _sum: { amount: true },
      }),
      prisma.comision.groupBy({
        by: ['barberId'],
        where: { ...scope, status: { in: ['PENDING', 'PAID'] }, createdAt: range },
        _sum: { amount: true },
      }),
      prisma.comision.findMany({
        where: { ...scope, createdAt: range },
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: {
          id: true,
          barberId: true,
          amount: true,
          baseAmount: true,
          status: true,
          createdAt: true,
          paidAt: true,
          venta: { select: { number: true } },
          ventaItem: { select: { description: true, quantity: true } },
        },
      }),
    ]);

    const pick = (
      rows: { barberId: string; _sum: { amount: Prisma.Decimal | null } }[],
      id: string,
    ) => (rows.find((r) => r.barberId === id)?._sum.amount ?? D(0)).toFixed(2);

    res.json({
      summary: barbers.map((b) => ({
        barberId: b.id,
        name: b.displayName ?? b.usuario.name,
        active: b.active,
        pending: pick(pending, b.id),
        pendingCount: pending.find((r) => r.barberId === b.id)?._count ?? 0,
        paidInRange: pick(paid, b.id),
        earnedInRange: pick(earned, b.id),
      })),
      comisiones,
    });
  }),
);

/** Marks every pending commission of a barber up to a date as paid. */
comisionesRouter.post(
  '/pay',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { barberId, upTo } = payCommissionsSchema.parse(req.body);
    const where = {
      barberiaId,
      barberId,
      status: 'PENDING' as const,
      createdAt: { lt: localToUtc(addDaysYmd(upTo, 1), 0) },
    };
    const result = await prisma.$transaction(async (tx) => {
      const agg = await tx.comision.aggregate({ where, _sum: { amount: true } });
      const r = await tx.comision.updateMany({
        where,
        data: { status: 'PAID', paidAt: new Date() },
      });
      return { count: r.count, amount: (agg._sum.amount ?? D(0)).toFixed(2) };
    });
    res.json(result);
  }),
);

// ---------------- Reglas por barbero ----------------

async function ownBarber(barberiaId: string, id: string) {
  const b = await prisma.membresia.findFirst({
    where: { id, barberiaId, role: 'BARBER', deletedAt: null },
    select: { id: true },
  });
  if (!b) throw notFound('Barbero no encontrado');
}

comisionesRouter.get(
  '/reglas/:barberId',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { barberId } = z.object({ barberId: z.string().min(1) }).parse(req.params);
    await ownBarber(barberiaId, barberId);
    const reglas = await prisma.reglaComision.findMany({
      where: { barberiaId, barberId },
      include: { servicio: { select: { name: true } } },
    });
    res.json({ reglas });
  }),
);

/** Replaces the barber's rules: one default rule plus per-service exceptions. */
comisionesRouter.put(
  '/reglas/:barberId',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { barberId } = z.object({ barberId: z.string().min(1) }).parse(req.params);
    const input = commissionRulesSchema.parse(req.body);
    await ownBarber(barberiaId, barberId);

    const servicioIds = input.exceptions.map((e) => e.servicioId);
    const owned = await prisma.servicio.count({
      where: { id: { in: servicioIds }, barberiaId, deletedAt: null },
    });
    if (owned !== servicioIds.length) throw badRequest('Servicio no válido en las excepciones');

    const toData = (r: {
      type: 'PERCENT' | 'FIXED' | 'MIXED';
      percent: number | null;
      fixedAmount: number | null;
    }) => ({
      type: r.type,
      percent: r.type === 'FIXED' || r.percent === null ? null : D(r.percent),
      fixedAmount: r.type === 'PERCENT' || r.fixedAmount === null ? null : D(r.fixedAmount),
    });

    await prisma.$transaction([
      prisma.reglaComision.deleteMany({ where: { barberiaId, barberId } }),
      prisma.reglaComision.create({
        data: {
          barberiaId,
          barberId,
          ...toData(input.default),
          productPercent: input.productPercent === null ? null : D(input.productPercent),
        },
      }),
      ...input.exceptions.map((e) =>
        prisma.reglaComision.create({
          data: { barberiaId, barberId, servicioId: e.servicioId, ...toData(e) },
        }),
      ),
    ]);
    const reglas = await prisma.reglaComision.findMany({
      where: { barberiaId, barberId },
      include: { servicio: { select: { name: true } } },
    });
    res.json({ reglas });
  }),
);
