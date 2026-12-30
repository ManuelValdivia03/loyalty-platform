import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const migrationsDir = fileURLToPath(new URL('../../../database/migrations/', import.meta.url));

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(829941)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const applied = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations');
    const known = new Set(applied.rows.map(row => row.filename));
    const files = (await readdir(migrationsDir)).filter(f => /^\d+_.+\.sql$/.test(f)).sort();
    for (const file of files) {
      if (known.has(file)) continue;
      const sql = await readFile(new URL(file, new URL('../../../database/migrations/', import.meta.url)), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      console.log(`Preparada: ${file}`);
    }
    await client.query('COMMIT');
    console.log('Migraciones aplicadas correctamente.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

try {
  await migrate();
} catch (error) {
  console.error('No se pudieron aplicar las migraciones:', error instanceof Error ? error.message : 'error desconocido');
  process.exitCode = 1;
} finally {
  await pool.end();
}
