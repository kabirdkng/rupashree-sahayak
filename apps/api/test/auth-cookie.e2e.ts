import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.WEB_ORIGIN = 'http://localhost:3000';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';

const SAME_BANGLA_MESSAGE = 'আবার ঢুকতে হবে।';
const ALLOWED_ORIGIN = 'http://localhost:3000';
const BAD_ORIGIN = 'https://evil.example';

let app: INestApplication;
let sessionCookie = '';

function setCookies(headers: Record<string, unknown>): string[] {
  return (headers['set-cookie'] as string[] | undefined) ?? [];
}

function sessionCookieHeader(res: { headers: Record<string, unknown> }): string {
  const cookie = setCookies(res.headers).find((value) => value.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('login did not set the session cookie');
  return cookie.split(';')[0];
}

async function login(username = 'receiver', password = 'Receive#2026') {
  return request(app.getHttpServer()).post('/auth/login').send({ username, password });
}

beforeAll(async () => {
  await migrate();
  await seed();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
  sessionCookie = sessionCookieHeader(await login());
});

afterAll(async () => {
  await app.close();
});

describe('cookie session', () => {
  it('sets an HttpOnly, SameSite=Lax cookie on login and still returns a token', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.username).toBe('receiver');

    const cookie = setCookies(res.headers).find((value) => value.startsWith(`${SESSION_COOKIE}=`));
    expect(cookie).toBeDefined();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=43200');
    // Secure is production-only so the local HTTP harness can sign in.
    expect(cookie).not.toContain('Secure');
  });

  it('authenticates a GET from the cookie alone', async () => {
    const res = await request(app.getHttpServer()).get('/auth/me').set('Cookie', sessionCookie);
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('receiver');
  });

  it('still accepts the bearer token for CLI and tests', async () => {
    const token = (await login()).body.token as string;
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('receiver');
  });

  it('clears the cookie on logout and is safe without a session', async () => {
    const cleared = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', sessionCookie);
    expect(cleared.status).toBe(204);
    const cookie = setCookies(cleared.headers).find((value) =>
      value.startsWith(`${SESSION_COOKIE}=`),
    );
    expect(cookie).toBeDefined();
    expect(cookie).toContain('Max-Age=0');

    const anonymous = await request(app.getHttpServer()).post('/auth/logout');
    expect(anonymous.status).toBe(204);

    const replay = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=`);
    expect(replay.status).toBe(401);
    expect(replay.body.messageBn).toBe(SAME_BANGLA_MESSAGE);
  });

  it('rejects a tampered cookie with the same Bangla message as a missing one', async () => {
    const missing = await request(app.getHttpServer()).get('/auth/me');
    expect(missing.status).toBe(401);

    const tampered = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=not-a-real-jwt`);
    expect(tampered.status).toBe(401);
    expect(tampered.body.messageBn).toBe(SAME_BANGLA_MESSAGE);
    expect(tampered.body.messageBn).toBe(missing.body.messageBn);
  });

  it('rejects an expired cookie with the same Bangla message', async () => {
    const user = (await login()).body.user as {
      id: string;
      username: string;
      role: string;
      blockId: string;
      nameBn: string;
    };
    const expired = jwt.sign(user, process.env.JWT_SECRET as string, {
      expiresIn: -1,
      subject: user.id,
    });
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.messageBn).toBe(SAME_BANGLA_MESSAGE);
  });

  it('rejects a cookie-authenticated write from another origin', async () => {
    const res = await request(app.getHttpServer())
      .post('/applications')
      .set('Cookie', sessionCookie)
      .set('Origin', BAD_ORIGIN)
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.messageBn).toBe('অন্য সাইট থেকে এই কাজ করা যাবে না।');
  });

  it('allows a cookie-authenticated write from the configured origin', async () => {
    const res = await request(app.getHttpServer())
      .post('/applications')
      .set('Cookie', sessionCookie)
      .set('Origin', ALLOWED_ORIGIN)
      .send({});
    // The empty body fails validation; what matters is that the origin check let it through.
    expect(res.status).toBe(400);
  });

  it('does not apply the origin check to the bearer path', async () => {
    const token = (await login()).body.token as string;
    const res = await request(app.getHttpServer())
      .post('/applications')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', BAD_ORIGIN)
      .send({});
    expect(res.status).toBe(400);
  });
});
