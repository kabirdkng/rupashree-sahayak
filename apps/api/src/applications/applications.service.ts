import { Inject, Injectable } from '@nestjs/common';
import {
  DOCUMENT_ITEMS,
  financialYear,
  formatReceiptNo,
  isOpenState,
  isRealISODate,
  todayISO,
  type AppState,
} from '@rupashree/shared';
import { z } from 'zod';
import { insertEvent } from '../db/events';
import { DbService, type SessionUser } from '../db/db.service';
import { badRequest, forbidden, notFound } from '../http';
import { buildDetail } from './detail';
import { presentListItem, type AppRow } from './present';

const dateField = z.string().refine(isRealISODate, 'সঠিক তারিখ নয়।');

export const createApplicationSchema = z.object({
  gpId: z.string().uuid(),
  applicantName: z.string().trim().min(2).max(80),
  applicantDob: dateField,
  groomName: z.string().trim().min(2).max(80),
  groomDob: dateField,
  familyIncome: z.number().int().nonnegative().max(10_000_000),
  marriageDate: dateField,
  receivedOn: dateField,
  villageBn: z.string().trim().min(1).max(80),
  bankLast4: z
    .string()
    .regex(/^\d{4}$/)
    .nullable()
    .optional(),
  ifsc: z.string().trim().max(11).nullable().optional(),
  bankInOwnName: z.boolean(),
  bornInWb: z.boolean(),
  residentYears: z.number().int().min(0).max(80).nullable().optional(),
  parentsPermanentResident: z.boolean(),
  unmarriedDeclared: z.boolean(),
  firstMarriageDeclared: z.boolean(),
  documents: z.record(z.boolean()).optional(),
});

const LIST_SQL = `
  SELECT a.*, g.name_bn AS gp_name_bn,
    (
      SELECT e.created_at FROM application_events e
      WHERE e.application_id = a.id AND e.to_state = a.state
      ORDER BY e.created_at DESC LIMIT 1
    ) AS step_started_at,
    (
      SELECT r.recommend FROM enquiry_reports r
      WHERE r.application_id = a.id
      ORDER BY r.submitted_at DESC LIMIT 1
    ) AS recommend,
    EXISTS (
      SELECT 1 FROM application_events e
      WHERE e.application_id = a.id AND e.type = 'RETURN_TO_ENQUIRY'
    ) AS was_returned_to_enquiry
  FROM applications a
  JOIN gram_panchayats g ON g.id = a.gp_id
`;

@Injectable()
export class ApplicationsService {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  async list(
    user: SessionUser,
    query: { filter?: string; gpId?: string; limit?: number; offset?: number },
  ) {
    const today = todayISO();
    const rows = await this.db.asUser(user, async (client) => {
      const result = await client.query(LIST_SQL);
      return result.rows as Array<AppRow & { was_returned_to_enquiry: boolean }>;
    });
    const filter = query.filter || 'open';
    const filtered = rows.filter((row) => {
      if (query.gpId && row.gp_id !== query.gpId) return false;
      const item = presentListItem(row, today);
      if (filter === 'all') return true;
      if (filter === 'overdue') return item.daysLeft < 0 && isOpenState(row.state);
      if (filter === 'returned')
        return (
          row.state === 'RETURNED_TO_APPLICANT' ||
          (row.state === 'ENQUIRY' && row.was_returned_to_enquiry)
        );
      if (filter === 'mine') return isMine(user.role, row.state);
      return isOpenState(row.state);
    });
    const sorted = filtered
      .map((row) => presentListItem(row, today))
      .sort((a, b) => {
        const aOpen = isOpenState(a.state as AppState) ? 0 : 1;
        const bOpen = isOpenState(b.state as AppState) ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
        return a.applicationNo.localeCompare(b.applicationNo);
      });
    const offset = query.offset ?? 0;
    return query.limit === undefined
      ? sorted.slice(offset)
      : sorted.slice(offset, offset + query.limit);
  }

  async get(user: SessionUser, id: string) {
    return this.db.asUser(user, async (client) => {
      const detail = await this.load(client, id);
      if (!detail) notFound();
      return detail;
    });
  }

  async load(client: import('pg').PoolClient, id: string) {
    const result = await client.query(
      `SELECT a.*, g.name_bn AS gp_name_bn, b.name_bn AS block_name_bn,
        (
          SELECT e.created_at FROM application_events e
          WHERE e.application_id = a.id AND e.to_state = a.state
          ORDER BY e.created_at DESC LIMIT 1
        ) AS step_started_at,
        (
          SELECT row_to_json(r) FROM (
            SELECT id, eo_id, gp_secretary_name, answers, witnesses, notes_text, recommend, submitted_at
            FROM enquiry_reports WHERE application_id = a.id ORDER BY submitted_at DESC LIMIT 1
          ) r
        ) AS latest_report,
        (
          SELECT row_to_json(d) FROM (
            SELECT action, letter_text_bn, note, decided_at
            FROM decisions WHERE application_id = a.id ORDER BY decided_at DESC LIMIT 1
          ) d
        ) AS latest_decision
       FROM applications a
       JOIN gram_panchayats g ON g.id = a.gp_id
       JOIN blocks b ON b.id = a.block_id
       WHERE a.id = $1`,
      [id],
    );
    const row = result.rows[0] as AppRow | undefined;
    if (!row) return null;
    return buildDetail(row);
  }

  async create(user: SessionUser, body: z.infer<typeof createApplicationSchema>) {
    if (user.role !== 'RECEIVER' && user.role !== 'ADMIN')
      forbidden('নতুন আবেদন শুধু গ্রহণকারী কর্মী নথিভুক্ত করেন।');
    const documents: Record<string, boolean> = {};
    for (const item of DOCUMENT_ITEMS) documents[item.id] = body.documents?.[item.id] === true;
    return this.db.asUser(user, async (client) => {
      const gp = await client.query(`SELECT id FROM gram_panchayats WHERE id = $1`, [body.gpId]);
      if (!gp.rows[0]) badRequest('এই গ্রাম পঞ্চায়েত এই ব্লকের নয়।');
      const fy = financialYear(body.receivedOn);
      // One receipt at a time per block and financial year. A retry inside this
      // transaction cannot see its own unique-violation, so the lock is the serial.
      // The serial is numeric, so it grows past 999 (1000, 1001, ...) without a
      // text sort putting "999" above "1000" and reusing a number.
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
        `${user.blockId}:${fy}`,
      ]);
      const last = await client.query(
        `SELECT COALESCE(MAX(substring(application_no from '^[0-9]+')::int), 0) AS max_serial
         FROM applications WHERE block_id = $1 AND application_no LIKE $2`,
        [user.blockId, `%/${fy}`],
      );
      const serial = Number(last.rows[0].max_serial) + 1;
      const applicationNo = formatReceiptNo(serial, fy);
      const inserted = await client.query(
        `INSERT INTO applications (
          block_id, gp_id, application_no, applicant_name, applicant_dob, groom_name, groom_dob,
          family_income, marriage_date, received_on, village_bn, bank_last4, ifsc, bank_in_own_name,
          born_in_wb, resident_years, parents_permanent_resident, unmarried_declared, first_marriage_declared,
          documents, state
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,'RECEIVED'
        ) RETURNING id`,
        [
          user.blockId,
          body.gpId,
          applicationNo,
          body.applicantName,
          body.applicantDob,
          body.groomName,
          body.groomDob,
          body.familyIncome,
          body.marriageDate,
          body.receivedOn,
          body.villageBn,
          body.bankLast4 ?? null,
          body.ifsc ? body.ifsc.toUpperCase() : null,
          body.bankInOwnName,
          body.bornInWb,
          body.residentYears ?? null,
          body.parentsPermanentResident,
          body.unmarriedDeclared,
          body.firstMarriageDeclared,
          JSON.stringify(documents),
        ],
      );
      const id = inserted.rows[0].id as string;
      await insertEvent(client, {
        applicationId: id,
        actorId: user.id,
        type: 'CREATED',
        toState: 'RECEIVED',
        payload: { applicationNo },
      });
      const detail = await this.load(client, id);
      if (!detail) notFound();
      return detail;
    });
  }

  async saveDraft(user: SessionUser, id: string, draft: unknown) {
    if (user.role !== 'ENQUIRY_OFFICER' && user.role !== 'ADMIN') forbidden();
    const encoded = JSON.stringify(draft ?? {});
    if (encoded.length > 20_000) badRequest('খসড়াটা বড় হয়ে গেছে।');
    return this.db.asUser(user, async (client) => {
      const updated = await client.query(
        `UPDATE applications SET enquiry_draft = $2::jsonb
         WHERE id = $1 AND state = 'ENQUIRY'
           AND ($3::text = 'ADMIN' OR assigned_eo_id = $4::uuid)
         RETURNING id`,
        [id, encoded, user.role, user.id],
      );
      if (!updated.rows[0]) notFound('এনকোয়ারির খসড়া এখন রাখা যাচ্ছে না।');
      return { ok: true };
    });
  }

  async meta(user: SessionUser) {
    return this.db.asUser(user, async (client) => {
      const block = await client.query(
        `SELECT name_bn, name_en, district_bn, district_en FROM blocks WHERE id = $1`,
        [user.blockId],
      );
      const gps = await client.query(
        `SELECT id, name_bn, name_en FROM gram_panchayats ORDER BY name_bn`,
      );
      const officers = await client.query(
        `SELECT id, name_bn, username, role FROM users WHERE role = 'ENQUIRY_OFFICER' ORDER BY name_bn`,
      );
      return {
        block: block.rows[0] && {
          nameBn: block.rows[0].name_bn,
          nameEn: block.rows[0].name_en,
          districtBn: block.rows[0].district_bn,
          districtEn: block.rows[0].district_en,
        },
        gps: gps.rows.map((row) => ({ id: row.id, nameBn: row.name_bn, nameEn: row.name_en })),
        officers: officers.rows.map((row) => ({
          id: row.id,
          nameBn: row.name_bn,
          username: row.username,
          role: row.role,
        })),
        me: user,
      };
    });
  }

  async history(user: SessionUser, id: string) {
    return this.db.asUser(user, async (client) => {
      const exists = await client.query(`SELECT id FROM applications WHERE id = $1`, [id]);
      if (!exists.rows[0]) notFound();
      const events = await client.query(
        `SELECT e.id, e.type, e.from_state, e.to_state, e.payload, e.created_at, e.actor_id,
                u.name_bn AS actor_name, u.role AS actor_role
         FROM application_events e
         LEFT JOIN users u ON u.id = e.actor_id
         WHERE e.application_id = $1
         ORDER BY e.created_at ASC, e.id ASC`,
        [id],
      );
      return events.rows.map((row) => ({
        id: row.id,
        type: row.type,
        fromState: row.from_state,
        toState: row.to_state,
        payload: row.payload,
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
        actorId: row.actor_id,
        actorNameBn: row.actor_name,
        actorRole: row.actor_role,
      }));
    });
  }
}

function isMine(role: SessionUser['role'], state: AppState): boolean {
  if (role === 'RECEIVER') return state === 'RECEIVED' || state === 'ACCEPTED';
  if (role === 'ENQUIRY_OFFICER') return state === 'ENQUIRY';
  if (role === 'SANCTIONING_OFFICER')
    return state === 'AWAITING_SANCTION' || state === 'SANCTIONED';
  return isOpenState(state);
}
