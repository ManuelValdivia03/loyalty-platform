import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { authRouters, type AuthOptions } from './modules/auth/auth.routes.js';
import { businessRouter } from './modules/businesses/business.routes.js';
import { loyaltyRouters } from './modules/loyalty/loyalty.routes.js';
import {nfcRouters} from './modules/nfc/nfc.routes.js';
import { healthRouter } from './modules/health/health.routes.js';

export function createApp(checkDatabase: () => Promise<void>, authOptions?: AuthOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/health', healthRouter(checkDatabase));
  if (authOptions) {
    const {auth,permissions,guards} = authRouters(authOptions);
    app.use('/api/auth',auth);
    app.use('/api/businesses',permissions);
    const {merchant,customer}=loyaltyRouters(authOptions.db,guards,!authOptions.secureCookies);
    app.use('/api/businesses',merchant);
    app.use('/api/businesses',businessRouter(authOptions.db,guards));
    app.use('/api/public',customer);
    const nfc=nfcRouters(authOptions.db,guards,authOptions.secureCookies,authOptions.nfcKeys);
    app.use('/api/businesses',nfc.merchant);
    app.use('/api/public',nfc.customer);
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada.' });
  });

  const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = err.status === 400 || err.status === 413 ? err.status : 500;
    res.status(status).json({ error: status === 500 ? 'Error interno.' : 'Solicitud inválida.' });
  };
  app.use(handleError);
  return app;
}
