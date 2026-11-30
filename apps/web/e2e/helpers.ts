import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { DOCUMENT_ITEMS, ENQUIRY_POINTS, addDaysISO, todayISO } from '@rupashree/shared';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

/** Seed logins. Demo data only; see docs/release/EDGE_CASE_TEST_CHECKLIST.md. */
export const USERS = {
  receiver: { username: 'receiver', password: 'Receive#2026' },
  enquiry: { username: 'enquiry', password: 'Enquiry#2026' },
  bdo: { username: 'bdo', password: 'Sanction#2026' },
  chakdaha: { username: 'chakdaha', password: 'Chakdaha#2026' },
} as const;

export type Tokens = { receiver: string; enquiry: string; bdo: string };

export type CreatedApplication = {
  id: string;
  version: number;
  applicationNo: string;
  applicantName: string;
  state: string;
};

export type ApplicationInput = {
  gpId?: string;
  applicantName?: string;
  villageBn?: string;
  familyIncome?: number;
  marriageDate?: string;
  receivedOn?: string;
  documents?: Record<string, boolean>;
};

export function authHeaders(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

/**
 * Use a bare fetch rather than the Playwright request context. Login now sets an HttpOnly
 * cookie, and a shared cookie jar would silently override the bearer identity on later
 * calls (the API treats the cookie as the primary session).
 */
export async function loginViaApi(
  _request: APIRequestContext,
  username: string,
  password: string,
): Promise<string> {
  const response = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    throw new Error(`login failed for ${username}: ${response.status} ${await response.text()}`);
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error(`login for ${username} returned no token`);
  return body.token;
}

export async function loginAllViaApi(request: APIRequestContext): Promise<Tokens> {
  const [receiver, enquiry, bdo] = await Promise.all([
    loginViaApi(request, USERS.receiver.username, USERS.receiver.password),
    loginViaApi(request, USERS.enquiry.username, USERS.enquiry.password),
    loginViaApi(request, USERS.bdo.username, USERS.bdo.password),
  ]);
  return { receiver, enquiry, bdo };
}

/** Sign in through the real form, the way a worker would. */
export async function loginViaUi(
  page: Page,
  credentials: { username: string; password: string },
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('ব্যবহারকারীর নাম').fill(credentials.username);
  await page.getByLabel('পাসওয়ার্ড').fill(credentials.password);
  await page.getByRole('button', { name: 'ঢুকুন' }).click();
  await expect(page.getByTestId('overview-heading')).toBeVisible();
}

/** A fictional identity that does not collide with the seed block or another test. */
export function uniqueApplicant(): { applicantName: string; villageBn: string } {
  const suffix = toBanglaDigits(String(Math.floor(1000 + Math.random() * 9000)));
  return { applicantName: `পরীক্ষা খাতুন ${suffix}`, villageBn: `পরীক্ষাপাড়া ${suffix}` };
}

export async function createApplicationViaApi(
  request: APIRequestContext,
  token: string,
  overrides: ApplicationInput = {},
): Promise<CreatedApplication> {
  const gpId = overrides.gpId ?? (await primaryGpId(request, token));
  const identity = uniqueApplicant();
  const today = todayISO();
  const marriageDate = overrides.marriageDate ?? addDaysISO(today, 45);
  const documents: Record<string, boolean> = {};
  for (const item of DOCUMENT_ITEMS) documents[item.id] = overrides.documents?.[item.id] !== false;

  const response = await request.post(`${API_BASE}/applications`, {
    headers: authHeaders(token),
    data: {
      gpId,
      applicantName: overrides.applicantName ?? identity.applicantName,
      applicantDob: addDaysISO(marriageDate, -22 * 365),
      groomName: 'রিপন দাস',
      groomDob: addDaysISO(marriageDate, -26 * 365),
      familyIncome: overrides.familyIncome ?? 88_000,
      marriageDate,
      receivedOn: overrides.receivedOn ?? today,
      villageBn: overrides.villageBn ?? identity.villageBn,
      bankLast4: '4242',
      ifsc: 'SBIN0004581',
      bankInOwnName: true,
      bornInWb: true,
      residentYears: null,
      parentsPermanentResident: false,
      unmarriedDeclared: true,
      firstMarriageDeclared: true,
      documents,
    },
  });
  if (!response.ok()) {
    throw new Error(`create failed: ${response.status()} ${await response.text()}`);
  }
  return toCreated((await response.json()) as CreatedApplication);
}

/** Accept the file, hand it to the enquiry officer, and submit a recommending report. */
export async function assignAndSubmitEnquiryViaApi(
  request: APIRequestContext,
  tokens: { receiver: string; enquiry: string },
  id: string,
  version: number,
): Promise<CreatedApplication> {
  const accepted = await acceptViaApi(request, tokens.receiver, id, version);
  const assigned = await assignEnquiryViaApi(request, tokens.receiver, id, accepted.version);
  return submitEnquiryViaApi(request, tokens.enquiry, id, assigned.version);
}

export async function acceptViaApi(
  request: APIRequestContext,
  token: string,
  id: string,
  version: number,
  note = 'পরীক্ষার ফাইল। শর্তের ফাঁক জেনে কারণ লিখে গ্রহণ করা হলো।',
): Promise<CreatedApplication> {
  const response = await request.post(`${API_BASE}/applications/${id}/decisions`, {
    headers: authHeaders(token),
    data: { action: 'ACCEPT', version, override: true, note },
  });
  if (!response.ok()) {
    throw new Error(`accept failed: ${response.status()} ${await response.text()}`);
  }
  return toCreated((await response.json()) as CreatedApplication);
}

export async function assignEnquiryViaApi(
  request: APIRequestContext,
  token: string,
  id: string,
  version: number,
): Promise<CreatedApplication> {
  const enquiryOfficerId = await officerId(request, token, 'enquiry');
  const response = await request.post(`${API_BASE}/applications/${id}/assign`, {
    headers: authHeaders(token),
    data: { version, enquiryOfficerId },
  });
  if (!response.ok()) {
    throw new Error(`assign failed: ${response.status()} ${await response.text()}`);
  }
  return toCreated((await response.json()) as CreatedApplication);
}

export async function submitEnquiryViaApi(
  request: APIRequestContext,
  token: string,
  id: string,
  version: number,
  options: { recommend?: boolean } = {},
): Promise<CreatedApplication> {
  const response = await request.post(`${API_BASE}/applications/${id}/enquiry`, {
    headers: authHeaders(token),
    data: {
      version,
      gpSecretaryName: 'তপন মণ্ডল',
      notesText: 'বাড়িতে গিয়ে দেখলাম মেয়েটি অবিবাহিত। প্রতিবেশীরা সব কথা মিলিয়ে বললেন।',
      recommend: options.recommend ?? true,
      clientIdempotencyKey: randomUUID(),
      answers: ENQUIRY_POINTS.map((point) => ({ point: point.id, value: 'TRUE', source: 'HUMAN' })),
      witnesses: witnessRows(),
    },
  });
  if (!response.ok()) {
    throw new Error(`enquiry failed: ${response.status()} ${await response.text()}`);
  }
  const detail = toCreated((await response.json()) as CreatedApplication);
  expect(detail.state, 'enquiry should leave the file awaiting sanction').toBe('AWAITING_SANCTION');
  return detail;
}

function witnessRows() {
  const names = ['গীতা রায়', 'প্রবীর সরকার', 'মঞ্জু বিবি', 'সুভাষ হালদার', 'আনোয়ারা খাতুন'];
  return names.map((name, index) => ({
    name,
    address: 'একই গ্রাম, পরীক্ষাপাড়া',
    phone: `97331000${index}1`,
    supports: true,
  }));
}

async function primaryGpId(request: APIRequestContext, token: string): Promise<string> {
  const response = await request.get(`${API_BASE}/meta`, { headers: authHeaders(token) });
  if (!response.ok()) {
    throw new Error(`meta failed: ${response.status()} ${await response.text()}`);
  }
  const meta = (await response.json()) as { gps: Array<{ id: string }> };
  const gpId = meta.gps[0]?.id;
  if (!gpId) throw new Error('meta returned no gram panchayats');
  return gpId;
}

async function officerId(
  request: APIRequestContext,
  token: string,
  username: string,
): Promise<string> {
  const response = await request.get(`${API_BASE}/meta`, { headers: authHeaders(token) });
  if (!response.ok()) {
    throw new Error(`meta failed: ${response.status()} ${await response.text()}`);
  }
  const meta = (await response.json()) as { officers: Array<{ id: string; username: string }> };
  const officer = meta.officers.find((item) => item.username === username);
  if (!officer) throw new Error(`no enquiry officer named ${username} in this block`);
  return officer.id;
}

function toCreated(detail: CreatedApplication): CreatedApplication {
  return {
    id: detail.id,
    version: detail.version,
    applicationNo: detail.applicationNo,
    applicantName: detail.applicantName,
    state: detail.state,
  };
}

function toBanglaDigits(value: string): string {
  const digits = '০১২৩৪৫৬৭৮৯';
  return value.replace(/\d/g, (digit) => digits[Number(digit)]);
}
