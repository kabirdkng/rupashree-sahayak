import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { DbService } from '../src/db/db.service';
import { migrate } from '../src/db/migrate';

let app: INestApplication;

beforeAll(async () => {
  // Migrate only; seed() wipes the database and these checks do not need applicant rows.
  await migrate();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app.close();
});

describe('API hardening', () => {
  it('marks an unauthenticated request as no-store', async () => {
    const res = await request(app.getHttpServer()).get('/applications');
    expect(res.status).toBe(401);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('serves a minimal no-store health response', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.ok).toBe(true);
  });

  it('confirms the app pool cannot bypass RLS', async () => {
    await expect(app.get(DbService).assertRlsBoundary()).resolves.toBeUndefined();
  });
});
