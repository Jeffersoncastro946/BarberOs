import { Router } from 'express';
import { z } from 'zod';
import { createSaleSchema, voidSaleSchema, ymdSchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { notFound } from '../../lib/errors';
import { addDaysYmd, localToUtc, utcToLocalYmd } from '../../lib/time';
import { getAuth, requireRole } from '../../middleware/auth';
import { chargeSale, voidSale } from './sales.service';

export const ventasRouter = Router();
ventasRouter.use(requireRole('OWNER'));

const personName = { select: { displayName: true, usuario: { select: { name: true } } } } as const;

ventasRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { date } = z
      .object({ date: ymdSchema.default(utcToLocalYmd(new Date())) })
      .parse(req.query);
    const ventas = await prisma.venta.findMany({
      where: {
        barberiaId,
        createdAt: { gte: localToUtc(date, 0), lt: localToUtc(addDaysYmd(date, 1), 0) },
      },
      orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
      include: {
        cliente: { select: { name: true } },
        barber: personName,
        pagos: { select: { method: true, amount: true } },
        items: { select: { description: true, quantity: true } },
      },
    });
    res.json({ ventas });
  }),
);

ventasRouter.get(
  '/:id',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const venta = await prisma.venta.findFirst({
      where: { id, barberiaId },
      include: {
        barberia: { select: { name: true, address: true, phone: true } },
        cliente: { select: { name: true, phone: true } },
        barber: personName,
        items: { include: { barber: personName } },
        pagos: true,
        reversal: { select: { id: true, number: true, createdAt: true, voidReason: true } },
        reversalOf: { select: { id: true, number: true } },
      },
    });
    if (!venta) throw notFound('Venta no encontrada');
    const cashier = await prisma.usuario.findUnique({
      where: { id: venta.createdById },
      select: { name: true },
    });
    res.json({ venta: { ...venta, cashierName: cashier?.name ?? null } });
  }),
);

ventasRouter.post(
  '/',
  ah(async (req, res) => {
    const { barberiaId, userId } = getAuth(req);
    const input = createSaleSchema.parse(req.body);
    const venta = await chargeSale({ barberiaId, userId }, input);
    res.status(201).json({ venta: { id: venta.id, number: venta.number } });
  }),
);

ventasRouter.post(
  '/:id/void',
  ah(async (req, res) => {
    const { barberiaId, userId } = getAuth(req);
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const { reason } = voidSaleSchema.parse(req.body);
    const reversal = await voidSale({ barberiaId, userId }, id, reason);
    res.json({ reversal: { id: reversal.id, number: reversal.number } });
  }),
);
