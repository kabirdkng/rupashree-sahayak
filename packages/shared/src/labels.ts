import type { AppState, DecisionAction, Role } from './states';

export const STATE_LABELS: Record<AppState, { bn: string; en: string }> = {
  RECEIVED: { bn: 'যাচাইয়ের অপেক্ষায়', en: 'Received' },
  RETURNED_TO_APPLICANT: { bn: 'আবেদনকারীর কাছে ফেরত', en: 'Returned' },
  ACCEPTED: { bn: 'গৃহীত, এনকোয়ারি বাকি', en: 'Accepted' },
  ENQUIRY: { bn: 'এনকোয়ারি চলছে', en: 'Enquiry' },
  AWAITING_SANCTION: { bn: 'অনুমোদনের অপেক্ষায়', en: 'Awaiting sanction' },
  SANCTIONED: { bn: 'অনুমোদিত', en: 'Sanctioned' },
  REJECTED: { bn: 'নামঞ্জুর', en: 'Rejected' },
  SENT_FOR_PAYMENT: { bn: 'পেমেন্টে পাঠানো', en: 'Sent for payment' },
  PAID: { bn: 'টাকা দেওয়া হয়েছে', en: 'Paid' },
};

export const ROLE_LABELS: Record<Role, { bn: string; en: string }> = {
  RECEIVER: { bn: 'গ্রহণকারী কর্মী', en: 'Receiving officer' },
  ENQUIRY_OFFICER: { bn: 'এনকোয়ারি অফিসার', en: 'Extension officer' },
  SANCTIONING_OFFICER: { bn: 'বিডিও', en: 'Block Development Officer' },
  ADMIN: { bn: 'অ্যাডমিন', en: 'Admin' },
};

export const ACTION_LABELS: Record<
  DecisionAction | 'CREATED' | 'AI_SUGGESTION' | 'AI_OUTCOME',
  { bn: string }
> = {
  CREATED: { bn: 'আবেদন নথিভুক্ত করেছেন' },
  ACCEPT: { bn: 'আবেদন গ্রহণ করেছেন' },
  RETURN: { bn: 'আবেদনকারীর কাছে ফেরত দিয়েছেন' },
  ASSIGN: { bn: 'এনকোয়ারি অফিসার ঠিক করেছেন' },
  SUBMIT_ENQUIRY: { bn: 'এনকোয়ারি রিপোর্ট জমা দিয়েছেন' },
  SANCTION: { bn: 'অনুমোদন করেছেন' },
  REJECT: { bn: 'নামঞ্জুর করেছেন' },
  RETURN_TO_ENQUIRY: { bn: 'এনকোয়ারিতে আবার দেখতে পাঠিয়েছেন' },
  SEND_FOR_PAYMENT: { bn: 'পেমেন্টে পাঠিয়েছেন' },
  MARK_PAID: { bn: 'টাকা চলে গেছে বলে নথি করেছেন' },
  AI_SUGGESTION: { bn: 'একটা খসড়া তৈরি হয়েছে' },
  AI_OUTCOME: { bn: 'খসড়া নিয়ে সিদ্ধান্ত' },
};

export const AI_OUTCOME_LABELS: Record<string, string> = {
  ACCEPTED: 'খসড়াটা যেমন ছিল তেমনি রাখা হয়েছে',
  EDITED: 'খসড়াটা বদলে নেওয়া হয়েছে',
  IGNORED: 'খসড়াটা বাদ দেওয়া হয়েছে',
};

/** Reasons a clerk can give when no rule has failed. The letter is editable. */
export const RETURN_REASON_OPTIONS = [
  { id: 'withdrawn', labelBn: 'আবেদনকারী নিজে ফেরত চেয়েছেন' },
  { id: 'duplicate', labelBn: 'আবেদন দুইবার জমা পড়েছে' },
  { id: 'other', labelBn: 'অন্য কারণ — নিচের চিঠিতে লিখুন' },
] as const;

export type ReturnReasonId = (typeof RETURN_REASON_OPTIONS)[number]['id'];

export const DOCUMENT_ITEMS = [
  { id: 'form_signed', labelBn: 'আবেদনপত্রে সই', en: 'Signed application' },
  { id: 'age_proof', labelBn: 'বয়সের প্রমাণ', en: 'Age proof' },
  { id: 'income_cert', labelBn: 'আয়ের প্রমাণপত্র', en: 'Income certificate' },
  { id: 'residence_proof', labelBn: 'পশ্চিমবঙ্গে থাকার প্রমাণ', en: 'Residence proof' },
  { id: 'unmarried_decl', labelBn: 'অবিবাহিত ঘোষণা', en: 'Unmarried declaration' },
  { id: 'bank_passbook', labelBn: 'নিজের নামে পাসবুক', en: 'Passbook in her name' },
  { id: 'marriage_date_proof', labelBn: 'বিয়ের তারিখের প্রমাণ', en: 'Proof of marriage date' },
  { id: 'groom_age_proof', labelBn: 'বরের বয়সের প্রমাণ', en: 'Groom age proof' },
] as const;

export type DocumentId = (typeof DOCUMENT_ITEMS)[number]['id'];

export const ENQUIRY_POINTS = [
  { id: 'unmarried', questionBn: 'আবেদনকারী কি এখন অবিবাহিত?', en: 'Unmarried' },
  { id: 'first_marriage', questionBn: 'এটাই কি তার প্রথম বিয়ে?', en: 'First marriage' },
  { id: 'bride_age', questionBn: 'বিয়ের দিনে কি তার ১৮ বছর পূর্ণ হবে?', en: 'Bride is 18 or older' },
  { id: 'groom_age', questionBn: 'বরের কি ২১ বছর পূর্ণ হবে?', en: 'Groom is 21 or older' },
  { id: 'income', questionBn: 'পরিবারের বছরে আয় কি দেড় লাখ টাকার মধ্যে?', en: 'Income within ₹1.5 lakh' },
  { id: 'residence', questionBn: 'সে কি পশ্চিমবঙ্গের বাসিন্দা?', en: 'Resident of West Bengal' },
  { id: 'marriage_date', questionBn: 'বিয়ে কি আবেদনে লেখা তারিখে, বা তার কাছাকাছি?', en: 'Marriage on or about the stated date' },
  { id: 'electoral_roll', questionBn: 'ভোটার তালিকায় তার বা পরিবারের নাম আছে?', en: 'Name on the electoral roll' },
] as const;

export type EnquiryPointId = (typeof ENQUIRY_POINTS)[number]['id'];

export const SUGGESTION_KINDS = ['RETURN_SLIP', 'ENQUIRY_STRUCTURE', 'CASE_SUMMARY', 'REJECTION_LETTER'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

export const SUGGESTION_KIND_LABELS: Record<SuggestionKind, string> = {
  RETURN_SLIP: 'ফেরতের চিঠি',
  ENQUIRY_STRUCTURE: 'এনকোয়ারির চেকলিস্ট',
  CASE_SUMMARY: 'সংক্ষিপ্ত বিবরণ',
  REJECTION_LETTER: 'নামঞ্জুরের চিঠি',
};
