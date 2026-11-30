import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DOCUMENT_ITEMS, addDaysISO, todayISO } from '@rupashree/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { migrate } from '../src/db/migrate';
import { makePool } from '../src/db/pool';
import { seed } from '../src/db/seed';

let app: INestApplication;
let receiver: string;
let gpId: string;

beforeAll(async () => {
  await migrate();
  await seed();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
  receiver = await login('receiver', 'Receive#2026');
  const meta = await request(app.getHttpServer())
    .get('/meta')
    .set('Authorization', `Bearer ${receiver}`);
  gpId = meta.body.gps[0].id;
});

afterAll(async () => {
  await app.close();
});

describe('application date validation', () => {
  it('rejects 29 February 2026 with 400 and writes no row', async () => {
    const pool = makePool(process.env.DATABASE_ADMIN_URL as string);
    const before = await countApplications(pool);
    const res = await request(app.getHttpServer())
      .post('/applications')
      .set('Authorization', `Bearer ${receiver}`)
      .send({ ...validPayload(), receivedOn: '2026-02-29' });
    expect(res.status).toBe(400);
    expect(res.body.messageBn).toBeTruthy();
    expect(await countApplications(pool)).toBe(before);
    await pool.end();
  });
});

async function login(username: string, password: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ username, password });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

async function countApplications(pool: ReturnType<typeof makePool>): Promise<number> {
  const result = await pool.query(`SELECT COUNT(*)::int AS count FROM applications`);
  return result.rows[0].count as number;
}

function validPayload() {
  const today = todayISO();
  const marriageDate = addDaysISO(today, 45);
  const documents: Record<string, boolean> = {};
  for (const item of DOCUMENT_ITEMS) documents[item.id] = true;
  const [year] = marriageDate.split('-').map(Number);
  return {
    gpId,
    applicantName: 'তারিখ পরীক্ষা খাতুন',
    applicantDob: `${year - 22}-${marriageDate.slice(5)}`,
    groomName: 'তারিখ পরীক্ষা দাস',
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
  };
}
