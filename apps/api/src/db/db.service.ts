import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { Role } from '@rupashree/shared';
import { assertRlsBoundary as assertRlsRoleBoundary } from '../runtime-config';
import { makePool } from './pool';

export type SessionUser = {
  id: string;
  username: string;
  role: Role;
  blockId: string;
  nameBn: string;
};

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly app: Pool;
  readonly admin: Pool;

  constructor() {
    const appUrl = process.env.DATABASE_URL;
    const adminUrl = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
    if (!appUrl || !adminUrl) throw new Error('DATABASE_URL is not set');
    this.app = makePool(appUrl);
    this.admin = makePool(adminUrl);
  }

  async onModuleDestroy(): Promise<void> {
    await this.app.end();
    if (this.admin !== this.app) await this.admin.end();
  }

  async assertRlsBoundary(): Promise<void> {
    const app = await this.app.query<{ role: string; rolsuper: boolean; rolbypassrls: boolean }>(
      'SELECT current_user AS role, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user',
    );
    const admin = await this.admin.query<{ role: string }>('SELECT current_user AS role');
    const appRow = app.rows[0];
    const adminRow = admin.rows[0];
    if (!appRow || !adminRow) {
      throw new Error('RLS check failed: could not read the current Postgres role from both pools');
    }
    try {
      assertRlsRoleBoundary({
        appRole: appRow.role,
        adminRole: adminRow.role,
        appSuperuser: appRow.rolsuper,
        appBypassRls: appRow.rolbypassrls,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${reason}. Set DATABASE_URL to the restricted "rupashree_app" role and DATABASE_ADMIN_URL to the table owner.`,
      );
    }
  }

  async asUser<T>(user: SessionUser, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.app.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.block_id', $2, true), set_config('app.role', $3, true)`,
        [user.id, user.blockId, user.role],
      );
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async asAdmin<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.admin.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
