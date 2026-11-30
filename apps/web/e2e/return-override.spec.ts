import { expect, test } from '@playwright/test';
import {
  USERS,
  createApplicationViaApi,
  loginViaApi,
  loginViaUi,
  uniqueApplicant,
} from './helpers';

test('a receiver returns a file missing the income certificate, then accepts a hard failure only with a written reason', async ({
  page,
  request,
}) => {
  const receiverToken = await loginViaApi(
    request,
    USERS.receiver.username,
    USERS.receiver.password,
  );

  const returned = await createApplicationViaApi(request, receiverToken, {
    ...uniqueApplicant(),
    documents: { income_cert: false },
  });

  await loginViaUi(page, USERS.receiver);
  await page.goto(`/applications/${returned.id}`);
  await expect(page.getByRole('heading', { name: returned.applicantName })).toBeVisible();

  await page.getByRole('button', { name: 'ফেরত দিন' }).click();
  await expect(page.getByText('আবেদনকারীর কাছে ফেরত', { exact: true }).first()).toBeVisible();

  await page.getByRole('link', { name: 'ইতিহাস দেখুন' }).click();
  await expect(page.getByRole('heading', { name: 'ইতিহাস' })).toBeVisible();
  await expect(page.getByTestId('history-list')).toContainText('আবেদনকারীর কাছে ফেরত দিয়েছেন');
  const letter = page.getByTestId('history-list').locator('.letter');
  await expect(letter).toBeVisible();
  await expect(letter).toContainText('আয়ের প্রমাণপত্র নেই');

  const risky = await createApplicationViaApi(request, receiverToken, {
    ...uniqueApplicant(),
    familyIncome: 200_000,
  });

  await page.goto(`/applications/${risky.id}`);
  await expect(page.getByRole('heading', { name: risky.applicantName })).toBeVisible();

  await page.getByRole('button', { name: 'আবেদন গ্রহণ করুন' }).click();
  await expect(page.locator('.banner.bad')).toContainText('কিছু শর্ত মিলছে না');

  const overrideNote = 'ঘোষিত আয় বেশি, কিন্তু বিধবা মায়ের চিকিৎসার খরচ দেখে ফাইলটা রাখা হলো।';
  await page.getByLabel('তবু গ্রহণ করতে চাইলে কারণ লিখুন').fill(overrideNote);
  await page.getByRole('button', { name: 'আবেদন গ্রহণ করুন' }).click();
  await expect(page.getByText('গৃহীত, এনকোয়ারি বাকি', { exact: true }).first()).toBeVisible();

  await page.getByRole('link', { name: 'ইতিহাস দেখুন' }).click();
  await expect(page.getByTestId('history-list')).toContainText(overrideNote);
});
