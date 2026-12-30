import { createApp } from './app.js';
import { checkDatabase, pool } from './config/db.js';
import { env } from './config/env.js';

import { googleOptions } from './modules/auth/google.js';

const app = createApp(checkDatabase, {db:pool,secureCookies:env.production,allowedOrigins:env.allowedOrigins,nfcKeys:env.nfcKeys,google:env.googleClientId?googleOptions(env.googleClientId):undefined});
const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`API escuchando en el puerto ${env.port}.`);
});

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => {
    try { await pool.end(); }
    catch { process.exitCode = 1; }
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
