import { expect, test } from '@playwright/test';
import {
  USERS,
  acceptViaApi,
  assignEnquiryViaApi,
  createApplicationViaApi,
  loginAllViaApi,
  loginViaUi,
} from './helpers';

test('the enquiry notes mic appends Bangla speech without storing audio', async ({
  page,
  request,
}) => {
  const tokens = await loginAllViaApi(request);
  const file = await createApplicationViaApi(request, tokens.receiver);
  const accepted = await acceptViaApi(request, tokens.receiver, file.id, file.version);
  await assignEnquiryViaApi(request, tokens.receiver, file.id, accepted.version);

  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;

      start() {
        this.onstart?.();
        const result = [{ transcript: 'বাড়িতে গিয়ে দেখলাম মেয়েটি অবিবাহিত।' }] as unknown as {
          isFinal: boolean;
          [index: number]: { transcript: string };
        };
        result.isFinal = true;
        const results = [result] as unknown as ArrayLike<typeof result> & {
          item?: (index: number) => typeof result;
        };
        results.item = (index: number) => results[index];
        window.setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results });
          this.onend?.();
        }, 10);
      }

      stop() {
        this.onend?.();
      }

      abort() {
        this.onend?.();
      }
    }

    const scope = window as unknown as {
      SpeechRecognition?: typeof FakeRecognition;
      webkitSpeechRecognition?: typeof FakeRecognition;
    };
    scope.SpeechRecognition = FakeRecognition;
    scope.webkitSpeechRecognition = FakeRecognition;
  });

  await loginViaUi(page, USERS.enquiry);
  await page.goto(`/applications/${file.id}`);
  await expect(page.getByTestId('enquiry-form')).toBeVisible();

  const mic = page.getByTestId('notes-mic');
  await expect(mic).toBeEnabled();
  await mic.click();
  await expect(page.getByLabel('যা দেখেছি আর শুনেছি')).toHaveValue(/বাড়িতে গিয়ে দেখলাম/);
});
