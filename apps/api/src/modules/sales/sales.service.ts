import { Prisma, type ItemType } from '@prisma/client';
import { formatHNL, type createSaleSchema } from '@barberos/shared';
import type { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { allocateDiscount, computeCommission } from '../commissions/calc';

type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const ZERO = D(0);
const sum = (xs: Dec[]) => xs.reduce((a, b) => a.add(b), ZERO);

type SaleInput = z.output<typeof createSaleSchema>;

interface Actor {
  barberiaId: string;
  userId: string;
}

/** Supabase adds network latency per statement; a sale is ~15 statements. */
const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

const CHARGEABLE_CITA = ['PENDING', 'CONFIRMED'] as const;

interface Line {
  type: ItemType;
  servicioId: string | null;
  productoId: string | null;
  barberId: string | null;
  description: string;
  unitPrice: Dec;
  quantity: number;
  durationMin: number | null;
  lineTotal: Dec;
}

/**
 * Cobra una venta en UNA transacción: venta, items, pagos, movimiento de caja (efectivo),
 * comisiones, descuento de stock y cita completada. Si cualquier paso falla, no queda nada.
 * Los precios salen del catálogo (o de la copia guardada en la cita), nunca del cliente.
 */
export async function chargeSale(actor: Actor, input: SaleInput) {
  const { barberiaId } = actor;

  return prisma.$transaction(async (tx) => {
    // ---- Cita (opcional) ----
    let cita: Awaited<ReturnType<typeof tx.cita.findFirst>> = null;
    if (input.citaId) {
      cita = await tx.cita.findFirst({
        where: { id: input.citaId, barberiaId, status: { in: [...CHARGEABLE_CITA] } },
      });
      if (!cita)
        throw conflict('Esta cita ya fue cobrada, cancelada o no existe', 'CITA_NOT_CHARGEABLE');
    }

    // ---- Catálogo y personas, todo filtrado por barbería ----
    const servicioIds = input.items.flatMap((i) => (i.type === 'SERVICE' ? [i.servicioId] : []));
    const productoIds = input.items.flatMap((i) => (i.type === 'PRODUCT' ? [i.productoId] : []));
    const barberIds = [...new Set(input.items.flatMap((i) => (i.barberId ? [i.barberId] : [])))];

    const [servicios, productos, barbers] = await Promise.all([
      tx.servicio.findMany({ where: { id: { in: servicioIds }, barberiaId, deletedAt: null } }),
      tx.producto.findMany({ where: { id: { in: productoIds }, barberiaId, deletedAt: null } }),
      tx.membresia.findMany({
        where: { id: { in: barberIds }, barberiaId, role: 'BARBER', deletedAt: null },
        include: { reglasComision: true },
      }),
    ]);
    const servicioById = new Map(servicios.map((s) => [s.id, s]));
    const productoById = new Map(productos.map((p) => [p.id, p]));
    const barberById = new Map(barbers.map((b) => [b.id, b]));

    const clienteId = input.clienteId ?? cita?.clienteId ?? null;
    if (clienteId) {
      const ok = await tx.cliente.count({ where: { id: clienteId, barberiaId, deletedAt: null } });
      if (!ok) throw badRequest('Cliente no encontrado');
    }

    // ---- Líneas con precios del servidor ----
    let citaPriceUsed = false;
    const lines: Line[] = input.items.map((item) => {
      if (item.barberId && !barberById.has(item.barberId)) throw badRequest('Barbero no válido');

      if (item.type === 'SERVICE') {
        const s = servicioById.get(item.servicioId);
        if (!s) throw badRequest('Servicio no encontrado');
        // The appointment's service is charged at the price saved when it was booked.
        const fromCita = cita && !citaPriceUsed && cita.servicioId === s.id;
        if (fromCita) citaPriceUsed = true;
        const unitPrice = fromCita ? cita!.priceApplied : s.price;
        return {
          type: 'SERVICE',
          servicioId: s.id,
          productoId: null,
          barberId: item.barberId,
          description: fromCita ? cita!.serviceNameApplied : s.name,
          unitPrice,
          quantity: item.quantity,
          durationMin: fromCita ? cita!.durationApplied : s.durationMin,
          lineTotal: unitPrice.mul(item.quantity),
        };
      }
      const p = productoById.get(item.productoId);
      if (!p) throw badRequest('Producto no encontrado');
      return {
        type: 'PRODUCT',
        servicioId: null,
        productoId: p.id,
        barberId: item.barberId,
        description: p.name,
        unitPrice: p.price,
        quantity: item.quantity,
        durationMin: null,
        lineTotal: p.price.mul(item.quantity),
      };
    });
    if (cita && !citaPriceUsed) {
      throw badRequest('La venta de una cita debe incluir el servicio reservado');
    }

    // ---- Totales y pagos ----
    const subtotal = sum(lines.map((l) => l.lineTotal));
    const discount = D(input.discount);
    const tip = D(input.tip);
    if (discount.gt(subtotal)) throw badRequest('El descuento no puede ser mayor que el subtotal');
    const total = subtotal.sub(discount).add(tip);
    const paid = sum(input.payments.map((p) => D(p.amount)));
    if (!paid.eq(total)) {
      throw badRequest(
        `Los pagos (${formatHNL(paid.toFixed(2))}) no cuadran con el total (${formatHNL(total.toFixed(2))})`,
      );
    }
    const cash = sum(input.payments.filter((p) => p.method === 'CASH').map((p) => D(p.amount)));

    // ---- Caja ----
    const caja = await tx.caja.findFirst({ where: { barberiaId, status: 'OPEN' } });
    if (cash.gt(0) && !caja) {
      throw conflict('Abre la caja antes de cobrar en efectivo', 'CAJA_CLOSED');
    }

    // ---- Venta ----
    const { ventaSeq } = await tx.barberia.update({
      where: { id: barberiaId },
      data: { ventaSeq: { increment: 1 } },
      select: { ventaSeq: true },
    });
    const mainBarber = cita?.barberId ?? lines.find((l) => l.barberId)?.barberId ?? null;

    const venta = await tx.venta.create({
      data: {
        barberiaId,
        number: ventaSeq,
        citaId: cita?.id ?? null,
        clienteId,
        barberId: mainBarber,
        cajaId: caja?.id ?? null,
        subtotal,
        discount,
        tip,
        total,
        notes: input.notes || null,
        createdById: actor.userId,
        pagos: {
          create: input.payments.map((p) => ({
            barberiaId,
            method: p.method,
            amount: D(p.amount),
            reference: p.reference,
          })),
        },
      },
    });

    // ---- Items, comisiones y stock ----
    const discountShares = allocateDiscount(
      lines.map((l) => l.lineTotal),
      discount,
    );
    for (const [i, line] of lines.entries()) {
      const item = await tx.ventaItem.create({
        data: { barberiaId, ventaId: venta.id, ...line },
      });

      if (line.barberId) {
        const result = computeCommission(
          {
            type: line.type,
            servicioId: line.servicioId,
            quantity: line.quantity,
            netAmount: line.lineTotal.sub(discountShares[i]!),
          },
          barberById.get(line.barberId)!.reglasComision,
        );
        if (result.amount.gt(0)) {
          await tx.comision.create({
            data: {
              barberiaId,
              barberId: line.barberId,
              ventaId: venta.id,
              ventaItemId: item.id,
              baseAmount: result.base,
              amount: result.amount,
              ruleSnapshot: result.snapshot,
            },
          });
        }
      }

      if (line.productoId) {
        // Conditional decrement: two sales of the last unit can't both succeed.
        const r = await tx.producto.updateMany({
          where: { id: line.productoId, barberiaId, stock: { gte: line.quantity } },
          data: { stock: { decrement: line.quantity } },
        });
        if (r.count === 0) {
          throw conflict(`No hay suficiente stock de ${line.description}`, 'INSUFFICIENT_STOCK');
        }
      }
    }

    // ---- Movimiento de caja (solo efectivo) ----
    if (cash.gt(0)) {
      await tx.movimientoCaja.create({
        data: {
          barberiaId,
          cajaId: caja!.id,
          type: 'INCOME',
          source: 'SALE',
          amount: cash,
          description: `Venta #${ventaSeq}`,
          ventaId: venta.id,
          createdById: actor.userId,
        },
      });
    }

    // ---- La cita pasa a COMPLETED solo aquí, al cobrarse ----
    if (cita) {
      const r = await tx.cita.updateMany({
        where: { id: cita.id, status: { in: [...CHARGEABLE_CITA] } },
        data: { status: 'COMPLETED' },
      });
      if (r.count === 0) throw conflict('Esta cita ya fue cobrada', 'CITA_NOT_CHARGEABLE');
    }

    return venta;
  }, TX_OPTIONS);
}

/**
 * Anula una venta cobrada sin editarla: la marca VOIDED y crea una venta REVERSAL enlazada
 * con montos negativos. Revierte caja (devolución del efectivo en la caja abierta),
 * comisiones (VOIDED), stock y libera la cita para cobrarla de nuevo. Todo o nada.
 */
export async function voidSale(actor: Actor, ventaId: string, reason: string) {
  const { barberiaId } = actor;

  return prisma.$transaction(async (tx) => {
    const venta = await tx.venta.findFirst({
      where: { id: ventaId, barberiaId, kind: 'SALE' },
      include: { pagos: true, items: true, comisiones: true },
    });
    if (!venta) throw notFound('Venta no encontrada');
    if (venta.status === 'VOIDED') throw conflict('Esta venta ya fue anulada', 'ALREADY_VOIDED');
    if (venta.comisiones.some((c) => c.status === 'PAID')) {
      throw conflict(
        'La comisión de esta venta ya se pagó al barbero. No se puede anular.',
        'COMMISSION_PAID',
      );
    }

    const cash = sum(venta.pagos.filter((p) => p.method === 'CASH').map((p) => p.amount));
    const caja = await tx.caja.findFirst({ where: { barberiaId, status: 'OPEN' } });
    if (cash.gt(0) && !caja) {
      throw conflict('Abre la caja para devolver el efectivo de esta venta', 'CAJA_CLOSED');
    }

    // Conditional: two simultaneous voids can't both pass.
    const marked = await tx.venta.updateMany({
      where: { id: venta.id, status: 'PAID' },
      // Detach the appointment so it can be charged again.
      data: { status: 'VOIDED', voidReason: reason, citaId: null },
    });
    if (marked.count === 0) throw conflict('Esta venta ya fue anulada', 'ALREADY_VOIDED');

    const { ventaSeq } = await tx.barberia.update({
      where: { id: barberiaId },
      data: { ventaSeq: { increment: 1 } },
      select: { ventaSeq: true },
    });
    const reversal = await tx.venta.create({
      data: {
        barberiaId,
        number: ventaSeq,
        kind: 'REVERSAL',
        reversalOfId: venta.id,
        clienteId: venta.clienteId,
        barberId: venta.barberId,
        cajaId: caja?.id ?? null,
        subtotal: venta.subtotal.neg(),
        discount: venta.discount.neg(),
        tip: venta.tip.neg(),
        total: venta.total.neg(),
        voidReason: reason,
        notes: `Anula la venta #${venta.number}${venta.citaId ? ` (cita ${venta.citaId})` : ''}`,
        createdById: actor.userId,
      },
    });

    await tx.comision.updateMany({
      where: { ventaId: venta.id, status: 'PENDING' },
      data: { status: 'VOIDED' },
    });

    for (const item of venta.items) {
      if (item.productoId) {
        await tx.producto.update({
          where: { id: item.productoId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }

    if (cash.gt(0)) {
      await tx.movimientoCaja.create({
        data: {
          barberiaId,
          cajaId: caja!.id,
          type: 'EXPENSE',
          source: 'VOID',
          amount: cash,
          description: `Devolución por anulación de la venta #${venta.number}`,
          ventaId: reversal.id,
          createdById: actor.userId,
        },
      });
    }

    if (venta.citaId) {
      await tx.cita.updateMany({
        where: { id: venta.citaId, status: 'COMPLETED' },
        data: { status: 'CONFIRMED' },
      });
    }

    return reversal;
  }, TX_OPTIONS);
}
