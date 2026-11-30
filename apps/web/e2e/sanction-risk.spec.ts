import { expect, test } from '@playwright/test';
import {
  USERS,
  assignAndSubmitEnquiryViaApi,
  createApplicationViaApi,
  loginAllViaApi,
  loginViaUi,
  uniqueApplicant,
} from './helpers';

test('the BDO cannot sanction a hard-failing file without a written reason', async ({
  page,
  request,
}) => {
  const tokens = await loginAllViaApi(request);
  const risky = await createApplicationViaApi(request, tokens.receiver, {
    ...uniqueApplicant(),
    familyIncome: 200_000,
  });
  const waiting = await assignAndSubmitEnquiryViaApi(request, tokens, risky.id, risky.version);
  expect(waiting.state).toBe('AWAITING_SANCTION');

  await loginViaUi(page, USERS.bdo);
  await page.goto(`/applications/${risky.id}`);
  await expect(page.getByTestId('sanction-panel')).toBeVisible();
  await expect(page.getByRole('heading', { name: risky.applicantName })).toBeVisible();

  await page.getByRole('button', { name: 'অনুমোদন করুন' }).click();
  await expect(page.locator('.banner.bad')).toContainText('ফাইলে আপত্তি আছে');

  await page
    .getByLabel('নোট (আপত্তি থাকলে অনুমোদনের আগে লাগবে)')
    .fill('আয়ের কাগজে গরমিল আছে, তবে পঞ্চায়েতের লিখিত সুপারিশে অনুমোদন করা হলো।');
  await page.getByRole('button', { name: 'অনুমোদন করুন' }).click();

  await expect(page.getByText('অনুমোদিত', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'পেমেন্টে পাঠান' })).toBeVisible();
});
