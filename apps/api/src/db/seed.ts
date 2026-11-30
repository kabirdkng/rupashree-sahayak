import bcrypt from 'bcryptjs';
import {
  DOCUMENT_ITEMS,
  ENQUIRY_POINTS,
  addDaysISO,
  financialYear,
  todayISO,
  type AppState,
} from '@rupashree/shared';
import { loadEnv } from '../env';
import { insertEvent } from './events';
import { makePool } from './pool';

loadEnv();

const BLOCK = '11111111-1111-4111-8111-111111111111';
const OTHER_BLOCK = '22222222-2222-4222-8222-222222222222';
const RECEIVER = '11111111-1111-4111-8111-1111111111a1';
const EO = '11111111-1111-4111-8111-1111111111a2';
const BDO = '11111111-1111-4111-8111-1111111111a3';

const GPS = [
  ['11111111-1111-4111-8111-111111111101', 'হরিণঘাটা-১', 'Haringhata-I'],
  ['11111111-1111-4111-8111-111111111102', 'বিরোহী-১', 'Birohi-I'],
  ['11111111-1111-4111-8111-111111111103', 'কাস্তোডাঙ্গা-১', 'Kastodanga-I'],
  ['11111111-1111-4111-8111-111111111104', 'নগরউখড়া-১', 'Nagarukhra-I'],
] as const;

type SeedCase = {
  name: string;
  groom: string;
  gp: number;
  village: string;
  state: AppState;
  marriageInDays: number;
  leadDays: number;
  income?: number;
  brideAge?: number;
  groomAge?: number;
  missingDocs?: string[];
  recommend?: boolean;
  falsePoint?: string;
  draftWitnesses?: number;
  paidDaysBeforeMarriage?: number;
  bankOwn?: boolean;
  ifsc?: string | null;
};

const CASES: SeedCase[] = [
  { name: 'মৌসুমী বিশ্বাস', groom: 'সৌরভ দাস', gp: 0, village: 'সুভাষপল্লি', state: 'RECEIVED', marriageInDays: 8, leadDays: 42 },
  { name: 'পূর্ণিমা সরকার', groom: 'রবি মণ্ডল', gp: 1, village: 'বাজারপাড়া', state: 'RECEIVED', marriageInDays: 16, leadDays: 40, missingDocs: ['income_cert', 'bank_passbook'], bankOwn: false, ifsc: null },
  { name: 'শিউলি মণ্ডল', groom: 'অর্জুন প্রামাণিক', gp: 2, village: 'উত্তরপাড়া', state: 'RECEIVED', marriageInDays: 12, leadDays: 38, income: 148_000 },
  { name: 'অঞ্জলি দাস', groom: 'তপন ঘোষ', gp: 3, village: 'মিস্ত্রিপাড়া', state: 'RECEIVED', marriageInDays: 20, leadDays: 12 },
  { name: 'কবিতা রায়', groom: 'নির্মল সিংহ', gp: 0, village: 'সুভাষপল্লি', state: 'RECEIVED', marriageInDays: 36, leadDays: 44, brideAge: 17 },
  { name: 'নাজমা বেগম', groom: 'ইমরান আলি', gp: 1, village: 'বাজারপাড়া', state: 'RETURNED_TO_APPLICANT', marriageInDays: 22, leadDays: 40, missingDocs: ['income_cert'] },
  { name: 'লক্ষ্মী প্রামাণিক', groom: 'বিপ্লব দাস', gp: 2, village: 'উত্তরপাড়া', state: 'RETURNED_TO_APPLICANT', marriageInDays: 28, leadDays: 14 },
  { name: 'শ্যামলী ঘোষ', groom: 'পার্থসারথি রায়', gp: 3, village: 'মিস্ত্রিপাড়া', state: 'RETURNED_TO_APPLICANT', marriageInDays: 18, leadDays: 36, missingDocs: ['age_proof'] },
  { name: 'পারুল বিবি', groom: 'সেলিম মোল্লা', gp: 0, village: 'সুভাষপল্লি', state: 'ACCEPTED', marriageInDays: 19, leadDays: 45 },
  { name: 'রীনা পাল', groom: 'দেবাশীষ পাল', gp: 1, village: 'বাজারপাড়া', state: 'ACCEPTED', marriageInDays: 27, leadDays: 50 },
  { name: 'সুপ্রিয়া দে', groom: 'অনির্বাণ দে', gp: 2, village: 'উত্তরপাড়া', state: 'ACCEPTED', marriageInDays: 33, leadDays: 48 },
  { name: 'জাহানারা খাতুন', groom: 'রফিকুল ইসলাম', gp: 3, village: 'মিস্ত্রিপাড়া', state: 'ENQUIRY', marriageInDays: 14, leadDays: 40, draftWitnesses: 3 },
  { name: 'মমতা হালদার', groom: 'সুজয় হালদার', gp: 0, village: 'সুভাষপল্লি', state: 'ENQUIRY', marriageInDays: 21, leadDays: 46 },
  { name: 'ছবি রানী', groom: 'অমল মণ্ডল', gp: 1, village: 'বাজারপাড়া', state: 'ENQUIRY', marriageInDays: 11, leadDays: 39 },
  { name: 'কল্যাণী সিংহ', groom: 'প্রদীপ সিংহ', gp: 2, village: 'উত্তরপাড়া', state: 'ENQUIRY', marriageInDays: 31, leadDays: 55 },
  { name: 'পুষ্পা গায়েন', groom: 'শ্যামল গায়েন', gp: 3, village: 'মিস্ত্রিপাড়া', state: 'ENQUIRY', marriageInDays: 17, leadDays: 43 },
  { name: 'ফাতেমা খাতুন', groom: 'জাহিদ হোসেন', gp: 0, village: 'সুভাষপল্লি', state: 'AWAITING_SANCTION', marriageInDays: 15, leadDays: 41, recommend: true },
  { name: 'রেবা মজুমদার', groom: 'কুন্তল মজুমদার', gp: 1, village: 'বাজারপাড়া', state: 'AWAITING_SANCTION', marriageInDays: 9, leadDays: 37, recommend: false, falsePoint: 'income' },
  { name: 'সন্ধ্যা বাগ', groom: 'উত্তম বাগ', gp: 2, village: 'উত্তরপাড়া', state: 'AWAITING_SANCTION', marriageInDays: 24, leadDays: 52, recommend: true, income: 146_000 },
  { name: 'মিনতি সরকার', groom: 'বাবলু সরকার', gp: 3, village: 'মিস্ত্রিপাড়া', state: 'AWAITING_SANCTION', marriageInDays: 13, leadDays: 44, recommend: true },
  { name: 'আয়েশা বিবি', groom: 'নুরুল আমিন', gp: 0, village: 'সুভাষপল্লি', state: 'SANCTIONED', marriageInDays: 20, leadDays: 47, recommend: true },
  { name: 'তুলসী দাস', groom: 'গৌতম দাস', gp: 1, village: 'বাজারপাড়া', state: 'SANCTIONED', marriageInDays: 10, leadDays: 36, recommend: true },
  { name: 'প্রিয়াঙ্কা ঘোষ', groom: 'সুমন ঘোষ', gp: 2, village: 'উত্তরপাড়া', state: 'SENT_FOR_PAYMENT', marriageInDays: 16, leadDays: 42, recommend: true },
  { name: 'নূরজাহান মোল্লা', groom: 'সাইদুল মোল্লা', gp: 3, village: 'মিস্ত্রিপাড়া', state: 'PAID', marriageInDays: 12, leadDays: 48, recommend: true, paidDaysBeforeMarriage: 14 },
  { name: 'হাসিনা বিবি', groom: 'আকবর আলি', gp: 0, village: 'সুভাষপল্লি', state: 'PAID', marriageInDays: -3, leadDays: 46, recommend: true, paidDaysBeforeMarriage: 1 },
  { name: 'কাকলি দাস', groom: 'মিন্টু দাস', gp: 1, village: 'বাজারপাড়া', state: 'REJECTED', marriageInDays: 18, leadDays: 40, recommend: false, falsePoint: 'first_marriage', brideAge: 17 },
];

const STEPS: Record<AppState, string[]> = {
  RECEIVED: ['CREATED'],
  RETURNED_TO_APPLICANT: ['CREATED', 'RETURN'],
  ACCEPTED: ['CREATED', 'ACCEPT'],
  ENQUIRY: ['CREATED', 'ACCEPT', 'ASSIGN'],
  AWAITING_SANCTION: ['CREATED', 'ACCEPT', 'ASSIGN', 'SUBMIT_ENQUIRY'],
  SANCTIONED: ['CREATED', 'ACCEPT', 'ASSIGN', 'SUBMIT_ENQUIRY', 'SANCTION'],
  REJECTED: ['CREATED', 'ACCEPT', 'ASSIGN', 'SUBMIT_ENQUIRY', 'REJECT'],
  SENT_FOR_PAYMENT: ['CREATED', 'ACCEPT', 'ASSIGN', 'SUBMIT_ENQUIRY', 'SANCTION', 'SEND_FOR_PAYMENT'],
  PAID: ['CREATED', 'ACCEPT', 'ASSIGN', 'SUBMIT_ENQUIRY', 'SANCTION', 'SEND_FOR_PAYMENT', 'MARK_PAID'],
};

const NEXT_STATE: Record<string, AppState> = {
  CREATED: 'RECEIVED',
  ACCEPT: 'ACCEPTED',
  RETURN: 'RETURNED_TO_APPLICANT',
  ASSIGN: 'ENQUIRY',
  SUBMIT_ENQUIRY: 'AWAITING_SANCTION',
  SANCTION: 'SANCTIONED',
  REJECT: 'REJECTED',
  SEND_FOR_PAYMENT: 'SENT_FOR_PAYMENT',
  MARK_PAID: 'PAID',
};

function docs(missing: string[] = []): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const item of DOCUMENT_ITEMS) out[item.id] = !missing.includes(item.id);
  return out;
}

function dobForAge(on: string, age: number): string {
  return `${Number(on.slice(0, 4)) - age}-${on.slice(5, 10)}`;
}

function witnesses(count: number) {
  const names = ['গীতা রায়', 'প্রবীর সরকার', 'মঞ্জু বিবি', 'সুভাষ হালদার', 'আনোয়ারা খাতুন'];
  return names.slice(0, count).map((name, index) => ({
    name,
    address: 'একই গ্রাম',
    phone: `97332010${index}4`,
    supports: true,
  }));
}

function answers(falsePoint?: string) {
  return ENQUIRY_POINTS.map((point) => ({
    point: point.id,
    value: point.id === falsePoint ? 'FALSE' : 'TRUE',
    source: 'HUMAN',
  }));
}

function actorFor(action: string): string {
  if (action === 'SUBMIT_ENQUIRY') return EO;
  if (['SANCTION', 'REJECT', 'SEND_FOR_PAYMENT', 'MARK_PAID'].includes(action)) return BDO;
  return RECEIVER;
}

function reasonIds(spec: SeedCase): string[] {
  const ids = [...(spec.missingDocs ?? [])];
  if (spec.leadDays < 30 || spec.leadDays > 60) ids.push('window');
  if ((spec.brideAge ?? 22) < 18) ids.push('bride_age');
  return ids.length ? ids : ['income_cert'];
}

export async function seed(): Promise<void> {
  const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_ADMIN_URL is not set');
  const pool = makePool(connectionString);
  const client = await pool.connect();
  const today = todayISO();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE blocks CASCADE');
    await client.query(
      `INSERT INTO blocks (id, name_bn, name_en, district_bn, district_en) VALUES
       ($1, 'হরিণঘাটা', 'Haringhata', 'নদিয়া', 'Nadia'),
       ($2, 'চাকদহ', 'Chakdaha', 'নদিয়া', 'Nadia')`,
      [BLOCK, OTHER_BLOCK],
    );
    for (const [id, bn, en] of GPS) {
      await client.query(
        `INSERT INTO gram_panchayats (id, block_id, name_bn, name_en) VALUES ($1, $2, $3, $4)`,
        [id, BLOCK, bn, en],
      );
    }
    await client.query(
      `INSERT INTO gram_panchayats (id, block_id, name_bn, name_en) VALUES ($1, $2, 'চাকদহ-১', 'Chakdaha-I')`,
      ['22222222-2222-4222-8222-222222222201', OTHER_BLOCK],
    );

    const people: Array<[string, string, string, string, string, string]> = [
      [RECEIVER, BLOCK, 'রেখা সরকার', 'receiver', 'Receive#2026', 'RECEIVER'],
      [EO, BLOCK, 'অমিত দাস', 'enquiry', 'Enquiry#2026', 'ENQUIRY_OFFICER'],
      [BDO, BLOCK, 'বিকাশ মণ্ডল', 'bdo', 'Sanction#2026', 'SANCTIONING_OFFICER'],
      ['22222222-2222-4222-8222-2222222222b1', OTHER_BLOCK, 'কমল দত্ত', 'chakdaha', 'Chakdaha#2026', 'RECEIVER'],
    ];
    for (const [id, blockId, name, username, password, role] of people) {
      const passwordHash = await bcrypt.hash(password, 8);
      await client.query(
        `INSERT INTO users (id, block_id, name_bn, username, password_hash, role) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, blockId, name, username, passwordHash, role],
      );
    }

    let serial = 1;
    for (const spec of CASES) {
      const marriage = addDaysISO(today, spec.marriageInDays);
      const received = addDaysISO(marriage, -spec.leadDays);
      const id = `11111111-1111-4111-8111-${String(serial).padStart(12, '0')}`;
      const applicationNo = `${String(serial).padStart(3, '0')}/${financialYear(received)}`;
      serial += 1;
      const assigned = ['ENQUIRY', 'AWAITING_SANCTION', 'SANCTIONED', 'REJECTED', 'SENT_FOR_PAYMENT', 'PAID'].includes(spec.state)
        ? EO
        : null;
      const draft = spec.draftWitnesses
        ? { witnesses: witnesses(spec.draftWitnesses), notes: 'বাড়ি গেছি। সাক্ষী এখনও পাঁচজন হননি।', answers: [], gpSecretaryName: '' }
        : null;
      await client.query(
        `INSERT INTO applications (
          id, block_id, gp_id, application_no, applicant_name, applicant_dob, groom_name, groom_dob,
          family_income, marriage_date, received_on, village_bn, bank_last4, ifsc, bank_in_own_name,
          born_in_wb, resident_years, parents_permanent_resident, unmarried_declared, first_marriage_declared,
          documents, enquiry_draft, state, assigned_eo_id, version, created_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22::jsonb,$23,$24,1,$25
        )`,
        [
          id, BLOCK, GPS[spec.gp][0], applicationNo, spec.name,
          dobForAge(marriage, spec.brideAge ?? 22), spec.groom, dobForAge(marriage, spec.groomAge ?? 26),
          spec.income ?? 96_000, marriage, received, spec.village,
          spec.ifsc === null ? null : `11${String(serial).padStart(2, '0')}`,
          spec.ifsc === null ? null : 'SBIN0004581',
          spec.bankOwn !== false, true, null, false, true, true,
          JSON.stringify(docs(spec.missingDocs)),
          draft ? JSON.stringify(draft) : null,
          spec.state, assigned, `${received}T04:30:00Z`,
        ],
      );

      const actions = STEPS[spec.state];
      const startMs = Date.parse(`${received}T04:30:00Z`);
      const endMs = Date.now() - 3_600_000;
      for (let index = 0; index < actions.length; index += 1) {
        const action = actions[index];
        let when = actions.length === 1 ? startMs : startMs + ((Math.max(endMs, startMs) - startMs) * index) / (actions.length - 1);
        if (action === 'MARK_PAID' && spec.paidDaysBeforeMarriage != null) {
          when = Date.parse(`${addDaysISO(marriage, -spec.paidDaysBeforeMarriage)}T08:30:00Z`);
        }
        const createdAt = new Date(when).toISOString();
        const fromState = index === 0 ? null : NEXT_STATE[actions[index - 1]];
        await insertEvent(client, {
          applicationId: id,
          actorId: actorFor(action),
          type: action,
          fromState,
          toState: NEXT_STATE[action],
          payload: action === 'RETURN' || action === 'REJECT' ? { reasonIds: reasonIds(spec) } : {},
          createdAt,
        });
        if (['ACCEPT', 'RETURN', 'SANCTION', 'REJECT', 'SEND_FOR_PAYMENT', 'MARK_PAID'].includes(action)) {
          await client.query(
            `INSERT INTO decisions (application_id, step, action, reasons, letter_text_bn, note, decided_by, decided_at)
             VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)`,
            [
              id,
              fromState ?? 'RECEIVED',
              action,
              JSON.stringify({ ids: action === 'RETURN' || action === 'REJECT' ? reasonIds(spec) : [] }),
              action === 'REJECT' ? 'আপনার আবেদন মঞ্জুর হয়নি। শর্ত মিলছে না।' : null,
              null,
              actorFor(action),
              createdAt,
            ],
          );
        }
      }

      if (['AWAITING_SANCTION', 'SANCTIONED', 'REJECTED', 'SENT_FOR_PAYMENT', 'PAID'].includes(spec.state)) {
        await client.query(
          `INSERT INTO enquiry_reports (
            application_id, eo_id, gp_secretary_name, answers, witnesses, notes_text, recommend, client_idempotency_key, submitted_at
          ) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9)`,
          [
            id, EO, 'তপন মণ্ডল',
            JSON.stringify(answers(spec.falsePoint)),
            JSON.stringify(witnesses(5)),
            'বাড়িতে গিয়ে কথা হয়েছে। প্রতিবেশীরা বিয়ের কথা জানেন।',
            spec.recommend !== false,
            `seed-${id}`,
            `${received}T06:00:00Z`,
          ],
        );
      }
    }

    const otherMarriage = addDaysISO(today, 20);
    const otherReceived = addDaysISO(otherMarriage, -40);
    await client.query(
      `INSERT INTO applications (
        id, block_id, gp_id, application_no, applicant_name, applicant_dob, groom_name, groom_dob,
        family_income, marriage_date, received_on, village_bn, bank_last4, ifsc, bank_in_own_name,
        born_in_wb, parents_permanent_resident, unmarried_declared, first_marriage_declared,
        documents, state, version
      ) VALUES (
        $1,$2,$3,'001/${financialYear(otherReceived)}','রেশমা বিবি',$4,'করিম শেখ',$5,
        88000,$6,$7,'স্টেশনপাড়া','9090','SBIN0004581',true,
        true,false,true,true,$8::jsonb,'RECEIVED',1
      )`,
      [
        '22222222-2222-4222-8222-000000000001',
        OTHER_BLOCK,
        '22222222-2222-4222-8222-222222222201',
        dobForAge(otherMarriage, 23),
        dobForAge(otherMarriage, 27),
        otherMarriage,
        otherReceived,
        JSON.stringify(docs()),
      ],
    );
    await insertEvent(client, {
      applicationId: '22222222-2222-4222-8222-000000000001',
      actorId: '22222222-2222-4222-8222-2222222222b1',
      type: 'CREATED',
      toState: 'RECEIVED',
      payload: {},
    });

    await client.query('COMMIT');
    console.log(`Seeded Haringhata (${CASES.length} applications) and one Chakdaha application.`);
    console.log('Logins: receiver / Receive#2026 · enquiry / Enquiry#2026 · bdo / Sanction#2026');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
