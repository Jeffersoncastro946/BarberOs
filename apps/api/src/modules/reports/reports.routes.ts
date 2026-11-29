import { Router } from 'express';
import { rangeQuerySchema } from '@barberos/shared';
import { ah } from '../../lib/asyncHandler';
import { badRequest } from '../../lib/errors';
import { addDaysYmd } from '../../lib/time';
import { getAuth, requireRole } from '../../middleware/auth';
import { dashboard, periodReport } from './reports.service';

export const reportsRouter = Router();
reportsRouter.use(requireRole('OWNER'));

const MAX_DAYS = 366;

reportsRouter.get(
  '/dashboard',
  ah(async (req, res) => {
    res.json(await dashboard(getAuth(req).barberiaId));
  }),
);

reportsRouter.get(
  '/',
  ah(async (req, res) => {
    const { from, to } = rangeQuerySchema.parse(req.query);
    if (from > to) throw badRequest('La fecha inicial va después de la final');
    if (addDaysYmd(from, MAX_DAYS) < to) throw badRequest('El periodo máximo es de un año');
    res.json(await periodReport(getAuth(req).barberiaId, from, to));
  }),
);
