import { describe, expect, it } from 'vitest';
import { addDaysISO, ageOn, daysUntilPayment, financialYear, paymentDeadline } from './dates';
import { evaluateApplication, hardFailures, waitingReasonBn, type PersonInput } from './eligibility';
import { DOCUMENT_ITEMS } from './labels';
import { daysLeftLabel, formatBnAmount, formatBnDate, formatBnDateTime, formatIdentifier } from './format';

function eligible(overrides: Partial<PersonInput> = {}): PersonInput {
  const documents = Object.fromEntries(DOCUMENT_ITEMS.map((item) => [item.id, true]));
  return {
    applicantDob: '2004-01-15',
    groomDob: '2000-06-01',
    familyIncome: 96_000,
    marriageDate: '2027-01-20',
    receivedOn: '2026-12-05',
    bornInWb: true,
    residentYears: null,
    parentsPermanentResident: false,
    unmarriedDeclared: true,
    firstMarriageDeclared: true,
    bankInOwnName: true,
    ifsc: 'SBIN0001234',
    documents,
    today: '2026-12-01',
    ...overrides,
  };
}

describe('eligibility and deadlines', () => {
  it('passes a clean application inside the 30 to 60 day window', () => {
    const rules = evaluateApplication(eligible());
    expect(hardFailures(rules)).toEqual([]);
    expect(daysBetweenSafe('2026-12-05', '2027-01-20')).toBe(46);
  });

  it('treats the 30th and 60th day as inside the window, and the days outside as failures', () => {
    expect(hardFailures(evaluateApplication(eligible({ receivedOn: '2026-12-21' }))).map((rule) => rule.id)).not.toContain('window');
    expect(hardFailures(evaluateApplication(eligible({ receivedOn: '2026-11-21' }))).map((rule) => rule.id)).not.toContain('window');
    expect(hardFailures(evaluateApplication(eligible({ receivedOn: '2026-12-22' }))).map((rule) => rule.id)).toContain('window');
    expect(hardFailures(evaluateApplication(eligible({ receivedOn: '2026-11-20' }))).map((rule) => rule.id)).toContain('window');
  });

  it('requires the bride to be 18 and the groom 21 on the marriage date itself', () => {
    expect(ageOn('2008-12-12', '2026-12-12')).toBe(18);
    expect(ageOn('2008-12-12', '2026-12-11')).toBe(17);
    expect(hardFailures(evaluateApplication(eligible({ applicantDob: '2009-01-21' }))).map((rule) => rule.id)).toContain('bride_age');
    expect(hardFailures(evaluateApplication(eligible({ applicantDob: '2009-01-20' }))).map((rule) => rule.id)).not.toContain('bride_age');
    expect(hardFailures(evaluateApplication(eligible({ groomDob: '2006-01-21' }))).map((rule) => rule.id)).toContain('groom_age');
    expect(hardFailures(evaluateApplication(eligible({ groomDob: '2006-01-20' }))).map((rule) => rule.id)).not.toContain('groom_age');
  });

  it('caps family income at 1.5 lakh and warns when it is close', () => {
    expect(hardFailures(evaluateApplication(eligible({ familyIncome: 150_000 }))).map((rule) => rule.id)).not.toContain('income');
    expect(hardFailures(evaluateApplication(eligible({ familyIncome: 150_001 }))).map((rule) => rule.id)).toContain('income');
    const close = evaluateApplication(eligible({ familyIncome: 145_000 }));
    expect(close.find((rule) => rule.id === 'income_close')?.ok).toBe(false);
    expect(close.find((rule) => rule.id === 'income')?.ok).toBe(true);
  });

  it('accepts any one of the three residence routes', () => {
    const base = { bornInWb: false, residentYears: 0, parentsPermanentResident: false };
    expect(hardFailures(evaluateApplication(eligible(base))).map((rule) => rule.id)).toContain('residence');
    expect(hardFailures(evaluateApplication(eligible({ ...base, bornInWb: true })))).toEqual([]);
    expect(hardFailures(evaluateApplication(eligible({ ...base, residentYears: 5 })))).toEqual([]);
    expect(hardFailures(evaluateApplication(eligible({ ...base, residentYears: 4 }))).map((rule) => rule.id)).toContain('residence');
    expect(hardFailures(evaluateApplication(eligible({ ...base, parentsPermanentResident: true })))).toEqual([]);
  });

  it('fails unmarried, first marriage, bank, and a missing document', () => {
    const rules = hardFailures(
      evaluateApplication(
        eligible({
          unmarriedDeclared: false,
          firstMarriageDeclared: false,
          bankInOwnName: false,
          ifsc: 'bad',
          documents: { ...eligible().documents, income_cert: false },
        }),
      ),
    ).map((rule) => rule.id);
    expect(rules).toEqual(expect.arrayContaining(['unmarried', 'first_marriage', 'bank', 'income_cert']));
  });

  it('sets the payment deadline five days before the marriage', () => {
    expect(paymentDeadline('2027-01-20')).toBe('2027-01-15');
    expect(daysUntilPayment('2027-01-20', '2027-01-15')).toBe(0);
    expect(daysUntilPayment('2027-01-20', '2027-01-16')).toBe(-1);
    expect(addDaysISO('2027-01-20', -5)).toBe('2027-01-15');
  });

  it('names what the file is waiting on', () => {
    expect(waitingReasonBn({ state: 'RECEIVED' })).toBe('প্রাথমিক যাচাই বাকি');
    expect(waitingReasonBn({ state: 'ENQUIRY', witnessCount: 3 })).toBe('সাক্ষী ৫ জনের কম');
    expect(waitingReasonBn({ state: 'ENQUIRY', witnessCount: 5 })).toBe('এনকোয়ারি রিপোর্ট বাকি');
    expect(waitingReasonBn({ state: 'AWAITING_SANCTION', recommend: false })).toBe('এনকোয়ারিতে সুপারিশ নেই');
  });

  it('shows amounts and dates in Bangla digits and leaves identifiers alone', () => {
    expect(formatBnAmount(25_000)).toBe('২৫,০০০ টাকা');
    expect(formatBnDate('2026-12-12')).toContain('২০২৬');
    expect(daysLeftLabel(12)).toBe('১২ দিন বাকি');
    expect(daysLeftLabel(-2)).toBe('২ দিন দেরি হয়ে গেছে');
    expect(formatIdentifier('001/2026-27')).toBe('001/2026-27');
    expect(formatBnDateTime('2026-11-30T11:48:00Z')).not.toMatch(/[A-Za-z]/);
    expect(financialYear('2026-11-30')).toBe('2026-27');
    expect(financialYear('2026-03-31')).toBe('2025-26');
  });
});

function daysBetweenSafe(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}
