import fs from 'fs';
import path from 'path';
import { loadEnv } from '../env';
import { makePool } from './pool';

loadEnv();

function sqlDir(): string {
  const candidates = [
    path.resolve(__dirname, '../sql'),
    path.resolve(__dirname, '../../src/sql'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Cannot find the sql directory');
  return found;
}

export async function migrate(): Promise<void> {
  const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_ADMIN_URL is not set');
  const pool = makePool(connectionString);
  const client = await pool.connect();
  try {
    const appPassword = process.env.APP_DB_PASSWORD;
    if (process.env.NODE_ENV === 'production' && !appPassword) {
      throw new Error('APP_DB_PASSWORD is required in production');
    }
    const existing = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'rupashree_app'`);
    if (!appPassword) {
      if (!existing.rowCount) throw new Error('APP_DB_PASSWORD is required to create the rupashree_app login');
    } else {
      const literal = appPassword.replace(/'/g, "''");
      if (existing.rowCount) {
        await client.query(`ALTER ROLE rupashree_app WITH LOGIN PASSWORD '${literal}'`);
      } else {
        await client.query(`CREATE ROLE rupashree_app LOGIN PASSWORD '${literal}' NOSUPERUSER NOBYPASSRLS`);
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/permission denied|must be superuser/i.test(message)) throw error;
    console.warn('Could not create rupashree_app. Create that login yourself if it is missing.');
  }
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const dir = sqlDir();
    const files = fs.readdirSync(dir).filter((file) => file.endsWith('.sql')).sort();
    for (const file of files) {
      const applied = await client.query(`SELECT 1 FROM schema_migrations WHERE id = $1`, [file]);
      if (applied.rowCount) continue;
      await client.query('BEGIN');
      try {
        await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
        await client.query(`INSERT INTO schema_migrations (id) VALUES ($1)`, [file]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  migrate()
    .then(() => {
      console.log('Migrations applied.');
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
