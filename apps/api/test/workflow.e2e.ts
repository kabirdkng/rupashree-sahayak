import { loadEnv } from '../src/env';

loadEnv();
process.env.AI_QUEUE = 'inline';
process.env.AI_ENABLED = 'false';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  DOCUMENT_ITEMS,
  ENQUIRY_POINTS,
  addDaysISO,
  todayISO,
} from '@rupashree/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { migrate } from '../src/db/migrate';
import { makePool } from '../src/db/pool';
import { seed } from '../src/db/seed';

type Detail = {
  id: string;
  version: number;
  state: string;
  applicationNo: string;
  bankLast4: string | null;
  ifsc: string | null;
};

let app: INestApplication;
let receiver: string;
let enquiry: string;
let bdo: string;
let chakdaha: string;
let gpId: string;
let officerId: string;

beforeAll(async () => {
  await migrate();
  await seed();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
  receiver = await login('receiver', 'Receive#2026');
  enquiry = await login('enquiry', 'Enquiry#2026');
  bdo = await login('bdo', 'Sanction#2026');
  chakdaha = await login('chakdaha', 'Chakdaha#2026');
  const meta = await request(app.getHttpServer()).get('/meta').set('Authorization', `Bearer ${receiver}`);
  gpId = meta.body.gps[0].id;
  officerId = meta.body.officers[0].id;
});

afterAll(async () => {
  await app.close();
});

describe('logins and block isolation', () => {
  it('rejects a wrong password', async () => {
    const res = await request(app.getHttpServer()).post('/auth/login').send({ username: 'receiver', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.messageBn).toContain('পাসওয়ার্ড');
  });

  it('keeps Haringhata and Chakdaha from seeing each other', async () => {
    const home = await request(app.getHttpServer()).get('/applications').set('Authorization', `Bearer ${receiver}`);
    const other = await request(app.getHttpServer()).get('/applications').set('Authorization', `Bearer ${chakdaha}`);
    expect(home.status).toBe(200);
    expect(other.status).toBe(200);
    const homeNames = home.body.map((item: { applicantName: string }) => item.applicantName);
    const otherNames = other.body.map((item: { applicantName: string }) => item.applicantName);
    expect(homeNames).toContain('মৌসুমী বিশ্বাস');
    expect(homeNames).not.toContain('রেশমা বিবি');
    expect(otherNames).toEqual(['রেশমা বিবি']);
    const hidden = await request(app.getHttpServer())
      .get('/applications/22222222-2222-4222-8222-000000000001')
      .set('Authorization', `Bearer ${receiver}`);
    expect(hidden.status).toBe(404);
  });

  it('shows an enquiry officer only the files assigned to them', async () => {
    const res = await request(app.getHttpServer()).get('/applications?filter=all').set('Authorization', `Bearer ${enquiry}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body.every((item: { assignedEoId: string }) => item.assignedEoId === officerId)).toBe(true);
    expect(res.body.some((item: { state: string }) => item.state === 'RECEIVED')).toBe(false);
  });
});

describe('return, sanction, and reject', () => {
  it('returns an incomplete file and keeps the reason in the history', async () => {
    const created = await createApplication(receiver, { documents: { income_cert: false } });
    const returned = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'RETURN', version: created.version, reasonIds: ['income_cert'] });
    expect(returned.status).toBe(200);
    expect(returned.body.state).toBe('RETURNED_TO_APPLICANT');
    expect(returned.body.applicationNo).toMatch(/^\d{3}\/20/);
    const history = await request(app.getHttpServer())
      .get(`/applications/${created.id}/events`)
      .set('Authorization', `Bearer ${receiver}`);
    expect(history.status).toBe(200);
    const types = history.body.map((event: { type: string }) => event.type);
    expect(types).toEqual(['CREATED', 'RETURN']);
    expect(history.body[1].actorNameBn).toBe('রেখা সরকার');
    expect(history.body[1].payload.letterTextBn).toContain('আয়ের প্রমাণপত্র');
  });

  it('returns a clean file for a reason the rules did not catch', async () => {
    const created = await createApplication(receiver, {});
    const returned = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'RETURN', version: created.version, reasonIds: ['withdrawn'] });
    expect(returned.status).toBe(200);
    expect(returned.body.state).toBe('RETURNED_TO_APPLICANT');
    const history = await request(app.getHttpServer())
      .get(`/applications/${created.id}/events`)
      .set('Authorization', `Bearer ${receiver}`);
    expect(history.body[1].payload.letterTextBn).toContain('নিজে আবেদন ফেরত');
  });

  it('refuses to accept a failed file unless the officer writes why', async () => {
    const created = await createApplication(receiver, { income: 200_000 });
    const blocked = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'ACCEPT', version: created.version });
    expect(blocked.status).toBe(400);
    const accepted = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'ACCEPT', version: created.version, override: true, note: 'কাগজ পরে জমা দেবে, আজ নিলাম।' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.state).toBe('ACCEPTED');
  });

  it('walks a clean file from receipt to payment, including a return to enquiry', async () => {
    const created = await createApplication(receiver, {});
    const unseen = await request(app.getHttpServer()).get(`/applications/${created.id}`).set('Authorization', `Bearer ${enquiry}`);
    expect(unseen.status).toBe(404);

    const accepted = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'ACCEPT', version: created.version });
    expect(accepted.status).toBe(200);
    const assigned = await request(app.getHttpServer())
      .post(`/applications/${created.id}/assign`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ version: accepted.body.version, enquiryOfficerId: officerId });
    expect(assigned.status).toBe(200);
    expect(assigned.body.state).toBe('ENQUIRY');

    const report = await submitEnquiry(enquiry, created.id, assigned.body.version, true);
    expect(report.status).toBe(200);
    expect(report.body.state).toBe('AWAITING_SANCTION');

    const sentBack = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${bdo}`)
      .send({ action: 'RETURN_TO_ENQUIRY', version: report.body.version, note: 'সাক্ষীর ঠিকানা আরেকবার মিলিয়ে দেখুন।' });
    expect(sentBack.status).toBe(200);
    expect(sentBack.body.state).toBe('ENQUIRY');

    const again = await submitEnquiry(enquiry, created.id, sentBack.body.version, true);
    expect(again.status).toBe(200);

    const cannot = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'SANCTION', version: again.body.version });
    expect(cannot.status).toBe(403);

    const sanctioned = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${bdo}`)
      .send({ action: 'SANCTION', version: again.body.version });
    expect(sanctioned.status).toBe(200);
    expect(sanctioned.body.state).toBe('SANCTIONED');

    const sent = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${bdo}`)
      .send({ action: 'SEND_FOR_PAYMENT', version: sanctioned.body.version });
    expect(sent.body.state).toBe('SENT_FOR_PAYMENT');
    const paid = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${bdo}`)
      .send({ action: 'MARK_PAID', version: sent.body.version });
    expect(paid.status).toBe(200);
    expect(paid.body.state).toBe('PAID');

    const history = await request(app.getHttpServer())
      .get(`/applications/${created.id}/events`)
      .set('Authorization', `Bearer ${bdo}`);
    const types = history.body.map((event: { type: string; actorId: string | null }) => event.type);
    expect(types).toEqual([
      'CREATED',
      'ACCEPT',
      'ASSIGN',
      'SUBMIT_ENQUIRY',
      'RETURN_TO_ENQUIRY',
      'SUBMIT_ENQUIRY',
      'SANCTION',
      'SEND_FOR_PAYMENT',
      'MARK_PAID',
    ]);
    expect(history.body.every((event: { actorId: string | null }) => event.actorId)).toBe(true);
  });

  it('rejects a file and keeps the Bangla letter on the history', async () => {
    const created = await createApplication(receiver, {});
    const accepted = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ action: 'ACCEPT', version: created.version });
    const assigned = await request(app.getHttpServer())
      .post(`/applications/${created.id}/assign`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ version: accepted.body.version, enquiryOfficerId: officerId });
    const report = await submitEnquiry(enquiry, created.id, assigned.body.version, false);
    expect(report.status).toBe(200);
    const rejected = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${bdo}`)
      .send({
        action: 'REJECT',
        version: report.body.version,
        note: 'এনকোয়ারিতে আগের বিয়ের কথা উঠেছে।',
      });
    expect(rejected.status).toBe(200);
    expect(rejected.body.state).toBe('REJECTED');
    const history = await request(app.getHttpServer())
      .get(`/applications/${created.id}/events`)
      .set('Authorization', `Bearer ${bdo}`);
    const rejectEvent = history.body.find((event: { type: string }) => event.type === 'REJECT');
    expect(rejectEvent.payload.letterTextBn).toContain('মঞ্জুর হয়নি');
    expect(rejectEvent.actorNameBn).toBe('বিকাশ মণ্ডল');
  });

  it('does not let a state jump, and does not let history be rewritten', async () => {
    const created = await createApplication(receiver, {});
    const jump = await request(app.getHttpServer())
      .post(`/applications/${created.id}/decisions`)
      .set('Authorization', `Bearer ${bdo}`)
      .send({ action: 'SANCTION', version: created.version });
    expect(jump.status).toBe(409);
    const appPool = makePool(process.env.DATABASE_URL as string);
    await expect(appPool.query(`UPDATE application_events SET type = 'TAMPERED'`)).rejects.toThrow(/permission denied/);
    await expect(appPool.query(`UPDATE decisions SET note = 'x'`)).rejects.toThrow(/permission denied/);
    await expect(appPool.query(`DELETE FROM enquiry_reports`)).rejects.toThrow(/permission denied/);
    await appPool.end();
    const adminPool = makePool(process.env.DATABASE_ADMIN_URL as string);
    await expect(adminPool.query(`UPDATE application_events SET type = 'TAMPERED'`)).rejects.toThrow(/append-only/);
    await expect(adminPool.query(`UPDATE decisions SET note = 'x'`)).rejects.toThrow(/append-only/);
    await expect(adminPool.query(`UPDATE enquiry_reports SET notes_text = notes_text`)).rejects.toThrow(/append-only/);
    await adminPool.end();
  });

  it('issues a distinct number for eight receipts at once', async () => {
    const created = await Promise.all(Array.from({ length: 8 }, () => createApplication(receiver, {})));
    const numbers = created.map((item) => item.applicationNo);
    expect(new Set(numbers).size).toBe(8);
  });
});

describe('AI suggestions stay out of the decision', () => {
  it('stores a Bangla fallback and never the bank number', async () => {
    const created = await createApplication(receiver, {});
    expect(created.bankLast4).toBe('4242');
    const suggestion = await request(app.getHttpServer())
      .post(`/applications/${created.id}/suggestions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({ kind: 'RETURN_SLIP', reasonIds: ['income_cert', 'bank_passbook'] });
    expect(suggestion.status).toBe(200);
    expect(suggestion.body.status).toBe('ready');
    expect(suggestion.body.suggestion.guardResult).toBe('FALLBACK');
    expect(suggestion.body.suggestion.output.textBn).toContain('আয়ের প্রমাণপত্র');
    const after = await request(app.getHttpServer()).get(`/applications/${created.id}`).set('Authorization', `Bearer ${receiver}`);
    expect(after.body.state).toBe('RECEIVED');
    const pool = makePool(process.env.DATABASE_ADMIN_URL || (process.env.DATABASE_URL as string));
    const stored = await pool.query(`SELECT input_redacted FROM ai_suggestions WHERE id = $1`, [suggestion.body.suggestion.id]);
    const snapshot = JSON.stringify(stored.rows[0].input_redacted);
    expect(snapshot).not.toContain('4242');
    expect(snapshot).not.toContain('SBIN0004581');
    await pool.end();
    const history = await request(app.getHttpServer())
      .get(`/applications/${created.id}/events`)
      .set('Authorization', `Bearer ${receiver}`);
    const ai = history.body.find((event: { type: string }) => event.type === 'AI_SUGGESTION');
    expect(ai.actorId).toBeNull();
    expect(ai.payload.noteBn).toContain('খসড়া');
  });

  it('keeps spaced, dashed, and Bangla-digit numbers out of the model payload', async () => {
    const created = await createApplication(receiver, {});
    const suggestion = await request(app.getHttpServer())
      .post(`/applications/${created.id}/suggestions`)
      .set('Authorization', `Bearer ${receiver}`)
      .send({
        kind: 'ENQUIRY_STRUCTURE',
        notes: [
          'আধার 1234 5678 9012 এবং 1234.5678.9012 এবং ১২৩৪.৫৬৭৮.৯০১২।',
          'ফোন +91 98300 12345 এবং 98300.12345।',
          'অ্যাকাউন্ট 1234-567890-123456 এবং 1234.567890.123456 এবং 1234\u20135678\u20139012।',
          'ভোটার wbx1234567 এবং WBX 1234567 এবং W B X 1234567।',
          'পরিচয় WB/12/123/456789।',
          'লুকানো 12\u200B34\u200C56\u200D789012\uFEFF।',
          'UID 123456789012 এবং UID 1234 5678 9012 এবং VID 123456789012।',
          'Mob 9830012345 এবং Tel 98300 12345 এবং Acc 12345678901234 এবং SBI 123456789012।',
          '1234  5678  9012 এবং 98300  12345 এবং 1234 . 5678 . 9012।',
          '1234_5678_9012 এবং 1234,5678,9012 এবং 1234|5678|9012 এবং (98300) 12345।',
          'লাইন ১২৩৪\n৫৬৭৮\n৯০১২ এবং 98300\n12345 এবং WBX\n1234567।',
          'তারিখ 18.01.2027 এবং 2027-01-18 এবং সময় 10:30।',
        ].join(' '),
      });
    expect(suggestion.status).toBe(200);
    const pool = makePool(process.env.DATABASE_ADMIN_URL as string);
    const stored = await pool.query(`SELECT input_redacted::text AS payload FROM ai_suggestions WHERE id = $1`, [
      suggestion.body.suggestion.id,
    ]);
    await pool.end();
    const payload = stored.rows[0].payload as string;
    for (const secret of [
      '1234 5678 9012',
      '1234.5678.9012',
      '123456789012',
      '১২৩৪.৫৬৭৮.৯০১২',
      '+91 98300 12345',
      '98300.12345',
      '9830012345',
      '919830012345',
      '1234-567890-123456',
      '1234.567890.123456',
      '1234567890123456',
      '1234\u20135678\u20139012',
      'wbx1234567',
      'WBX 1234567',
      'WBX1234567',
      'WB/12/123/456789',
      'WB12123456789',
      '12\u200B34',
      'W B X 1234567',
      'UID 123456789012',
      'UID 1234 5678 9012',
      'VID 123456789012',
      'Mob 9830012345',
      'Tel 98300 12345',
      'Acc 12345678901234',
      'SBI 123456789012',
      '1234  5678  9012',
      '98300  12345',
      '1234 . 5678 . 9012',
      '1234_5678_9012',
      '1234,5678,9012',
      '1234|5678|9012',
      '(98300) 12345',
      '১২৩৪\n৫৬৭৮\n৯০১২',
      '98300\n12345',
      'WBX\n1234567',
      '98300',
      '১২৩৪',
      '1234567',
    ]) {
      expect(payload).not.toContain(secret);
    }
    expect(payload).toContain('18.01.2027');
    expect(payload).toContain('2027-01-18');
    expect(payload).toContain('10:30');
  });
});

async function login(username: string, password: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ username, password });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

async function createApplication(
  token: string,
  options: { income?: number; documents?: Record<string, boolean> },
): Promise<Detail> {
  const today = todayISO();
  const marriageDate = addDaysISO(today, 45);
  const documents: Record<string, boolean> = {};
  for (const item of DOCUMENT_ITEMS) documents[item.id] = true;
  Object.assign(documents, options.documents);
  const [year] = marriageDate.split('-').map(Number);
  const res = await request(app.getHttpServer())
    .post('/applications')
    .set('Authorization', `Bearer ${token}`)
    .send({
      gpId,
      applicantName: 'পরীক্ষা খাতুন',
      applicantDob: `${year - 22}-${marriageDate.slice(5)}`,
      groomName: 'পরীক্ষা দাস',
      groomDob: `${year - 26}-${marriageDate.slice(5)}`,
      familyIncome: options.income ?? 90_000,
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

async function submitEnquiry(token: string, id: string, version: number, recommend: boolean) {
  return request(app.getHttpServer())
    .post(`/applications/${id}/enquiry`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      version,
      gpSecretaryName: 'তপন মণ্ডল',
      notesText: recommend ? 'বাড়িতে গিয়ে দেখলাম সব মিলছে।' : 'প্রতিবেশী বললেন আগে একবার বিয়ে হয়েছিল।',
      recommend,
      clientIdempotencyKey: crypto.randomUUID(),
      answers: ENQUIRY_POINTS.map((point) => ({
        point: point.id,
        value: !recommend && point.id === 'first_marriage' ? 'FALSE' : 'TRUE',
        source: 'HUMAN',
      })),
      witnesses: [1, 2, 3, 4, 5].map((n) => ({
        name: `সাক্ষী ${n}`,
        address: 'একই গ্রাম',
        phone: `973300000${n}`,
        supports: recommend,
      })),
    });
}
