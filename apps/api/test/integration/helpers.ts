import crypto from 'node:crypto';
import request from 'supertest';
import type { Express } from 'express';
import { prisma } from '../../src/lib/prisma';
import { hashPassword } from '../../src/lib/password';

export const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

export const uid = () => crypto.randomBytes(4).toString('hex');

/** Registers a barbería through the real endpoint and returns a cookie-carrying agent. */
export async function registerOwner(app: Express) {
  const id = uid();
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    barberiaName: `Barbería ${id}`,
    slug: `test-${id}`,
    ownerName: `Dueño ${id}`,
    email: `owner-${id}@test.hn`,
    password: 'password-segura-1',
  });
  if (res.status !== 201)
    throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    agent,
    user: res.body.user as { barberia: { id: string; slug: string } },
    cookies: res.headers['set-cookie'] as unknown as string[],
  };
}

/** Creates a BARBER membership directly in the DB and logs in as that barber. */
export async function createBarber(app: Express, barberiaId: string) {
  const id = uid();
  const email = `barber-${id}@test.hn`;
  const usuario = await prisma.usuario.create({
    data: { email, name: `Barbero ${id}`, passwordHash: await hashPassword('password-segura-1') },
  });
  const membresia = await prisma.membresia.create({
    data: { barberiaId, usuarioId: usuario.id, role: 'BARBER' },
  });
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: 'password-segura-1' });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return { agent, membresia };
}
