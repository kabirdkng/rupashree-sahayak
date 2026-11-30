import { api } from '@/lib/api';
import type { Suggestion } from '@/lib/types';

export async function askSuggestion(
  applicationId: string,
  body: { kind: string; reasonIds?: string[]; notes?: string; rejectReason?: string },
): Promise<Suggestion | null> {
  const first = await api<{ status: string; suggestion?: Suggestion; inputHash?: string }>(
    `/applications/${applicationId}/suggestions`,
    { method: 'POST', body },
  );
  if (first.status === 'ready' && first.suggestion) return first.suggestion;
  const hash = first.inputHash;
  if (!hash) return null;
  // The API allows a 20s model call; poll past that with a small margin.
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const poll = await api<{ status: string; suggestion?: Suggestion }>(
      `/applications/${applicationId}/suggestions?kind=${body.kind}&inputHash=${hash}`,
    );
    if (poll.status === 'ready' && poll.suggestion) return poll.suggestion;
  }
  return null;
}

export function guardNote(guardResult: string): string {
  if (guardResult === 'PASSED') return 'এই খসড়া মডেলের। নেওয়ার আগে পড়ে দেখুন। সিদ্ধান্ত আপনার।';
  if (guardResult === 'FAILED_EVIDENCE') return 'নোটে যে কথা খুঁজে পাইনি, সেই উত্তর খালি রাখা হয়েছে। নিজে হ্যাঁ বা না দিন।';
  if (guardResult.startsWith('FAILED')) return 'মডেলের উত্তর গ্রহণ করা যায়নি। হাতে লেখা নমুনা রাখা হয়েছে।';
  return 'মডেল বন্ধ আছে, বা উত্তর আসেনি। হাতে লেখা নমুনা দেখানো হচ্ছে। নিজে পড়ে বদলাতে পারেন।';
}
