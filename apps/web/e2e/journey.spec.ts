import path from 'path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { DOCUMENT_ITEMS, addDaysISO, todayISO } from '@rupashree/shared';

const shots = path.resolve(__dirname, '../../../docs/screenshots');
const saveShots = process.env.SAVE_SCREENSHOTS === '1';

async function shot(page: import('@playwright/test').Page, name: string) {
  if (!saveShots) return;
  await page.screenshot({ path: path.join(shots, name), fullPage: true });
}

test('a worker can move one application through enquiry to sanction, in Bangla', async ({ page, request }) => {
  await page.goto('/login');
  await page.getByLabel('ব্যবহারকারীর নাম').fill('receiver');
  await page.getByLabel('পাসওয়ার্ড').fill('Receive#2026');
  await page.getByRole('button', { name: 'ঢুকুন' }).click();
  await expect(page.getByTestId('overview-heading')).toHaveText('আজ কী আগে দেখবেন');
  await expect(page.getByText('মৌসুমী বিশ্বাস')).toBeVisible();
  await expect(page.locator('body')).toContainText(/[০-৯]/);
  await expect(page.locator('body')).toContainText(/\d{3}\/20\d{2}-\d{2}/);
  await page.getByRole('button', { name: 'সব' }).click();
  await expect(page.getByText('দেরি হয়ে গেছে')).toHaveCount(0);
  await expect(page.getByText('টাকা দেওয়া হয়েছে').first()).toBeVisible();
  await shot(page, 'overview.png');

  const created = await createCleanApplication(request);
  await page.goto(`/applications/${created.id}`);
  await expect(page.getByRole('heading', { name: 'নাসরিন খাতুন' })).toBeVisible();
  await page.getByRole('button', { name: 'খসড়া চাই' }).click();
  await expect(page.getByTestId('suggestion-status')).toContainText('হাতে লেখা নমুনা');
  await page.getByRole('button', { name: 'আবেদন গ্রহণ করুন' }).click();
  await expect(page.getByRole('heading', { name: 'এনকোয়ারি অফিসার' })).toBeVisible();
  await page.getByRole('button', { name: 'এনকোয়ারিতে পাঠান' }).click();
  await expect(page.getByText('এনকোয়ারি চলছে')).toBeVisible();

  await page.getByRole('button', { name: 'বেরোন' }).click();
  await expect(page.getByRole('heading', { name: 'রূপশ্রী সহায়ক' })).toBeVisible();
  await page.getByLabel('ব্যবহারকারীর নাম').fill('enquiry');
  await page.getByLabel('পাসওয়ার্ড').fill('Enquiry#2026');
  await page.getByRole('button', { name: 'ঢুকুন' }).click();
  await expect(page.getByTestId('overview-heading')).toBeVisible();
  await page.goto(`/applications/${created.id}`);
  await page.getByLabel('পঞ্চায়েত সেক্রেটারির নাম').fill('তপন মণ্ডল');
  await page.getByLabel('যা দেখেছি আর শুনেছি').fill('বাড়িতে গিয়ে দেখলাম মেয়েটি অবিবাহিত। প্রতিবেশী বললেন এটাই প্রথম বিয়ে। আয় বছরে আশি হাজার।');
  await page.getByRole('button', { name: 'নোট থেকে খসড়া বানান' }).click();
  await expect(page.getByTestId('suggestion-status')).toContainText(/মডেল|খসড়া|নিজে/);
  await shot(page, 'enquiry.png');

  for (const point of ['unmarried', 'first_marriage', 'bride_age', 'groom_age', 'income', 'residence', 'marriage_date', 'electoral_roll']) {
    await page.getByTestId(`yes-${point}`).click();
  }
  const names = ['গীতা রায়', 'প্রবীর সরকার', 'মঞ্জু বিবি', 'সুভাষ হালদার', 'আনোয়ারা খাতুন'];
  for (let index = 0; index < 5; index += 1) {
    const card = page.getByTestId(`witness-${index}`);
    await card.getByLabel('নাম').fill(names[index]);
    await card.getByLabel('ঠিকানা').fill('একই গ্রাম');
    await card.getByLabel('ফোন (ইংরেজি সংখ্যা)').fill(`973310000${index}`);
  }
  await page.getByRole('button', { name: 'হ্যাঁ, অনুমোদন করা যায়' }).click();
  await page.getByRole('button', { name: 'রিপোর্ট জমা দিন' }).click();
  await expect(page.getByText('অনুমোদনের অপেক্ষায়')).toBeVisible();

  await page.getByRole('button', { name: 'বেরোন' }).click();
  await expect(page.getByRole('heading', { name: 'রূপশ্রী সহায়ক' })).toBeVisible();
  await page.getByLabel('ব্যবহারকারীর নাম').fill('bdo');
  await page.getByLabel('পাসওয়ার্ড').fill('Sanction#2026');
  await page.getByRole('button', { name: 'ঢুকুন' }).click();
  await expect(page.getByTestId('overview-heading')).toBeVisible();
  await page.goto(`/applications/${created.id}`);
  await expect(page.getByTestId('case-summary')).toBeVisible();
  await expect(page.getByTestId('case-summary')).toContainText('নাসরিন');
  await shot(page, 'sanction.png');
  await page.getByRole('button', { name: 'অনুমোদন করুন' }).click();
  await expect(page.getByText('অনুমোদিত', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'ইতিহাস দেখুন' }).click();
  await expect(page.getByRole('heading', { name: 'ইতিহাস' })).toBeVisible();
  await expect(page.getByTestId('history-list')).toContainText('রেখা সরকার');
  await expect(page.getByTestId('history-list')).toContainText('অমিত দাস');
  await expect(page.getByTestId('history-list')).toContainText('বিকাশ মণ্ডল');
  await expect(page.getByTestId('history-list')).toContainText('খসড়া');
  await shot(page, 'history.png');
});

async function createCleanApplication(request: APIRequestContext) {
  const login = await request.post('http://localhost:4000/auth/login', {
    data: { username: 'receiver', password: 'Receive#2026' },
  });
  const { token } = await login.json();
  const meta = await request.get('http://localhost:4000/meta', { headers: { Authorization: `Bearer ${token}` } });
  const gpId = (await meta.json()).gps[0].id as string;
  const today = todayISO();
  const marriageDate = addDaysISO(today, 45);
  const year = Number(marriageDate.slice(0, 4));
  const documents = Object.fromEntries(DOCUMENT_ITEMS.map((item) => [item.id, true]));
  const created = await request.post('http://localhost:4000/applications', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      gpId,
      applicantName: 'নাসরিন খাতুন',
      applicantDob: `${year - 22}-${marriageDate.slice(5)}`,
      groomName: 'রিপন দাস',
      groomDob: `${year - 26}-${marriageDate.slice(5)}`,
      familyIncome: 88000,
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
    },
  });
  expect(created.ok()).toBeTruthy();
  return created.json() as Promise<{ id: string }>;
}
