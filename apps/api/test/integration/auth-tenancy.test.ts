import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { createBarber, hasTestDb, registerOwner } from './helpers';

const app = createApp();

describe.skipIf(!hasTestDb)('auth, multiempresa y RBAC', () => {
  afterAll(() => prisma.$disconnect());

  it('rejects unauthenticated access to tenant routes', async () => {
    const res = await request(app).get('/api/settings');
    expect(res.status).toBe(401);
  });

  it('logs in, reads /me, refreshes and logs out', async () => {
    const { agent, user } = await registerOwner(app);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('OWNER');
    expect(me.body.user.barberia.id).toBe(user.barberia.id);

    const refreshed = await agent.post('/api/auth/refresh');
    expect(refreshed.status).toBe(204);

    await agent.post('/api/auth/logout').expect(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('revokes every session when a rotated refresh token is reused', async () => {
    const { agent, cookies: original } = await registerOwner(app);

    // Rotate once with the agent, then replay the original (now revoked) refresh cookie.
    expect((await agent.post('/api/auth/refresh')).status).toBe(204);
    const replay = await request(app).post('/api/auth/refresh').set('Cookie', original);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_REUSED');

    const afterTheft = await agent.post('/api/auth/refresh');
    expect(afterTheft.status).toBe(401);
  });

  it('rejects bad credentials with a generic message', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nadie@test.hn', password: 'cualquier-cosa' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('barbería A only ever sees and edits its own settings', async () => {
    const a = await registerOwner(app);
    const b = await registerOwner(app);

    const readA = await a.agent.get('/api/settings');
    expect(readA.body.settings.id).toBe(a.user.barberia.id);

    // Even if A sends B's id in the body, the session decides the tenant.
    const payload = {
      ...readA.body.settings,
      id: b.user.barberia.id,
      barberiaId: b.user.barberia.id,
      name: 'Renombrada por A',
    };
    const write = await a.agent.put('/api/settings').send(stripReadOnly(payload));
    expect(write.status).toBe(200);
    expect(write.body.settings.id).toBe(a.user.barberia.id);

    const readB = await b.agent.get('/api/settings');
    expect(readB.body.settings.name).not.toBe('Renombrada por A');
  });

  it('A cannot take B’s public slug', async () => {
    const a = await registerOwner(app);
    const b = await registerOwner(app);
    const settings = (await a.agent.get('/api/settings')).body.settings;
    const res = await a.agent
      .put('/api/settings')
      .send(stripReadOnly({ ...settings, slug: b.user.barberia.slug }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SLUG_TAKEN');
  });

  it('a BARBER cannot reach OWNER routes', async () => {
    const owner = await registerOwner(app);
    const barber = await createBarber(app, owner.user.barberia.id);

    expect((await barber.agent.get('/api/settings')).status).toBe(403);
    expect((await barber.agent.put('/api/settings').send({ name: 'x' })).status).toBe(403);
  });

  it('a deactivated barber loses access immediately', async () => {
    const owner = await registerOwner(app);
    const barber = await createBarber(app, owner.user.barberia.id);
    expect((await barber.agent.get('/api/auth/me')).status).toBe(200);

    await prisma.membresia.update({ where: { id: barber.membresia.id }, data: { active: false } });
    expect((await barber.agent.get('/api/auth/me')).status).toBe(401);
  });
});

/** The PUT schema only accepts editable fields. */
function stripReadOnly(s: Record<string, unknown>) {
  const { name, slug, phone, email, address, description, cancellationHours, openingHours } = s;
  return { name, slug, phone, email, address, description, cancellationHours, openingHours };
}
