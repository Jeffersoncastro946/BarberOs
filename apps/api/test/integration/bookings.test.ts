import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { addDaysYmd, utcToLocalYmd, weekdayOf } from '../../src/lib/time';
import { hasTestDb, registerOwner, uid } from './helpers';

const app = createApp();

/** A Mon-Sat date at least 3 days ahead (default shop hours: Mon-Sat 9:00-19:00). */
function nextWorkingDay(): string {
  let d = addDaysYmd(utcToLocalYmd(new Date()), 3);
  while (weekdayOf(d) === 0) d = addDaysYmd(d, 1);
  return d;
}

describe.skipIf(!hasTestDb)('reservas públicas', () => {
  let slug: string;
  let servicioId: string;
  let barberId: string;
  let ownerAgent: Awaited<ReturnType<typeof registerOwner>>['agent'];
  const date = nextWorkingDay();

  beforeAll(async () => {
    const owner = await registerOwner(app);
    ownerAgent = owner.agent;
    slug = owner.user.barberia.slug;

    const s = await ownerAgent
      .post('/api/servicios')
      .send({ name: 'Corte clásico', durationMin: 30, price: 180 });
    expect(s.status).toBe(201);
    servicioId = s.body.servicio.id;

    const b = await ownerAgent.post('/api/team').send({
      name: 'Barbero Prueba',
      email: `barbero-${uid()}@test.hn`,
      password: 'password-segura-1',
    });
    expect(b.status).toBe(201);
    barberId = b.body.barber.id;
  });

  afterAll(() => prisma.$disconnect());

  const book = (startsAt: string, who: string, barber = barberId) =>
    request(app)
      .post(`/api/public/b/${slug}/bookings`)
      .send({
        servicioId,
        barberId: barber,
        startsAt,
        name: who,
        phone: `9${Math.floor(1e7 + Math.random() * 8e7)}`,
        email: '',
      });

  it('exposes the public page and availability', async () => {
    const page = await request(app).get(`/api/public/b/${slug}`);
    expect(page.status).toBe(200);
    expect(page.body.servicios).toHaveLength(1);
    expect(page.body.barbers).toHaveLength(1);

    const av = await request(app)
      .get(`/api/public/b/${slug}/availability`)
      .query({ servicioId, barberId: 'any', date });
    expect(av.status).toBe(200);
    expect(av.body.slots.length).toBeGreaterThan(0);
    expect(av.body.slots[0].barberIds).toEqual([barberId]);
  });

  it('accepts only one of two simultaneous bookings for the same slot', async () => {
    const av = await request(app)
      .get(`/api/public/b/${slug}/availability`)
      .query({ servicioId, barberId, date });
    const slot = av.body.slots[4].startsAt as string;

    const results = await Promise.all([book(slot, 'Cliente Uno'), book(slot, 'Cliente Dos')]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('SLOT_TAKEN');

    const count = await prisma.cita.count({
      where: { barberId, startsAt: new Date(slot), status: 'CONFIRMED' },
    });
    expect(count).toBe(1);

    // The taken slot disappears from availability.
    const after = await request(app)
      .get(`/api/public/b/${slug}/availability`)
      .query({ servicioId, barberId, date });
    expect(after.body.slots.map((s: { startsAt: string }) => s.startsAt)).not.toContain(slot);
  });

  it('rejects a start time that is not a real slot', async () => {
    const res = await book(`${date}T03:07:00.000Z`, 'Fuera de horario');
    expect(res.status).toBe(409);
  });

  it('"any barber" resolves to a free barber and the link can cancel', async () => {
    const av = await request(app)
      .get(`/api/public/b/${slug}/availability`)
      .query({ servicioId, barberId: 'any', date });
    const slot = av.body.slots[10].startsAt as string;

    const res = await book(slot, 'Cliente Cualquiera', 'any');
    expect(res.status).toBe(201);

    const manage = await request(app).get(`/api/public/bookings/${res.body.token}`);
    expect(manage.status).toBe(200);
    expect(manage.body.booking.canModify).toBe(true);

    await request(app).post(`/api/public/bookings/${res.body.token}/cancel`).expect(204);
    const cancelled = await request(app).get(`/api/public/bookings/${res.body.token}`);
    expect(cancelled.body.booking.status).toBe('CANCELLED');

    // The slot is free again.
    const again = await book(slot, 'Otro Cliente');
    expect(again.status).toBe(201);
  });

  it('reschedules through the link and invalidates the old link', async () => {
    const av = await request(app)
      .get(`/api/public/b/${slug}/availability`)
      .query({ servicioId, barberId, date });
    const [first, second] = [av.body.slots[14].startsAt, av.body.slots[20].startsAt] as string[];

    const res = await book(first!, 'Cliente Cambia');
    const moved = await request(app)
      .post(`/api/public/bookings/${res.body.token}/reschedule`)
      .send({ startsAt: second });
    expect(moved.status).toBe(200);

    expect((await request(app).get(`/api/public/bookings/${res.body.token}`)).status).toBe(404);
    const fresh = await request(app).get(`/api/public/bookings/${moved.body.token}`);
    expect(new Date(fresh.body.booking.startsAt).toISOString()).toBe(second);
  });

  it('blocks client changes inside the cancellation window', async () => {
    const res = await book(
      (
        await request(app)
          .get(`/api/public/b/${slug}/availability`)
          .query({ servicioId, barberId, date })
      ).body.slots[24].startsAt,
      'Cliente Tarde',
    );
    // Policy larger than the time left until the appointment.
    await prisma.barberia.update({ where: { slug }, data: { cancellationHours: 24 * 30 } });
    const cancel = await request(app).post(`/api/public/bookings/${res.body.token}/cancel`);
    expect(cancel.status).toBe(409);
    expect(cancel.body.error.code).toBe('POLICY');
    await prisma.barberia.update({ where: { slug }, data: { cancellationHours: 2 } });
  });

  it('a forged or tampered link is rejected', async () => {
    expect((await request(app).get('/api/public/bookings/no-es-un-token')).status).toBe(404);
  });

  it('another barbería cannot touch this catalog or team', async () => {
    const other = await registerOwner(app);
    const edit = await other.agent
      .put(`/api/servicios/${servicioId}`)
      .send({ name: 'Hackeado', durationMin: 30, price: 1 });
    expect(edit.status).toBe(404);
    expect((await other.agent.put(`/api/team/${barberId}/horario`).send([])).status).toBe(404);
    expect((await other.agent.get('/api/servicios')).body.servicios).toHaveLength(0);
  });
});
