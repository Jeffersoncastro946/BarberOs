import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './env';
import { errorHandler, notFoundHandler } from './middleware/error';
import { requireJsonForMutations } from './middleware/csrf';
import { globalLimiter } from './middleware/rateLimits';
import { requireAuth } from './middleware/auth';
import { authRouter } from './modules/auth/auth.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { publicRouter } from './modules/public/public.routes';
import { productosRouter, serviciosRouter } from './modules/catalog/catalog.routes';
import { teamRouter } from './modules/team/team.routes';
import { agendaRouter } from './modules/agenda/agenda.routes';
import { clientesRouter } from './modules/clientes/clientes.routes';
import { ventasRouter } from './modules/sales/sales.routes';
import { cajaRouter } from './modules/caja/caja.routes';
import { gastosRouter } from './modules/gastos/gastos.routes';
import { comisionesRouter } from './modules/commissions/commissions.routes';
import { reportsRouter } from './modules/reports/reports.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(globalLimiter);
  app.use(requireJsonForMutations);

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);

  // Everything below is tenant-scoped: requireAuth sets req.auth.barberiaId from the session.
  app.use('/api', requireAuth);
  app.use('/api/settings', settingsRouter);
  app.use('/api/servicios', serviciosRouter);
  app.use('/api/productos', productosRouter);
  app.use('/api/team', teamRouter);
  app.use('/api/agenda', agendaRouter);
  app.use('/api/clientes', clientesRouter);
  app.use('/api/ventas', ventasRouter);
  app.use('/api/caja', cajaRouter);
  app.use('/api/gastos', gastosRouter);
  app.use('/api/comisiones', comisionesRouter);
  app.use('/api/reportes', reportsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
