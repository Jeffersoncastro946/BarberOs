import { Router } from 'express';
import { updateSettingsSchema } from '@barberos/shared';
import { prisma } from '../../lib/prisma';
import { ah } from '../../lib/asyncHandler';
import { conflict } from '../../lib/errors';
import { getAuth, requireRole } from '../../middleware/auth';

export const settingsRouter = Router();

settingsRouter.use(requireRole('OWNER'));

const SETTINGS_SELECT = {
  id: true,
  name: true,
  slug: true,
  phone: true,
  email: true,
  address: true,
  description: true,
  cancellationHours: true,
  openingHours: true,
  timezone: true,
  currency: true,
  plan: true,
  estadoSuscripcion: true,
  trialEndsAt: true,
} as const;

settingsRouter.get(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const settings = await prisma.barberia.findUniqueOrThrow({
      where: { id: barberiaId },
      select: SETTINGS_SELECT,
    });
    res.json({ settings });
  }),
);

settingsRouter.put(
  '/',
  ah(async (req, res) => {
    const { barberiaId } = getAuth(req);
    const input = updateSettingsSchema.parse(req.body);

    const slugOwner = await prisma.barberia.findUnique({
      where: { slug: input.slug },
      select: { id: true },
    });
    if (slugOwner && slugOwner.id !== barberiaId) {
      throw conflict('Ese enlace público ya está en uso', 'SLUG_TAKEN');
    }

    const settings = await prisma.barberia.update({
      where: { id: barberiaId },
      data: input,
      select: SETTINGS_SELECT,
    });
    res.json({ settings });
  }),
);
