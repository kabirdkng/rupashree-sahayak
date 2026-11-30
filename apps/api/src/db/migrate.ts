import fs from 'fs';
import path from 'path';
import { loadEnv } from '../env';
import { makePool } from './pool';

loadEnv();

function sqlPath(): string {
  const candidates = [
    path.resolve(__dirname, '../sql/001_init.sql'),
    path.resolve(__dirname, '../../src/sql/001_init.sql'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Cannot find 001_init.sql');
  return found;
}

export async function migrate(): Promise<void> {
  const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_ADMIN_URL is not set');
  const pool = makePool(connectionString);
  const client = await pool.connect();
  try {
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rupashree_app') THEN
          CREATE ROLE rupashree_app LOGIN PASSWORD 'rupashree' NOSUPERUSER NOBYPASSRLS;
        END IF;
      END $$;
    `);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/permission denied|must be superuser/i.test(message)) throw error;
    console.warn('Could not create rupashree_app. Create that login yourself if it is missing.');
  }
  try {
    await client.query(fs.readFileSync(sqlPath(), 'utf8'));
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
