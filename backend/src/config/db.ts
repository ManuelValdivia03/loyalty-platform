import pg from 'pg';
import { env } from './env.js';

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 10,
  connectionTimeoutMillis: 3000,
  idleTimeoutMillis: 30000,
});

pool.on('error', () => console.error('Error inesperado en el pool de PostgreSQL.'));

export async function checkDatabase(): Promise<void> {
  await pool.query('SELECT 1');
}
