import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { clienteSchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { notFound } from '../../lib/errors';
import { getAuth, requireRole } from '../../middleware/auth';

export const clientesRouter = Router();

const idParam = z.object({ id: z.string().min(1) });

/** Search by name, phone or email. Barbers can search too (to book), with contact fields only. */
clientesRouter.get(
  '/',
  requireRole('OWNER', 'BARBER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { q } = z.object({ q: z.string().trim().max(60).default('') }).parse(req.query);
    const digits = q.replace(/\D/g, '');
    const where: Prisma.ClienteWhereInput = {
      barberiaId,
      deletedAt: null,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              ...(digits.length >= 3 ? [{ phone: { contains: digits.slice(-8) } }] : []),
            ],
          }
        : {}),
    };
    const clientes = await prisma.cliente.findMany({
      where,
      orderBy: { name: 'asc' },
      take: 50,
      select: { id: true, name: true, phone: true, email: true, createdAt: true },
    });
    res.json({ clientes });
  }),
);

clientesRouter.get(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const cliente = await prisma.cliente.findFirst({ where: { id, barberiaId, deletedAt: null } });
    if (!cliente) throw notFound('Cliente no encontrado');

    const [citas, ventas, stats] = await Promise.all([
      prisma.cita.findMany({
        where: { clienteId: id, barberiaId },
        orderBy: { startsAt: 'desc' },
        take: 30,
        select: {
          id: true,
          startsAt: true,
          status: true,
          serviceNameApplied: true,
          priceApplied: true,
          barber: { select: { displayName: true, usuario: { select: { name: true } } } },
        },
      }),
      prisma.venta.findMany({
        where: { clienteId: id, barberiaId, kind: 'SALE' },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { id: true, number: true, createdAt: true, total: true, status: true },
      }),
      prisma.venta.aggregate({
        where: { clienteId: id, barberiaId, kind: 'SALE', status: 'PAID' },
        _sum: { total: true },
        _count: true,
      }),
    ]);
    const noShows = citas.filter((c) => c.status === 'NO_SHOW').length;
    res.json({
      cliente,
      citas,
      ventas,
      stats: {
        visits: stats._count,
        spent: (stats._sum.total ?? new Prisma.Decimal(0)).toFixed(2),
        noShows,
      },
    });
  }),
);

clientesRouter.post(
  '/',
  requireRole('OWNER', 'BARBER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const input = clienteSchema.parse(req.body);
    const cliente = await prisma.cliente.create({ data: { ...input, barberiaId } });
    res.status(201).json({ cliente });
  }),
);

clientesRouter.put(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const input = clienteSchema.parse(req.body);
    const r = await prisma.cliente.updateMany({
      where: { id, barberiaId, deletedAt: null },
      data: input,
    });
    if (r.count === 0) throw notFound('Cliente no encontrado');
    res.json({ cliente: await prisma.cliente.findUnique({ where: { id } }) });
  }),
);

clientesRouter.delete(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const r = await prisma.cliente.updateMany({
      where: { id, barberiaId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (r.count === 0) throw notFound('Cliente no encontrado');
    res.status(204).end();
  }),
);
