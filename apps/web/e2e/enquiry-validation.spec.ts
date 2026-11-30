import { expect, test } from '@playwright/test';
import { ENQUIRY_POINTS } from '@rupashree/shared';
import {
  USERS,
  acceptViaApi,
  assignEnquiryViaApi,
  createApplicationViaApi,
  loginAllViaApi,
  loginViaUi,
} from './helpers';

test('the enquiry form refuses a blank checklist, a yes-recommendation over a না answer, and four witnesses', async ({
  page,
  request,
}) => {
  const tokens = await loginAllViaApi(request);
  const file = await createApplicationViaApi(request, tokens.receiver);
  const accepted = await acceptViaApi(request, tokens.receiver, file.id, file.version);
  await assignEnquiryViaApi(request, tokens.receiver, file.id, accepted.version);

  await loginViaUi(page, USERS.enquiry);
  await page.goto(`/applications/${file.id}`);
  await expect(page.getByTestId('enquiry-form')).toBeVisible();

  await page.getByLabel('পঞ্চায়েত সেক্রেটারির নাম').fill('তপন মণ্ডল');

  await page.getByRole('button', { name: 'রিপোর্ট জমা দিন' }).click();
  await expect(page.locator('.banner.bad')).toContainText('প্রতিটা প্রশ্নে হ্যাঁ বা না দিন');

  const witnessNames = ['গীতা রায়', 'প্রবীর সরকার', 'মঞ্জু বিবি', 'সুভাষ হালদার', 'আনোয়ারা খাতুন'];
  for (const [index, name] of witnessNames.entries()) {
    const card = page.getByTestId(`witness-${index}`);
    await card.getByLabel('নাম').fill(name);
    await card.getByLabel('ঠিকানা').fill('একই গ্রাম');
    await card.getByLabel('ফোন (ইংরেজি সংখ্যা)').fill(`97331000${index}1`);
  }

  for (const point of ENQUIRY_POINTS) {
    const answer = point.id === 'income' ? 'না' : 'হ্যাঁ';
    await page
      .getByRole('group', { name: point.questionBn })
      .getByRole('button', { name: answer, exact: true })
      .click();
  }
  await page.getByRole('button', { name: 'হ্যাঁ, অনুমোদন করা যায়' }).click();

  await page.getByRole('button', { name: 'রিপোর্ট জমা দিন' }).click();
  await expect(page.locator('.banner.bad')).toContainText('যে উত্তর না');

  await page.getByTestId('witness-4').getByLabel('নাম').fill('');
  await page.getByRole('button', { name: 'রিপোর্ট জমা দিন' }).click();
  await expect(page.locator('.banner.bad')).toContainText('পাঁচজন সাক্ষীর নাম, ঠিকানা আর ফোন দিন');
});
