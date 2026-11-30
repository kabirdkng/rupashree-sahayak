import { expect, test } from '@playwright/test';
import { USERS, createApplicationViaApi, loginViaApi, loginViaUi } from './helpers';

test('another block and an unassigned file show no applicant data to the wrong worker', async ({
  page,
  request,
}) => {
  const haringhataToken = await loginViaApi(
    request,
    USERS.receiver.username,
    USERS.receiver.password,
  );
  const otherBlock = await createApplicationViaApi(request, haringhataToken);
  const unassigned = await createApplicationViaApi(request, haringhataToken);

  await loginViaUi(page, USERS.chakdaha);
  await page.goto(`/applications/${otherBlock.id}`);
  await expect(page.locator('.banner.bad')).toContainText('আবেদনটা খুঁজে পাওয়া যায়নি');
  await expect(page.getByRole('heading', { name: otherBlock.applicantName })).toHaveCount(0);
  await expect(page.getByText(otherBlock.applicantName)).toHaveCount(0);
  await expect(page.getByText(otherBlock.applicationNo)).toHaveCount(0);

  const listLoaded = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' && response.url().includes('/applications?'),
  );
  await loginViaUi(page, USERS.enquiry);
  await expect(page.getByTestId('overview-heading')).toBeVisible();
  await listLoaded;
  await expect(page.getByTestId('case-card').filter({ hasText: 'যাচাইয়ের অপেক্ষায়' })).toHaveCount(
    0,
  );

  await page.goto(`/applications/${unassigned.id}`);
  await expect(page.locator('.banner.bad')).toContainText('আবেদনটা খুঁজে পাওয়া যায়নি');
  await expect(page.getByRole('heading', { name: unassigned.applicantName })).toHaveCount(0);
  await expect(page.getByText(unassigned.applicantName)).toHaveCount(0);
});
