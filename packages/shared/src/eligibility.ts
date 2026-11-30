import {
  INCOME_LIMIT,
  WINDOW_MAX_DAYS,
  WINDOW_MIN_DAYS,
  ageOn,
  daysBetween,
  daysUntilPayment,
} from './dates';
import { formatBnNumber } from './format';
import { DOCUMENT_ITEMS, type DocumentId } from './labels';
import type { AppState } from './states';

export type RuleSeverity = 'hard' | 'warn';

export type RuleResult = {
  id: string;
  ok: boolean;
  severity: RuleSeverity;
  messageBn: string;
};

export type PersonInput = {
  applicantDob: string;
  groomDob: string;
  familyIncome: number;
  marriageDate: string;
  receivedOn: string;
  bornInWb: boolean;
  residentYears: number | null;
  parentsPermanentResident: boolean;
  unmarriedDeclared: boolean;
  firstMarriageDeclared: boolean;
  bankInOwnName: boolean;
  ifsc: string | null;
  documents: Partial<Record<DocumentId, boolean>>;
  today?: string;
};

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function hardFailures(rules: RuleResult[]): RuleResult[] {
  return rules.filter((rule) => rule.severity === 'hard' && !rule.ok);
}

export function evaluateApplication(input: PersonInput): RuleResult[] {
  const marriage = input.marriageDate.slice(0, 10);
  const received = input.receivedOn.slice(0, 10);
  const brideAge = ageOn(input.applicantDob, marriage);
  const groomAge = ageOn(input.groomDob, marriage);
  const daysBefore = daysBetween(received, marriage);
  const ifsc = (input.ifsc || '').trim().toUpperCase();
  const daysLeft = daysUntilPayment(marriage, input.today);

  const residenceOk =
    input.bornInWb || (input.residentYears ?? 0) >= 5 || input.parentsPermanentResident;

  const rules: RuleResult[] = [
    {
      id: 'bride_age',
      ok: brideAge >= 18,
      severity: 'hard',
      messageBn: brideAge >= 18
        ? `বিয়ের দিনে বয়স ${formatBnNumber(brideAge)} বছর, ১৮ পূর্ণ।`
        : `বিয়ের দিনে বয়স ${formatBnNumber(brideAge)} বছর। ১৮ বছর পূর্ণ না হলে রূপশ্রী মেলে না।`,
    },
    {
      id: 'groom_age',
      ok: groomAge >= 21,
      severity: 'hard',
      messageBn: groomAge >= 21
        ? `বরের বয়স বিয়ের দিনে ${formatBnNumber(groomAge)} বছর।`
        : `বরের বয়স বিয়ের দিনে ${formatBnNumber(groomAge)} বছর। ২১ বছর পূর্ণ হতে হবে।`,
    },
    {
      id: 'income',
      ok: input.familyIncome <= INCOME_LIMIT,
      severity: 'hard',
      messageBn: input.familyIncome <= INCOME_LIMIT
        ? 'বছরে আয় দেড় লাখ টাকার মধ্যে।'
        : 'বছরে আয় দেড় লাখ টাকার বেশি। এই প্রকল্পের টাকা তখন মেলে না।',
    },
    {
      id: 'income_close',
      ok: input.familyIncome < 140_000 || input.familyIncome > INCOME_LIMIT,
      severity: 'warn',
      messageBn:
        input.familyIncome >= 140_000 && input.familyIncome <= INCOME_LIMIT
          ? 'আয় সীমার খুব কাছে। আয়ের কাগজটা আরেকবার মিলিয়ে দেখুন।'
          : 'আয় সীমার কাছে নয়।',
    },
    {
      id: 'residence',
      ok: residenceOk,
      severity: 'hard',
      messageBn: residenceOk
        ? 'পশ্চিমবঙ্গের বাসিন্দা হিসেবে শর্ত মিলছে।'
        : 'জন্ম, ৫ বছর থাকা, বা বাবা-মায়ের স্থায়ী বাসিন্দা — কোনোটাই মিলছে না।',
    },
    {
      id: 'unmarried',
      ok: input.unmarriedDeclared,
      severity: 'hard',
      messageBn: input.unmarriedDeclared
        ? 'অবিবাহিত বলে ঘোষণা আছে।'
        : 'অবিবাহিত না হলে এই প্রকল্প মেলে না।',
    },
    {
      id: 'first_marriage',
      ok: input.firstMarriageDeclared,
      severity: 'hard',
      messageBn: input.firstMarriageDeclared
        ? 'প্রথম বিয়ে বলে ঘোষণা আছে।'
        : 'রূপশ্রী শুধু প্রথম বিয়ের জন্য।',
    },
    {
      id: 'window',
      ok: daysBefore >= WINDOW_MIN_DAYS && daysBefore <= WINDOW_MAX_DAYS,
      severity: 'hard',
      messageBn:
        daysBefore >= WINDOW_MIN_DAYS && daysBefore <= WINDOW_MAX_DAYS
          ? `আবেদন বিয়ের ${formatBnNumber(daysBefore)} দিন আগে এসেছে। ৩০ থেকে ৬০ দিনের মধ্যে।`
          : `আবেদন বিয়ের ${formatBnNumber(daysBefore)} দিন আগে এসেছে। জমা দিতে হয় ৩০ থেকে ৬০ দিন আগে।`,
    },
    {
      id: 'bank',
      ok: input.bankInOwnName && IFSC.test(ifsc),
      severity: 'hard',
      messageBn:
        input.bankInOwnName && IFSC.test(ifsc)
          ? 'অ্যাকাউন্ট নিজের নামে, IFSC আছে।'
          : 'অ্যাকাউন্ট তার নিজের নামে হতে হবে, আর ব্যাঙ্কের IFSC ঠিক থাকতে হবে। টাকা সরাসরি তার অ্যাকাউন্টে যায়।',
    },
    {
      id: 'deadline',
      ok: daysLeft >= 7,
      severity: 'warn',
      messageBn:
        daysLeft < 0
          ? 'পেমেন্টের শেষ তারিখ পেরিয়ে গেছে। বিয়ের অন্তত ৫ দিন আগে টাকা যাওয়ার কথা।'
          : daysLeft < 7
            ? 'পেমেন্টের শেষ তারিখ খুব কাছে। এটা আগে দেখুন।'
            : 'পেমেন্টের সময় এখনও আছে।',
    },
  ];

  for (const item of DOCUMENT_ITEMS) {
    const ok = input.documents[item.id] === true;
    rules.push({
      id: item.id,
      ok,
      severity: 'hard',
      messageBn: ok ? `${item.labelBn} আছে।` : `${item.labelBn} নেই।`,
    });
  }

  return rules;
}

export function waitingReasonBn(input: {
  state: AppState;
  witnessCount?: number | null;
  recommend?: boolean | null;
}): string {
  switch (input.state) {
    case 'RECEIVED':
      return 'প্রাথমিক যাচাই বাকি';
    case 'ACCEPTED':
      return 'এনকোয়ারি অফিসার এখনও ঠিক হয়নি';
    case 'ENQUIRY':
      if (input.witnessCount != null && input.witnessCount < 5) return 'সাক্ষী ৫ জনের কম';
      return 'এনকোয়ারি রিপোর্ট বাকি';
    case 'AWAITING_SANCTION':
      if (input.recommend === false) return 'এনকোয়ারিতে সুপারিশ নেই';
      return 'বিডিওর সিদ্ধান্ত বাকি';
    case 'SANCTIONED':
      return 'পেমেন্টে পাঠানো বাকি';
    case 'SENT_FOR_PAYMENT':
      return 'টাকা এখনও যায়নি';
    case 'RETURNED_TO_APPLICANT':
      return 'আবেদনকারীর কাছে ফেরত';
    case 'REJECTED':
      return 'নামঞ্জুর, আবেদনকারীকে জানানোর চিঠি আছে';
    case 'PAID':
      return 'টাকা চলে গেছে';
    default:
      return 'দেখে নিন';
  }
}

export type CaseFlag = {
  code: string;
  severity: 'info' | 'warn' | 'danger';
  textBn: string;
};

export function caseFlags(input: {
  rules: RuleResult[];
  witnessCount: number | null;
  recommend: boolean | null;
  falsePoints: string[];
  unsurePoints: string[];
  daysLeft: number;
}): CaseFlag[] {
  const flags: CaseFlag[] = [];
  for (const rule of input.rules) {
    if (rule.ok) continue;
    if (rule.id === 'income_close') {
      flags.push({ code: rule.id, severity: 'warn', textBn: rule.messageBn });
      continue;
    }
    if (rule.id === 'deadline') {
      flags.push({
        code: rule.id,
        severity: input.daysLeft < 0 ? 'danger' : 'warn',
        textBn: rule.messageBn,
      });
      continue;
    }
    if (rule.severity === 'hard') {
      flags.push({ code: rule.id, severity: 'danger', textBn: rule.messageBn });
    }
  }
  if (input.witnessCount != null && input.witnessCount < 5) {
    flags.push({
      code: 'witnesses_short',
      severity: 'danger',
      textBn: `সাক্ষী ${formatBnNumber(input.witnessCount)} জন। ফর্মে ৫ জন লাগে।`,
    });
  }
  if (input.recommend === false) {
    flags.push({
      code: 'recommend_no',
      severity: 'danger',
      textBn: 'এনকোয়ারি অফিসার অনুমোদনের সুপারিশ করেননি।',
    });
  }
  if (input.falsePoints.length) {
    flags.push({
      code: 'answer_false',
      severity: 'danger',
      textBn: 'এনকোয়ারির কিছু উত্তর না। ফাইলটা পড়ে দেখুন।',
    });
  }
  if (input.unsurePoints.length) {
    flags.push({
      code: 'answer_unsure',
      severity: 'warn',
      textBn: 'এনকোয়ারির কিছু উত্তর নিশ্চিত নয়।',
    });
  }
  return flags;
}
