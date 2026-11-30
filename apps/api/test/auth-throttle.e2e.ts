import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
// Pin the limiter so the test does not depend on a developer's .env overrides.
process.env.LOGIN_MAX_ATTEMPTS = '5';
process.env.LOGIN_WINDOW_MINUTES = '15';
process.env.LOGIN_LOCK_MINUTES = '15';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';

// DESTRUCTIVE: migrate and seed reset the configured database. Run against a disposable
// DB (for example rupashree_throttle_test), never the shared demo.
let app: INestApplication;

function login(username: string, password: string) {
  return request(app.getHttpServer()).post('/auth/login').send({ username, password });
}

beforeAll(async () => {
  await migrate();
  await seed();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app.close();
});

describe('login throttle', () => {
  it('returns a Bangla 429 with Retry-After after five bad passwords', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await login('throttle-target', 'wrong-password');
      expect(failed.status).toBe(401);
      expect(failed.body.messageBn).toContain('পাসওয়ার্ড');
    }

    const locked = await login('throttle-target', 'wrong-password');
    expect(locked.status).toBe(429);
    expect(locked.body.messageBn).toMatch(/[\u0980-\u09FF]/);
    expect(locked.body.messageBn).toContain('মিনিট');
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('clears the counter after a good login before the limit', async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const failed = await login('receiver', 'wrong-password');
      expect(failed.status).toBe(401);
    }

    const good = await login('receiver', 'Receive#2026');
    expect(good.status).toBe(200);
    expect(good.body.token).toBeTruthy();

    const afterReset = await login('receiver', 'wrong-password');
    expect(afterReset.status).toBe(401);

    const stillGood = await login('receiver', 'Receive#2026');
    expect(stillGood.status).toBe(200);
  });

  it('does not throttle a different username from the same client', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await login('someone-else', 'wrong-password');
    }
    const locked = await login('someone-else', 'wrong-password');
    expect(locked.status).toBe(429);

    const other = await login('bdo', 'Sanction#2026');
    expect(other.status).toBe(200);
    expect(other.body.user.role).toBe('SANCTIONING_OFFICER');
  });
});
