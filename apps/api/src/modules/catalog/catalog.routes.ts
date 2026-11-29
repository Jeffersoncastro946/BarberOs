import { Router } from 'express';
import { z } from 'zod';
import { productoSchema, servicioSchema, stockAdjustSchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { conflict, notFound } from '../../lib/errors';
import { getAuth, requireRole } from '../../middleware/auth';

const idParam = z.object({ id: z.string().min(1) });

// ---------------- Servicios ----------------

export const serviciosRouter = Router();

// Barbers can read the catalog (to book and charge); only the owner edits it.
serviciosRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId, role } = getAuth(req);
    const servicios = await prisma.servicio.findMany({
      where: { barberiaId, deletedAt: null, ...(role === 'OWNER' ? {} : { active: true }) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ servicios });
  }),
);

serviciosRouter.post(
  '/',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const input = servicioSchema.parse(req.body);
    const last = await prisma.servicio.aggregate({
      where: { barberiaId },
      _max: { sortOrder: true },
    });
    const servicio = await prisma.servicio.create({
      data: { ...input, barberiaId, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    res.status(201).json({ servicio });
  }),
);

serviciosRouter.put(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const input = servicioSchema.parse(req.body);
    // updateMany scoped by barberiaId: an id from another tenant simply matches nothing.
    const r = await prisma.servicio.updateMany({
      where: { id, barberiaId, deletedAt: null },
      data: input,
    });
    if (r.count === 0) throw notFound('Servicio no encontrado');
    res.json({ servicio: await prisma.servicio.findUnique({ where: { id } }) });
  }),
);

serviciosRouter.delete(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const r = await prisma.servicio.updateMany({
      where: { id, barberiaId, deletedAt: null },
      data: { deletedAt: new Date(), active: false },
    });
    if (r.count === 0) throw notFound('Servicio no encontrado');
    res.status(204).end();
  }),
);

// ---------------- Productos ----------------

export const productosRouter = Router();

productosRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId, role } = getAuth(req);
    const productos = await prisma.producto.findMany({
      where: { barberiaId, deletedAt: null, ...(role === 'OWNER' ? {} : { active: true }) },
      orderBy: { name: 'asc' },
      // Barbers don't see purchase cost.
      ...(role === 'OWNER'
        ? {}
        : { select: { id: true, name: true, sku: true, price: true, stock: true, active: true } }),
    });
    res.json({ productos });
  }),
);

productosRouter.post(
  '/',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const input = productoSchema.parse(req.body);
    const producto = await prisma.producto.create({ data: { ...input, barberiaId } });
    res.status(201).json({ producto });
  }),
);

productosRouter.put(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const input = productoSchema.parse(req.body);
    const r = await prisma.producto.updateMany({
      where: { id, barberiaId, deletedAt: null },
      data: input,
    });
    if (r.count === 0) throw notFound('Producto no encontrado');
    res.json({ producto: await prisma.producto.findUnique({ where: { id } }) });
  }),
);

/** Relative adjustment (entrada de mercadería, merma). The DB check keeps stock >= 0. */
productosRouter.post(
  '/:id/stock',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const { delta } = stockAdjustSchema.parse(req.body);
    const r = await prisma.producto.updateMany({
      where: { id, barberiaId, deletedAt: null, ...(delta < 0 ? { stock: { gte: -delta } } : {}) },
      data: { stock: { increment: delta } },
    });
    if (r.count === 0) {
      const exists = await prisma.producto.count({ where: { id, barberiaId, deletedAt: null } });
      if (!exists) throw notFound('Producto no encontrado');
      throw conflict('No hay suficiente stock para ese ajuste', 'INSUFFICIENT_STOCK');
    }
    res.json({ producto: await prisma.producto.findUnique({ where: { id } }) });
  }),
);

productosRouter.delete(
  '/:id',
  requireRole('OWNER'),
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const { id } = idParam.parse(req.params);
    const r = await prisma.producto.updateMany({
      where: { id, barberiaId, deletedAt: null },
      data: { deletedAt: new Date(), active: false },
    });
    if (r.count === 0) throw notFound('Producto no encontrado');
    res.status(204).end();
  }),
);
