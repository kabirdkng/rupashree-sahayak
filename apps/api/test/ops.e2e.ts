import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { migrate } from '../src/db/migrate';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let app: INestApplication;

beforeAll(async () => {
  await migrate();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app.close();
});

type LogLine = {
  timestamp: string;
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
};

function jsonLogLines(entries: string[]): LogLine[] {
  const lines: LogLine[] = [];
  for (const entry of entries) {
    try {
      const parsed = JSON.parse(entry) as Partial<LogLine>;
      if (typeof parsed.requestId === 'string' && typeof parsed.path === 'string') {
        lines.push(parsed as LogLine);
      }
    } catch {
      // Nest startup logs are not JSON; ignore them.
    }
  }
  return lines;
}

describe('ops readiness', () => {
  it('reports ready when the app pool can run SELECT 1', async () => {
    const res = await request(app.getHttpServer()).get('/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ready: true });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('keeps /health as liveness', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('sets a request id and echoes a supplied id', async () => {
    const generated = await request(app.getHttpServer()).get('/ready');
    expect(generated.headers['x-request-id']).toMatch(UUID);

    const supplied = '3f0a2b1c-4d5e-4f6a-8b7c-9d0e1f2a3b4c';
    const echoed = await request(app.getHttpServer()).get('/health').set('x-request-id', supplied);
    expect(echoed.headers['x-request-id']).toBe(supplied);
  });

  it('logs one JSON line with no query, cookie, authorization, or body data', async () => {
    const entries: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      entries.push(args.map((value) => String(value)).join(' '));
    });
    try {
      await request(app.getHttpServer())
        .get('/applications?applicant=Asha&phone=9999999999')
        .set('Authorization', 'Bearer secret-token')
        .set('Cookie', 'rupashree_session=secret-cookie')
        .send({ aadhaar: '123412341234' });
      // `finish` fires after the response is handed to the socket; give it one turn.
      await new Promise((resolve) => setTimeout(resolve, 25));
    } finally {
      spy.mockRestore();
    }

    const lines = jsonLogLines(entries);
    expect(lines.length).toBeGreaterThan(0);
    const line = lines.find((entry) => entry.path === '/applications');
    expect(line).toBeTruthy();
    expect(line).toMatchObject({
      method: 'GET',
      path: '/applications',
      status: 401,
    });
    expect(typeof line?.durationMs).toBe('number');
    expect(typeof line?.timestamp).toBe('string');

    const serialized = JSON.stringify(line);
    expect(serialized).not.toContain('?');
    expect(serialized).not.toContain('Asha');
    expect(serialized).not.toContain('9999999999');
    expect(serialized).not.toContain('secret-token');
    expect(serialized).not.toContain('secret-cookie');
    expect(serialized).not.toContain('123412341234');
    expect(line).not.toHaveProperty('authorization');
    expect(line).not.toHaveProperty('cookie');
    expect(line).not.toHaveProperty('body');
  });
});
