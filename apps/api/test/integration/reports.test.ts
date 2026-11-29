import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { addDaysYmd, utcToLocalYmd, weekdayOf } from '../../src/lib/time';
import { sendDueReminders } from '../../src/modules/reminders/reminders';
import { hasTestDb, registerOwner, uid } from './helpers';

const app = createApp();

describe.skipIf(!hasTestDb)('Reportes y recordatorios', () => {
  let owner: Awaited<ReturnType<typeof registerOwner>>;
  let servicioId: string;
  let barberId: string;
  let barberAgent: ReturnType<typeof request.agent>;
  const today = utcToLocalYmd(new Date());

  beforeAll(async () => {
    owner = await registerOwner(app);
    servicioId = (
      await owner.agent.post('/api/servicios').send({ name: 'Corte', durationMin: 30, price: 200 })
    ).body.servicio.id;
    const productoId = (
      await owner.agent
        .post('/api/productos')
        .send({ name: 'Cera', price: 100, cost: 40, stock: 10 })
    ).body.producto.id;
    const email = `barbero-${uid()}@test.hn`;
    barberId = (
      await owner.agent.post('/api/team').send({
        name: 'Barbero Reportes',
        email,
        password: 'password-segura-1',
        commissionPercent: 50,
      })
    ).body.barber.id;
    barberAgent = request.agent(app);
    await barberAgent.post('/api/auth/login').send({ email, password: 'password-segura-1' });

    await owner.agent.post('/api/caja/open').send({ openingAmount: 0 });
    // Sale kept: service 200 + 2 × 100 product + 20 tip = 420 by card.
    await owner.agent.post('/api/ventas').send({
      items: [
        { type: 'SERVICE', servicioId, barberId },
        { type: 'PRODUCT', productoId, quantity: 2, barberId: null },
      ],
      tip: 20,
      payments: [{ method: 'CARD', amount: 420 }],
    });
    // Sale voided afterwards: must not count anywhere.
    const voided = await owner.agent.post('/api/ventas').send({
      items: [{ type: 'SERVICE', servicioId, barberId }],
      payments: [{ method: 'CASH', amount: 200 }],
    });
    await owner.agent.post(`/api/ventas/${voided.body.venta.id}/void`).send({ reason: 'Prueba' });
    await owner.agent.post('/api/gastos').send({
      category: 'Insumos',
      description: 'Navajas',
      amount: 50,
      method: 'CARD',
      spentAt: today,
    });
  });

  afterAll(() => prisma.$disconnect());

  it('summarises the period with voided sales excluded and an estimated profit', async () => {
    const res = await owner.agent.get('/api/reportes').query({ from: today, to: today });
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({
      income: '420.00',
      sales: 1,
      tips: '20.00',
      servicesRevenue: '200.00',
      productsRevenue: '200.00',
      commissions: '100.00',
      productCost: '80.00',
      expenses: '50.00',
      // 420 − 20 tips − 100 commissions − 80 product cost − 50 expenses
      profit: '170.00',
    });
    const byMethod = Object.fromEntries(
      res.body.byMethod.map((m: { method: string; amount: string }) => [m.method, m.amount]),
    );
    expect(byMethod).toEqual({ CASH: '0.00', CARD: '420.00', TRANSFER: '0.00' });
    expect(res.body.byBarber).toEqual([
      expect.objectContaining({ barberId, services: 1, revenue: '200.00', commissions: '100.00' }),
    ]);
    expect(res.body.series).toEqual([{ date: today, income: '420.00', sales: 1 }]);
  });

  it('the dashboard shows today and month income for this barbería only', async () => {
    const res = await owner.agent.get('/api/reportes/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.today).toMatchObject({ income: '420.00', sales: 1 });
    expect(res.body.month.income).toBe('420.00');
    expect(res.body.cajaOpen).toBe(true);
    expect(res.body.series).toHaveLength(30);

    const other = await registerOwner(app);
    const theirs = await other.agent.get('/api/reportes/dashboard');
    expect(theirs.body.today.income).toBe('0.00');
  });

  it('reports are for owners only and validate the range', async () => {
    expect((await barberAgent.get('/api/reportes/dashboard')).status).toBe(403);
    expect(
      (await owner.agent.get('/api/reportes').query({ from: today, to: addDaysYmd(today, -1) }))
        .status,
    ).toBe(400);
    expect(
      (await owner.agent.get('/api/reportes').query({ from: addDaysYmd(today, -400), to: today }))
        .status,
    ).toBe(400);
  });

  it('sends each reminder once, only to clients with email', async () => {
    let date = addDaysYmd(today, 2);
    while (weekdayOf(date) === 0) date = addDaysYmd(date, 1);
    const slots = (
      await owner.agent.get('/api/agenda/availability').query({ servicioId, barberId, date })
    ).body.slots as { startsAt: string }[];

    const withEmail = (
      await owner.agent.post('/api/clientes').send({
        name: 'Cliente Correo',
        phone: '9988-7766',
        email: `cliente-${uid()}@test.hn`,
        notes: '',
      })
    ).body.cliente.id;
    const book = (startsAt: string, cliente: Record<string, unknown>) =>
      owner.agent.post('/api/agenda').send({ servicioId, barberId, startsAt, ...cliente });

    const a = await book(slots[0]!.startsAt, { clienteId: withEmail, cliente: null });
    const b = await book(slots[2]!.startsAt, {
      clienteId: null,
      cliente: { name: 'Sin Correo', phone: '9911-0000' },
    });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const now = new Date(new Date(slots[0]!.startsAt).getTime() - 2 * 60 * 60_000);
    await sendDueReminders(now);
    const first = await prisma.cita.findUniqueOrThrow({ where: { id: a.body.cita.id } });
    expect(first.reminderSentAt?.toISOString()).toBe(now.toISOString());
    expect(
      (await prisma.cita.findUniqueOrThrow({ where: { id: b.body.cita.id } })).reminderSentAt,
    ).toBeNull();

    // A later run does not claim it again.
    await sendDueReminders(new Date(now.getTime() + 10 * 60_000));
    const second = await prisma.cita.findUniqueOrThrow({ where: { id: a.body.cita.id } });
    expect(second.reminderSentAt?.toISOString()).toBe(now.toISOString());
  });
});
