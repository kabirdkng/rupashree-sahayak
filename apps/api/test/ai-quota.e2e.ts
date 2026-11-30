import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SUGGESTION_DAILY_LIMIT = '1';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DOCUMENT_ITEMS, addDaysISO, todayISO } from '@rupashree/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { migrate } from '../src/db/migrate';
import { makePool } from '../src/db/pool';
import { seed } from '../src/db/seed';

type Detail = { id: string; version: number };

let app: INestApplication;
let receiver: string;
let bdo: string;
let receiverId: string;
let bdoId: string;
let gpId: string;

beforeAll(async () => {
  await migrate();
  await seed();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
  receiver = await login('receiver', 'Receive#2026');
  bdo = await login('bdo', 'Sanction#2026');
  receiverId = await meId(receiver);
  bdoId = await meId(bdo);
  const meta = await request(app.getHttpServer())
    .get('/meta')
    .set('Authorization', `Bearer ${receiver}`);
  gpId = meta.body.gps[0].id;
});

afterAll(async () => {
  await app.close();
});

describe('per-user daily suggestion quota', () => {
  it('allows one draft, reuses the same hash, then refuses a new draft in Bangla', async () => {
    const created = await createApplication(receiver);

    const first = await suggest(receiver, created.id, {
      kind: 'RETURN_SLIP',
      reasonIds: ['income_cert'],
    });
    expect(first.status).toBe(200);
    expect(first.body.status).toBe('ready');
    expect(first.body.suggestion.guardResult).toBe('FALLBACK');

    // The same redacted input is deduplicated before the quota check: it costs nothing.
    const replay = await suggest(receiver, created.id, {
      kind: 'RETURN_SLIP',
      reasonIds: ['income_cert'],
    });
    expect(replay.status).toBe(200);
    expect(replay.body.status).toBe('ready');
    expect(replay.body.suggestion.id).toBe(first.body.suggestion.id);

    const blocked = await suggest(receiver, created.id, { kind: 'CASE_SUMMARY' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.messageBn).toMatch(/[ঀ-৿]/);
    expect(blocked.body.messageBn).toContain('সীমা');

    const pool = makePool(process.env.DATABASE_ADMIN_URL as string);
    const count = await pool.query(
      `SELECT count(*)::int AS count FROM ai_suggestions WHERE requested_by = $1`,
      [receiverId],
    );
    await pool.end();
    expect(count.rows[0].count).toBe(1);
  });

  it('does not spend another user’s allowance', async () => {
    const created = await createApplication(receiver);
    const other = await suggest(bdo, created.id, { kind: 'CASE_SUMMARY' });
    expect(other.status).toBe(200);
    expect(other.body.status).toBe('ready');

    const pool = makePool(process.env.DATABASE_ADMIN_URL as string);
    const stored = await pool.query(`SELECT requested_by FROM ai_suggestions WHERE id = $1`, [
      other.body.suggestion.id,
    ]);
    await pool.end();
    expect(stored.rows[0].requested_by).toBe(bdoId);
  });

  it('records the requester, null model, and span timings on a fallback row', async () => {
    const pool = makePool(process.env.DATABASE_ADMIN_URL as string);
    const stored = await pool.query(
      `SELECT requested_by, model, usage, timings FROM ai_suggestions
       WHERE requested_by = $1 ORDER BY created_at LIMIT 1`,
      [receiverId],
    );
    await pool.end();
    expect(stored.rowCount).toBe(1);
    const row = stored.rows[0];
    expect(row.requested_by).toBe(receiverId);
    expect(row.model).toBeNull();
    expect(row.usage).toBeNull();
    expect(row.timings).toEqual({
      facts_ms: expect.any(Number),
      model_ms: expect.any(Number),
      guard_ms: expect.any(Number),
      total_ms: expect.any(Number),
    });
    expect(row.timings.total_ms).toBeGreaterThanOrEqual(0);
  });
});

async function login(username: string, password: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ username, password });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

async function meId(token: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .get('/auth/me')
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.id as string;
}

function suggest(token: string, applicationId: string, body: Record<string, unknown>) {
  return request(app.getHttpServer())
    .post(`/applications/${applicationId}/suggestions`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}

async function createApplication(token: string): Promise<Detail> {
  const today = todayISO();
  const marriageDate = addDaysISO(today, 45);
  const documents: Record<string, boolean> = {};
  for (const item of DOCUMENT_ITEMS) documents[item.id] = true;
  const [year] = marriageDate.split('-').map(Number);
  const res = await request(app.getHttpServer())
    .post('/applications')
    .set('Authorization', `Bearer ${token}`)
    .send({
      gpId,
      applicantName: 'সীমা খাতুন',
      applicantDob: `${year - 22}-${marriageDate.slice(5)}`,
      groomName: 'সুমন দাস',
      groomDob: `${year - 26}-${marriageDate.slice(5)}`,
      familyIncome: 90_000,
      marriageDate,
      receivedOn: today,
      villageBn: 'টেস্টপাড়া',
      bankLast4: '4242',
      ifsc: 'SBIN0004581',
      bankInOwnName: true,
      bornInWb: true,
      residentYears: null,
      parentsPermanentResident: false,
      unmarriedDeclared: true,
      firstMarriageDeclared: true,
      documents,
    });
  expect(res.status).toBe(201);
  return res.body as Detail;
}
