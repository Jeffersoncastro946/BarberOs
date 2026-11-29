import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { addDaysYmd, utcToLocalYmd, weekdayOf } from '../../src/lib/time';
import { hasTestDb, registerOwner, uid } from './helpers';

const app = createApp();

describe.skipIf(!hasTestDb)('POS, caja, comisiones y anulación', () => {
  let owner: Awaited<ReturnType<typeof registerOwner>>;
  let barberiaId: string;
  let servicioId: string;
  let productoId: string;
  let barberId: string;
  let barberAgent: ReturnType<typeof request.agent>;

  const snapshot = async () => {
    const [ventas, movimientos, comisiones, producto, barberia] = await Promise.all([
      prisma.venta.count({ where: { barberiaId } }),
      prisma.movimientoCaja.count({ where: { barberiaId } }),
      prisma.comision.count({ where: { barberiaId } }),
      prisma.producto.findUniqueOrThrow({ where: { id: productoId } }),
      prisma.barberia.findUniqueOrThrow({ where: { id: barberiaId } }),
    ]);
    return { ventas, movimientos, comisiones, stock: producto.stock, seq: barberia.ventaSeq };
  };

  const sale = (body: Record<string, unknown>) => owner.agent.post('/api/ventas').send(body);

  beforeAll(async () => {
    owner = await registerOwner(app);
    barberiaId = owner.user.barberia.id;

    servicioId = (
      await owner.agent.post('/api/servicios').send({ name: 'Corte', durationMin: 30, price: 180 })
    ).body.servicio.id;
    productoId = (
      await owner.agent.post('/api/productos').send({ name: 'Pomada', price: 350, stock: 5 })
    ).body.producto.id;

    const email = `barbero-${uid()}@test.hn`;
    barberId = (
      await owner.agent.post('/api/team').send({
        name: 'Barbero Caja',
        email,
        password: 'password-segura-1',
        commissionPercent: 40,
      })
    ).body.barber.id;
    barberAgent = request.agent(app);
    await barberAgent.post('/api/auth/login').send({ email, password: 'password-segura-1' });
  });

  afterAll(() => prisma.$disconnect());

  it('rejects cash sales while the caja is closed, saving nothing', async () => {
    const before = await snapshot();
    const res = await sale({
      items: [{ type: 'SERVICE', servicioId, barberId }],
      payments: [{ method: 'CASH', amount: 180 }],
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CAJA_CLOSED');
    expect(await snapshot()).toEqual(before);
  });

  it('opens the caja once; a second open is refused', async () => {
    expect((await owner.agent.post('/api/caja/open').send({ openingAmount: 500 })).status).toBe(
      201,
    );
    const again = await owner.agent.post('/api/caja/open').send({ openingAmount: 100 });
    expect(again.status).toBe(409);
  });

  let ventaId: string;

  it('charges services and products atomically with server-side prices', async () => {
    const res = await sale({
      items: [
        { type: 'SERVICE', servicioId, barberId },
        { type: 'PRODUCT', productoId, quantity: 2, barberId: null },
      ],
      discount: 30,
      tip: 50,
      payments: [
        { method: 'CASH', amount: 500 },
        { method: 'CARD', amount: 400 },
      ],
    });
    expect(res.status).toBe(201);
    ventaId = res.body.venta.id;

    const venta = await prisma.venta.findUniqueOrThrow({
      where: { id: ventaId },
      include: { items: true, pagos: true, comisiones: true, movimientos: true },
    });
    // 180 + 2 × 350 = 880; − 30 + 50 = 900
    expect(venta.subtotal.toFixed(2)).toBe('880.00');
    expect(venta.total.toFixed(2)).toBe('900.00');
    expect(venta.items).toHaveLength(2);
    expect(venta.pagos).toHaveLength(2);
    // Only the cash part enters the caja.
    expect(venta.movimientos.map((m) => m.amount.toFixed(2))).toEqual(['500.00']);
    // Commission: (180 − 6.14 discount share) × 40 % = 69.54; products had no barber.
    expect(venta.comisiones.map((c) => c.amount.toFixed(2))).toEqual(['69.54']);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id: productoId } })).stock).toBe(3);

    const caja = await owner.agent.get('/api/caja/current');
    expect(caja.body.caja.totals.expected).toBe('1000.00');
  });

  it('rolls back everything when one step fails (insufficient stock)', async () => {
    const before = await snapshot();
    const res = await sale({
      items: [
        { type: 'SERVICE', servicioId, barberId },
        { type: 'PRODUCT', productoId, quantity: 4, barberId },
      ],
      payments: [{ method: 'CASH', amount: 1580 }],
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    // No sale, no item, no commission, no cash movement, stock and correlative untouched.
    expect(await snapshot()).toEqual(before);
  });

  it('rejects payments that do not match the total', async () => {
    const res = await sale({
      items: [{ type: 'SERVICE', servicioId, barberId }],
      payments: [{ method: 'CARD', amount: 100 }],
    });
    expect(res.status).toBe(400);
  });

  it('voiding reverses caja, commission and stock with a linked reversal', async () => {
    const res = await owner.agent
      .post(`/api/ventas/${ventaId}/void`)
      .send({ reason: 'Cobro duplicado' });
    expect(res.status).toBe(200);

    const original = await prisma.venta.findUniqueOrThrow({
      where: { id: ventaId },
      include: { comisiones: true, reversal: true },
    });
    expect(original.status).toBe('VOIDED');
    expect(original.reversal?.total.toFixed(2)).toBe('-900.00');
    expect(original.comisiones.every((c) => c.status === 'VOIDED')).toBe(true);
    expect((await prisma.producto.findUniqueOrThrow({ where: { id: productoId } })).stock).toBe(5);

    const caja = await owner.agent.get('/api/caja/current');
    expect(caja.body.caja.totals.expected).toBe('500.00');

    const again = await owner.agent
      .post(`/api/ventas/${ventaId}/void`)
      .send({ reason: 'Otra vez' });
    expect(again.status).toBe(409);
  });

  it('charges an appointment once, at its booked price, and frees it again on void', async () => {
    let date = addDaysYmd(utcToLocalYmd(new Date()), 2);
    while (weekdayOf(date) === 0) date = addDaysYmd(date, 1);
    const av = await owner.agent
      .get('/api/agenda/availability')
      .query({ servicioId, barberId, date });
    const cita = await owner.agent.post('/api/agenda').send({
      servicioId,
      barberId,
      startsAt: av.body.slots[0].startsAt,
      clienteId: null,
      cliente: { name: 'Cliente Agenda', phone: '9911-2233' },
    });
    expect(cita.status).toBe(201);
    const citaId = cita.body.cita.id as string;

    // Catalog price changes after booking; the appointment keeps its price.
    await owner.agent
      .put(`/api/servicios/${servicioId}`)
      .send({ name: 'Corte', durationMin: 30, price: 250 });

    const body = {
      citaId,
      items: [{ type: 'SERVICE', servicioId, barberId }],
      payments: [{ method: 'TRANSFER', amount: 180 }],
    };
    const charged = await sale(body);
    expect(charged.status).toBe(201);
    expect((await prisma.cita.findUniqueOrThrow({ where: { id: citaId } })).status).toBe(
      'COMPLETED',
    );

    expect((await sale(body)).status).toBe(409);

    await owner.agent.post(`/api/ventas/${charged.body.venta.id}/void`).send({ reason: 'Error' });
    expect((await prisma.cita.findUniqueOrThrow({ where: { id: citaId } })).status).toBe(
      'CONFIRMED',
    );
    expect((await sale(body)).status).toBe(201);
  });

  it('cash expenses come out of the caja and the close computes the difference', async () => {
    const g = await owner.agent.post('/api/gastos').send({
      category: 'Limpieza',
      description: 'Desinfectante',
      amount: 75,
      method: 'CASH',
      spentAt: utcToLocalYmd(new Date()),
    });
    expect(g.status).toBe(201);

    const current = await owner.agent.get('/api/caja/current');
    expect(current.body.caja.totals.expected).toBe('425.00');

    const closed = await owner.agent.post('/api/caja/close').send({ countedAmount: 420 });
    expect(closed.status).toBe(200);
    expect(closed.body.caja.difference).toBe('-5');
    expect((await owner.agent.get('/api/caja/current')).body.caja).toBeNull();
  });

  it('a barber cannot reach POS, caja or expenses, and only sees their own commissions', async () => {
    expect((await barberAgent.get('/api/ventas')).status).toBe(403);
    expect((await barberAgent.post('/api/caja/open').send({ openingAmount: 1 })).status).toBe(403);
    expect(
      (await barberAgent.get('/api/gastos').query({ from: '2026-01-01', to: '2026-12-31' })).status,
    ).toBe(403);

    const today = utcToLocalYmd(new Date());
    const own = await barberAgent
      .get('/api/comisiones')
      .query({ from: addDaysYmd(today, -30), to: addDaysYmd(today, 30) });
    expect(own.status).toBe(200);
    expect(own.body.summary.map((s: { barberId: string }) => s.barberId)).toEqual([barberId]);

    const other = await barberAgent
      .get('/api/comisiones')
      .query({ from: today, to: today, barberId: 'otro-barbero' });
    expect(other.status).toBe(403);
  });

  it('another barbería cannot read or void these sales', async () => {
    const intruder = await registerOwner(app);
    expect((await intruder.agent.get(`/api/ventas/${ventaId}`)).status).toBe(404);
    expect(
      (await intruder.agent.post(`/api/ventas/${ventaId}/void`).send({ reason: 'Intento ajeno' }))
        .status,
    ).toBe(404);
  });
});
