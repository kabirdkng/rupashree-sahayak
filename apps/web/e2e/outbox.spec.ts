import { expect, test } from '@playwright/test';

test('an expired login keeps the queued enquiry and sends it after the same person signs in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('ব্যবহারকারীর নাম').fill('enquiry');
  await page.getByLabel('পাসওয়ার্ড').fill('Enquiry#2026');
  await page.getByRole('button', { name: 'ঢুকুন' }).click();
  await expect(page.getByTestId('overview-heading')).toBeVisible();

  const userId = await page.evaluate(() => {
    const raw = window.localStorage.getItem('rupashree.session');
    return raw ? (JSON.parse(raw) as { user: { id: string } }).user.id : '';
  });
  const reportId = '11111111-1111-4111-8111-111111111199';
  await page.evaluate(async ({ ownerId, id }) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('rupashree');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').put(
          { id, userId: ownerId, applicationId: '11111111-1111-4111-8111-000000000001', body: { version: 1 } },
          id,
        );
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    });
  }, { ownerId: userId, id: reportId });

  await page.route('**/applications/*/enquiry', (route) => {
    if (route.request().method() !== 'POST') {
      void route.continue();
      return;
    }
    void route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ messageBn: 'আবার ঢুকতে হবে।' }),
    });
  });
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('এই ফোনে আছে')).toBeVisible();

  const stillQueued = await page.evaluate(async (id) => {
    return new Promise<boolean>((resolve, reject) => {
      const request = indexedDB.open('rupashree');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction('outbox').objectStore('outbox').get(id);
        get.onsuccess = () => resolve(Boolean(get.result));
        get.onerror = () => reject(get.error);
      };
    });
  }, reportId);
  expect(stillQueued).toBe(true);

  await page.unroute('**/applications/*/enquiry');
  const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/enquiry'));
  await page.getByLabel('ব্যবহারকারীর নাম').fill('enquiry');
  await page.getByLabel('পাসওয়ার্ড').fill('Enquiry#2026');
  await page.getByRole('button', { name: 'ঢুকুন' }).click();
  await sent;
});
