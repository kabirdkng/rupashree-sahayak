import { Inject, Injectable } from '@nestjs/common';
import {
  DOCUMENT_ITEMS,
  ENQUIRY_POINTS,
  authoredRejectionLetter,
  authoredReturnSlip,
  evaluateApplication,
  hardFailures,
  transition,
  type DecisionAction,
} from '@rupashree/shared';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { insertEvent } from '../db/events';
import { DbService, type SessionUser } from '../db/db.service';
import { badRequest, conflict, forbidden, notFound } from '../http';
import { ApplicationsService } from './applications.service';
import { personFromRow, type AppRow } from './present';

const pointIds = ENQUIRY_POINTS.map((point) => point.id) as [string, ...string[]];

export const actSchema = z.object({
  action: z.enum([
    'ACCEPT',
    'RETURN',
    'SANCTION',
    'REJECT',
    'RETURN_TO_ENQUIRY',
    'SEND_FOR_PAYMENT',
    'MARK_PAID',
  ]),
  version: z.number().int().positive(),
  reasonIds: z.array(z.string()).optional(),
  note: z.string().trim().max(1000).optional(),
  letterTextBn: z.string().trim().max(2000).optional(),
  override: z.boolean().optional(),
  suggestionId: z.string().uuid().optional(),
  suggestionOutcome: z.enum(['ACCEPTED', 'EDITED', 'IGNORED']).optional(),
  documents: z.record(z.boolean()).optional(),
});

export const assignSchema = z.object({
  version: z.number().int().positive(),
  enquiryOfficerId: z.string().uuid(),
});

export const enquirySchema = z.object({
  version: z.number().int().positive(),
  gpSecretaryName: z.string().trim().min(2).max(80),
  notesText: z.string().max(4000).optional(),
  recommend: z.boolean(),
  clientIdempotencyKey: z.string().uuid(),
  suggestionId: z.string().uuid().optional(),
  suggestionOutcome: z.enum(['ACCEPTED', 'EDITED', 'IGNORED']).optional(),
  answers: z.array(z.object({
    point: z.enum(pointIds),
    value: z.enum(['TRUE', 'FALSE']),
    source: z.enum(['HUMAN', 'AI_ACCEPTED', 'AI_EDITED']),
  })).length(ENQUIRY_POINTS.length),
  witnesses: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    address: z.string().trim().min(1).max(160),
    phone: z.string().trim().regex(/^[0-9+\-\s]{8,15}$/),
    supports: z.boolean(),
  })).length(5),
});

@Injectable()
export class WorkflowService {
  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(ApplicationsService) private readonly applications: ApplicationsService,
  ) {}

  async act(user: SessionUser, id: string, body: z.infer<typeof actSchema>) {
    await this.db.asUser(user, async (client) => {
      const row = await lockApplication(client, id);
      if (!row) notFound();
      if (row.version !== body.version) conflict('এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।');
      const result = transition(row.state, body.action as DecisionAction, user.role);
      if (!result.ok && result.reason === 'forbidden_role') forbidden();
      if (!result.ok) conflict('এই আবেদনটা এখন এই ধাপে নেই। পাতাটা আবার খুলুন।');

      if (body.documents && (body.action === 'ACCEPT' || body.action === 'RETURN')) {
        const documents: Record<string, boolean> = {};
        for (const item of DOCUMENT_ITEMS) documents[item.id] = body.documents[item.id] === true;
        await client.query(`UPDATE applications SET documents = $2::jsonb WHERE id = $1`, [id, JSON.stringify(documents)]);
        row.documents = documents;
      }

      const rules = evaluateRow(row);
      const failures = hardFailures(rules);
      let letter: string | null = body.letterTextBn?.trim() || null;
      const reasonIds = body.reasonIds ?? [];

      if (body.action === 'ACCEPT' && failures.length && (!body.override || (body.note ?? '').length < 3)) {
        badRequest('কিছু শর্ত মিলছে না। তবু নিতে চাইলে কারণ লিখে নিশ্চিত করুন।');
      }
      if (body.action === 'RETURN' && reasonIds.length === 0) {
        badRequest('ফেরত দিতে অন্তত একটা কারণ লাগবে।');
      }
      if (body.action === 'RETURN') {
        letter = letter || authoredReturnSlip(reasonIds).textBn;
      }
      if (body.action === 'RETURN_TO_ENQUIRY' && (body.note ?? '').length < 3) {
        badRequest('এনকোয়ারিতে কী আবার দেখতে হবে, সেটা লিখুন।');
      }
      if (body.action === 'REJECT' && !letter && (body.note ?? '').length < 3) {
        badRequest('নামঞ্জুরের কারণ লিখুন। আবেদনকারীকে সেটা জানাতে হবে।');
      }
      if (body.action === 'REJECT') {
        letter = letter || authoredRejectionLetter({
          applicantName: row.applicant_name,
          applicationNo: row.application_no,
          reason: body.note || reasonIds.join(', '),
          blockNameBn: row.block_name_bn || 'ব্লক',
        });
      }
      if (body.action === 'SANCTION') {
        const report = await latestReport(client, id);
        const risky = failures.length > 0 || report?.recommend === false;
        if (risky && (body.note ?? '').length < 3) {
          badRequest('ফাইলে আপত্তি আছে। তবু অনুমোদন করলে কারণ লিখুন।');
        }
      }

      await client.query(
        `INSERT INTO decisions (application_id, step, action, reasons, letter_text_bn, note, decided_by)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)`,
        [id, row.state, body.action, JSON.stringify({ ids: reasonIds }), letter, body.note ?? null, user.id],
      );
      const updated = await client.query(
        `UPDATE applications SET state = $1, version = version + 1 WHERE id = $2 AND version = $3`,
        [result.to, id, body.version],
      );
      if (!updated.rowCount) conflict('এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।');
      await insertEvent(client, {
        applicationId: id,
        actorId: user.id,
        type: body.action,
        fromState: row.state,
        toState: result.to,
        payload: { reasonIds, note: body.note ?? null, letterTextBn: letter, override: Boolean(body.override) },
      });
      await markSuggestion(client, id, user.id, body.suggestionId, body.suggestionOutcome);
    });
    return this.applications.get(user, id);
  }

  async assign(user: SessionUser, id: string, body: z.infer<typeof assignSchema>) {
    await this.db.asUser(user, async (client) => {
      const row = await lockApplication(client, id);
      if (!row) notFound();
      if (row.version !== body.version) conflict('এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।');
      const result = transition(row.state, 'ASSIGN', user.role);
      if (!result.ok && result.reason === 'forbidden_role') forbidden();
      if (!result.ok) conflict('অফিসার তখনই দেওয়া যায়, যখন আবেদন গৃহীত হয়েছে।');
      const officer = await client.query(
        `SELECT id, role, name_bn FROM users WHERE id = $1`,
        [body.enquiryOfficerId],
      );
      if (!officer.rows[0] || officer.rows[0].role !== 'ENQUIRY_OFFICER') {
        badRequest('এই ব্লকের এনকোয়ারি অফিসার বেছে নিন।');
      }
      const updated = await client.query(
        `UPDATE applications SET state = 'ENQUIRY', assigned_eo_id = $1, version = version + 1
         WHERE id = $2 AND version = $3`,
        [body.enquiryOfficerId, id, body.version],
      );
      if (!updated.rowCount) conflict('এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।');
      await insertEvent(client, {
        applicationId: id,
        actorId: user.id,
        type: 'ASSIGN',
        fromState: row.state,
        toState: 'ENQUIRY',
        payload: { enquiryOfficerId: body.enquiryOfficerId, enquiryOfficerNameBn: officer.rows[0].name_bn },
      });
    });
    return this.applications.get(user, id);
  }

  async submitEnquiry(user: SessionUser, id: string, body: z.infer<typeof enquirySchema>) {
    const seen = new Set(body.answers.map((answer) => answer.point));
    if (seen.size !== ENQUIRY_POINTS.length) badRequest('এনকোয়ারির সব কথা হ্যাঁ বা না করে দিন।');
    if (body.recommend && body.answers.some((answer) => answer.value === 'FALSE')) {
      badRequest('যে উত্তর না, সেখানে অনুমোদনের সুপারিশ করা যায় না।');
    }
    await this.db.asUser(user, async (client) => {
      const existing = await client.query(
        `SELECT application_id FROM enquiry_reports WHERE client_idempotency_key = $1`,
        [body.clientIdempotencyKey],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].application_id !== id) badRequest('এই চাবিটা অন্য আবেদনে লাগানো আছে।');
        return;
      }
      const row = await lockApplication(client, id);
      if (!row) notFound();
      if (row.version !== body.version) conflict('এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।');
      if (user.role !== 'ADMIN' && row.assigned_eo_id !== user.id) forbidden('এই এনকোয়ারি আপনার নামে নয়।');
      const result = transition(row.state, 'SUBMIT_ENQUIRY', user.role);
      if (!result.ok && result.reason === 'forbidden_role') forbidden();
      if (!result.ok) conflict('এনকোয়ারি রিপোর্ট এখন জমা দেওয়া যাবে না।');
      try {
        await client.query(
          `INSERT INTO enquiry_reports (
            application_id, eo_id, gp_secretary_name, answers, witnesses, notes_text, recommend, client_idempotency_key
          ) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8)`,
          [
            id, user.id, body.gpSecretaryName, JSON.stringify(body.answers), JSON.stringify(body.witnesses),
            body.notesText ?? '', body.recommend, body.clientIdempotencyKey,
          ],
        );
      } catch (error) {
        if ((error as { code?: string }).code === '23505') return;
        throw error;
      }
      const updated = await client.query(
        `UPDATE applications SET state = 'AWAITING_SANCTION', enquiry_draft = NULL, version = version + 1
         WHERE id = $1 AND version = $2`,
        [id, body.version],
      );
      if (!updated.rowCount) conflict('এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।');
      await insertEvent(client, {
        applicationId: id,
        actorId: user.id,
        type: 'SUBMIT_ENQUIRY',
        fromState: 'ENQUIRY',
        toState: 'AWAITING_SANCTION',
        payload: { recommend: body.recommend, witnesses: body.witnesses.length },
      });
      await markSuggestion(client, id, user.id, body.suggestionId, body.suggestionOutcome);
    });
    return this.applications.get(user, id);
  }
}

async function lockApplication(client: PoolClient, id: string): Promise<(AppRow & { block_name_bn?: string }) | null> {
  const result = await client.query(
    `SELECT a.*, b.name_bn AS block_name_bn
     FROM applications a
     JOIN blocks b ON b.id = a.block_id
     WHERE a.id = $1
     FOR UPDATE OF a`,
    [id],
  );
  return (result.rows[0] as AppRow & { block_name_bn?: string }) ?? null;
}

function evaluateRow(row: AppRow) {
  return evaluateApplication(personFromRow(row));
}

async function latestReport(client: PoolClient, id: string): Promise<{ recommend: boolean } | null> {
  const result = await client.query(
    `SELECT recommend FROM enquiry_reports WHERE application_id = $1 ORDER BY submitted_at DESC LIMIT 1`,
    [id],
  );
  return result.rows[0] ?? null;
}

async function markSuggestion(
  client: PoolClient,
  applicationId: string,
  actorId: string,
  suggestionId?: string,
  outcome?: string,
) {
  if (!suggestionId || !outcome) return;
  const updated = await client.query(
    `UPDATE ai_suggestions SET outcome = $1 WHERE id = $2 AND application_id = $3 RETURNING kind`,
    [outcome, suggestionId, applicationId],
  );
  if (!updated.rows[0]) return;
  await insertEvent(client, {
    applicationId,
    actorId,
    type: 'AI_OUTCOME',
    payload: { suggestionId, outcome, kind: updated.rows[0].kind },
  });
}
