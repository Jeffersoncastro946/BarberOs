import type { Role } from '@prisma/client';
import type { LoginInput, RegisterInput, SessionUser } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { conflict, unauthorized } from '../../lib/errors';
import { getDummyHash, hashPassword, verifyPassword } from '../../lib/password';
import {
  REFRESH_TTL_SEC,
  hashRefreshToken,
  newRefreshToken,
  signAccessToken,
} from '../../lib/tokens';

interface IssuedSession {
  accessToken: string;
  refreshToken: string;
}

type MembershipRef = { id: string; usuarioId: string; barberiaId: string; role: Role };

const DEFAULT_OPENING_HOURS = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  openMin: 9 * 60,
  closeMin: 19 * 60,
}));

/** Membership priority when a user belongs to several barberías: owner first, then oldest. */
const ROLE_PRIORITY: Record<Role, number> = { OWNER: 0, BARBER: 1, CLIENT: 2 };

export async function registerBarberia(input: RegisterInput): Promise<MembershipRef> {
  const [slugTaken, emailTaken] = await Promise.all([
    prisma.barberia.findUnique({ where: { slug: input.slug }, select: { id: true } }),
    prisma.usuario.findUnique({ where: { email: input.email }, select: { id: true } }),
  ]);
  if (slugTaken) throw conflict('Ese enlace público ya está en uso', 'SLUG_TAKEN');
  if (emailTaken) throw conflict('Ya existe una cuenta con ese correo', 'EMAIL_TAKEN');

  const passwordHash = await hashPassword(input.password);
  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  return prisma.$transaction(async (tx) => {
    const barberia = await tx.barberia.create({
      data: {
        name: input.barberiaName,
        slug: input.slug,
        phone: input.phone || null,
        email: input.email,
        openingHours: DEFAULT_OPENING_HOURS,
        trialEndsAt,
      },
    });
    const usuario = await tx.usuario.create({
      data: {
        email: input.email,
        name: input.ownerName,
        phone: input.phone || null,
        passwordHash,
      },
    });
    return tx.membresia.create({
      data: { barberiaId: barberia.id, usuarioId: usuario.id, role: 'OWNER' },
    });
  });
}

export async function login(input: LoginInput): Promise<MembershipRef> {
  const usuario = await prisma.usuario.findUnique({
    where: { email: input.email },
    include: {
      membresias: { where: { active: true, deletedAt: null }, orderBy: { createdAt: 'asc' } },
    },
  });

  if (!usuario) {
    await verifyPassword(await getDummyHash(), input.password);
    throw unauthorized('Correo o contraseña incorrectos', 'INVALID_CREDENTIALS');
  }
  const ok = await verifyPassword(usuario.passwordHash, input.password);
  if (!ok) throw unauthorized('Correo o contraseña incorrectos', 'INVALID_CREDENTIALS');

  const membership = [...usuario.membresias].sort(
    (a, b) => ROLE_PRIORITY[a.role] - ROLE_PRIORITY[b.role],
  )[0];
  if (!membership) throw unauthorized('Tu cuenta no tiene una barbería activa', 'NO_MEMBERSHIP');

  return membership;
}

export async function issueSession(
  membership: MembershipRef,
  userAgent?: string,
): Promise<IssuedSession> {
  const refreshToken = newRefreshToken();
  await prisma.refreshToken.create({
    data: {
      usuarioId: membership.usuarioId,
      barberiaId: membership.barberiaId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TTL_SEC * 1000),
      userAgent: userAgent?.slice(0, 255),
    },
  });
  return {
    refreshToken,
    accessToken: signAccessToken({
      sub: membership.usuarioId,
      bid: membership.barberiaId,
      mid: membership.id,
      role: membership.role,
    }),
  };
}

/**
 * Rotates a refresh token. Presenting an already-rotated token is treated as theft:
 * every session of that user is revoked.
 */
export async function rotateRefreshToken(
  presented: string,
  userAgent?: string,
): Promise<IssuedSession> {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(presented) },
  });
  if (!stored) throw unauthorized('Sesión no válida', 'INVALID_REFRESH');

  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { usuarioId: stored.usuarioId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw unauthorized('Sesión no válida', 'REFRESH_REUSED');
  }
  if (stored.expiresAt < new Date()) throw unauthorized('Sesión expirada', 'REFRESH_EXPIRED');

  const membership = await prisma.membresia.findFirst({
    where: {
      usuarioId: stored.usuarioId,
      barberiaId: stored.barberiaId,
      active: true,
      deletedAt: null,
    },
  });
  if (!membership) throw unauthorized('Tu acceso a esta barbería ya no está activo');

  // Revoke first so two parallel refreshes with the same token cannot both succeed.
  const revoked = await prisma.refreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count === 0) throw unauthorized('Sesión no válida', 'REFRESH_REUSED');

  const next = await issueSession(membership, userAgent);
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { replacedBy: hashRefreshToken(next.refreshToken) },
  });
  return next;
}

export async function revokeRefreshToken(presented: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(presented), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getSessionUser(membresiaId: string): Promise<SessionUser> {
  const m = await prisma.membresia.findUniqueOrThrow({
    where: { id: membresiaId },
    include: {
      usuario: { select: { id: true, name: true, email: true } },
      barberia: {
        select: { id: true, name: true, slug: true, plan: true, estadoSuscripcion: true },
      },
    },
  });
  return {
    id: m.usuario.id,
    name: m.displayName ?? m.usuario.name,
    email: m.usuario.email,
    role: m.role,
    membresiaId: m.id,
    barberia: m.barberia,
  };
}
