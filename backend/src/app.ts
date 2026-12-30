import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { healthRouter } from './modules/health/health.routes.js';

export function createApp(checkDatabase: () => Promise<void>) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/health', healthRouter(checkDatabase));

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
