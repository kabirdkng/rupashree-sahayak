import { formatBnAmount, formatBnNumber } from './format';
import { GRANT_AMOUNT } from './dates';
import { ENQUIRY_POINTS, type EnquiryPointId } from './labels';

export const PROMPT_VERSION = '2026-11-30.1';
export const RULES_VERSION = '2026-11-30.1';

/** Hand-written sentences. These are the fallback, and the model is only asked to make them warmer. */
export const RETURN_SENTENCES: Record<string, string> = {
  form_signed: 'আবেদনপত্রে আপনার সই নেই। সই করে নিয়ে আসুন।',
  age_proof: 'বয়সের প্রমাণের কাগজ লাগবে। জন্মের সার্টিফিকেট, স্কুলের কাগজ, বা ভোটার কার্ড চলবে।',
  income_cert: 'আয়ের প্রমাণপত্র নেই। পঞ্চায়েত বা ব্লক থেকে আয়ের কাগজ এনে দিন।',
  residence_proof: 'পশ্চিমবঙ্গে থাকার প্রমাণের কাগজ দিতে হবে।',
  unmarried_decl: 'আপনি এখন অবিবাহিত, এই কথা লেখা ঘোষণা সই করে দিন।',
  bank_passbook: 'আপনার নিজের নামে ব্যাঙ্কের পাসবুক লাগবে। টাকা সরাসরি আপনার অ্যাকাউন্টে যাবে।',
  marriage_date_proof: 'বিয়ের তারিখের প্রমাণ দিন, যেমন আমন্ত্রণপত্র।',
  groom_age_proof: 'বরের বয়সের প্রমাণ দিন। বরের বয়স ২১ বছর পূর্ণ হতে হবে।',
  window: 'আবেদন বিয়ের ৩০ থেকে ৬০ দিন আগে জমা দিতে হয়। তারিখ মিলিয়ে আবার আসুন।',
  bride_age: 'বিয়ের দিনে আপনার বয়স ১৮ বছর পূর্ণ হতে হবে।',
  groom_age: 'বরের বয়স ২১ বছর পূর্ণ হতে হবে।',
  income: 'পরিবারের বছরে আয় দেড় লাখ টাকার বেশি হলে এই প্রকল্পের টাকা মেলে না।',
  residence: 'পশ্চিমবঙ্গে জন্ম, বা ৫ বছর থাকা, বা বাবা-মায়ের স্থায়ী বাসিন্দা হওয়ার প্রমাণ লাগবে।',
  unmarried: 'এই প্রকল্প শুধু তাদের জন্য যাদের এখনও বিয়ে হয়নি।',
  first_marriage: 'এই প্রকল্প শুধু প্রথম বিয়ের জন্য।',
  bank: 'অ্যাকাউন্ট আপনার একা নামে হতে হবে, আর ব্যাঙ্কের IFSC ঠিক থাকতে হবে।',
  deadline: 'পেমেন্টের সময় প্রায় শেষ। কাগজ থাকলে দ্রুত নিয়ে আসুন।',
  withdrawn: 'আপনি নিজে আবেদন ফেরত চেয়েছেন বলে এটি ফেরত দেওয়া হচ্ছে।',
  duplicate: 'এই আবেদন আগে জমা পড়েছে। তাই দ্বিতীয় কপিটি ফেরত দেওয়া হচ্ছে।',
  other: 'আবেদনটি ফেরত দেওয়া হচ্ছে। কারণ নিচে লেখা আছে।',
};

export function authoredReturnSlip(reasonIds: string[]): { paragraphs: string[]; textBn: string } {
  const lines = reasonIds
    .map((id) => RETURN_SENTENCES[id])
    .filter((line): line is string => Boolean(line));
  const administrative =
    reasonIds.length > 0 &&
    reasonIds.every((id) => id === 'withdrawn' || id === 'duplicate' || id === 'other');
  if (administrative) {
    const paragraphs = lines.length ? lines : ['আবেদনটি ফেরত দেওয়া হচ্ছে।'];
    return { paragraphs, textBn: paragraphs.join('\n\n') };
  }
  const paragraphs = [
    'আপনার রূপশ্রীর আবেদন এখন ফেরত যাচ্ছে। নিচের জিনিসগুলো গুছিয়ে আবার ব্লক অফিসে আসুন।',
    lines.length ? lines.join(' ') : 'কাগজপত্র মিলিয়ে আবার আসুন।',
    'আগের সব কাগজ সঙ্গে আনবেন। একটা বাদ পড়লে আবার ফেরত যেতে হতে পারে।',
  ];
  return { paragraphs, textBn: paragraphs.join('\n\n') };
}

export function authoredRejectionLetter(input: {
  applicantName: string;
  applicationNo: string;
  reason: string;
  blockNameBn: string;
}): string {
  return [
    `${input.applicantName},`,
    '',
    `আপনার রূপশ্রী প্রকল্পের আবেদন (নম্বর ${input.applicationNo}) মঞ্জুর হয়নি।`,
    '',
    `কারণ: ${input.reason.trim() || 'যাচাইয়ে শর্ত মিলছে না।'}`,
    '',
    'কথা বুঝতে অসুবিধা হলে ব্লক অফিসে এসে খোঁজ নিতে পারেন।',
    '',
    `বিডিও, ${input.blockNameBn}`,
  ].join('\n');
}

export function blankEnquiryPoints(): {
  point: EnquiryPointId;
  value: 'NOT_SURE';
  quote: null;
  noteBn: null;
}[] {
  return ENQUIRY_POINTS.map((point) => ({
    point: point.id,
    value: 'NOT_SURE' as const,
    quote: null,
    noteBn: null,
  }));
}

export type SummaryInput = {
  applicantName: string;
  gpNameBn: string;
  villageBn: string;
  income: number;
  daysLeft: number;
  witnessCount: number | null;
  recommend: boolean | null;
  problems: string[];
};

export function authoredCaseSummary(input: SummaryInput): string {
  const where = `${input.villageBn}, ${input.gpNameBn}`;
  const money = formatBnAmount(input.income);
  const grant = formatBnAmount(GRANT_AMOUNT);
  let time = `পেমেন্টে এখনও ${formatBnNumber(input.daysLeft)} দিন আছে।`;
  if (input.daysLeft < 0)
    time = `পেমেন্টের সময় ${formatBnNumber(Math.abs(input.daysLeft))} দিন আগেই শেষ।`;
  else if (input.daysLeft === 0) time = 'পেমেন্টের শেষ দিন আজ।';
  else if (input.daysLeft <= 7) time = `পেমেন্টে মাত্র ${formatBnNumber(input.daysLeft)} দিন বাকি।`;

  let enquiry = 'এনকোয়ারি রিপোর্ট এখনও আসেনি।';
  if (input.recommend === true) enquiry = 'এনকোয়ারি অফিসার অনুমোদনের সুপারিশ করেছেন।';
  if (input.recommend === false) enquiry = 'এনকোয়ারি অফিসার অনুমোদনের সুপারিশ করেননি।';
  if (input.witnessCount != null && input.witnessCount < 5) {
    enquiry += ` সাক্ষী ${formatBnNumber(input.witnessCount)} জন, ৫ জন লাগে।`;
  }

  const problem = input.problems.length
    ? `খেয়াল করার কথা: ${input.problems.join(' ')}`
    : 'নিয়মে বড় কোনো ফাঁক দেখা যাচ্ছে না। তবু পুরো ফাইলটা দেখে নিন।';

  return `${input.applicantName}, ${where}। পরিবারের বছরে আয় ${money}। অনুমোদন হলে ${grant} তার নিজের অ্যাকাউন্টে যাবে। ${time} ${enquiry} ${problem}`;
}
