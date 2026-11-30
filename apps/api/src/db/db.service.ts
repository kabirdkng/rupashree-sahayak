import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { Role } from '@rupashree/shared';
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
