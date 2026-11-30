import { describe, expect, it } from 'vitest';
import { authoredRejectionLetter, authoredReturnSlip, blankEnquiryPoints } from './copy';
import { assertNoSecrets, bengaliScriptGuard, quoteAppearsInNotes, redactForModel, redactSensitiveNumbers } from './guards';
import { guardCaseSummary, guardEnquiryStructure, guardRejectionLetter, guardReturnSlip } from './schemas';

const notes = 'প্রতিবেশী বললেন মেয়েটির আগে বিয়ে হয়নি। বাড়িতে গিয়ে দেখলাম সে অবিবাহিত। আয়ের কথা বললেন বছরে আশি হাজার।';

describe('Bangla script guard', () => {
  it('accepts plain Bangla and an allowed token', () => {
    expect(bengaliScriptGuard('অ্যাকাউন্ট আপনার একা নামে হতে হবে, আর ব্যাঙ্কের IFSC ঠিক থাকতে হবে।').ok).toBe(true);
  });

  it('rejects Devanagari, English sentences, empty text, and very long text', () => {
    expect(bengaliScriptGuard('कृपया आय प्रमाण पत्र लाइए').ok).toBe(false);
    expect(bengaliScriptGuard('Please bring the income certificate আজই।').ok).toBe(false);
    expect(bengaliScriptGuard('   ').ok).toBe(false);
    expect(bengaliScriptGuard('ক'.repeat(900)).ok).toBe(false);
    expect(bengaliScriptGuard('Only English').ok).toBe(false);
  });

  it('allows a name from the extra list and nothing else in Latin', () => {
    expect(bengaliScriptGuard('Ruma খাতুন, আপনার কাগজ বাকি।', ['Ruma']).ok).toBe(true);
    expect(bengaliScriptGuard('Ruma খাতুন, আপনার কাগজ বাকি।').ok).toBe(false);
  });
});

describe('evidence check', () => {
  it('keeps a point only when the quote is copied from the notes', () => {
    const guarded = guardEnquiryStructure(notes, {
      points: [
        { point: 'unmarried', value: 'TRUE', quote: 'সে অবিবাহিত', noteBn: null },
        { point: 'first_marriage', value: 'TRUE', quote: 'আগে বিয়ে হয়নি', noteBn: 'প্রতিবেশী তাই বললেন' },
        { point: 'income', value: 'TRUE', quote: 'এই বাক্য নোটে নেই', noteBn: null },
        { point: 'bride_age', value: 'NOT_SURE', quote: null, noteBn: null },
      ],
    });
    const unmarried = guarded.output.points.find((point) => point.point === 'unmarried');
    const income = guarded.output.points.find((point) => point.point === 'income');
    const missing = guarded.output.points.find((point) => point.point === 'electoral_roll');
    expect(unmarried).toMatchObject({ value: 'TRUE', quote: 'সে অবিবাহিত' });
    expect(income).toMatchObject({ value: 'NOT_SURE', quote: null });
    expect(missing).toMatchObject({ value: 'NOT_SURE', quote: null });
    expect(guarded.guardResult).toBe('FAILED_EVIDENCE');
    expect(quoteAppearsInNotes(notes, 'আগে   বিয়ে হয়নি')).toBe(true);
    expect(quoteAppearsInNotes(notes, 'বিয়ে')).toBe(false);
  });

  it('drops the whole suggestion when every quote is invented', () => {
    const guarded = guardEnquiryStructure(notes, {
      points: [{ point: 'unmarried', value: 'TRUE', quote: 'একদম নতুন কথা', noteBn: null }],
    });
    expect(guarded.guardResult).toBe('FAILED_EVIDENCE');
    expect(guarded.output.points).toEqual(blankEnquiryPoints());
  });

  it('rejects a schema that is not the enquiry shape', () => {
    expect(guardEnquiryStructure(notes, { hello: 'no' }).guardResult).toBe('FAILED_SCHEMA');
  });
});

describe('return slip, summary, and letter guards', () => {
  it('rejects known-bad model output and keeps the authored slip', () => {
    expect(guardReturnSlip({ paragraphs: ['Please bring income certificate.'] }).ok).toBe(false);
    expect(guardReturnSlip({ paragraphs: ['आय प्रमाण पत्र लाइए।'] }).ok).toBe(false);
    expect(guardReturnSlip({ paragraphs: [] }).ok).toBe(false);
    const fallback = authoredReturnSlip(['income_cert', 'bank_passbook']);
    expect(fallback.paragraphs).toHaveLength(3);
    expect(fallback.textBn).toContain('আয়ের প্রমাণপত্র');
    expect(bengaliScriptGuard(fallback.textBn, [], 1200).ok).toBe(true);
  });

  it('accepts a short Bangla slip and letter', () => {
    const slip = guardReturnSlip({
      paragraphs: ['আপনার আয়ের কাগজ নেই।', 'পঞ্চায়েত থেকে কাগজ এনে আবার আসুন।'],
    });
    expect(slip.ok).toBe(true);
    const letter = authoredRejectionLetter({
      applicantName: 'মৌসুমী বিশ্বাস',
      applicationNo: '001/2026-27',
      reason: 'বিয়ের দিনে বয়স ১৮ হয় না।',
      blockNameBn: 'হরিণঘাটা',
    });
    expect(guardRejectionLetter({ letterBn: letter }).ok).toBe(true);
    expect(guardCaseSummary({ summaryBn: 'মৌসুমী বিশ্বাসের আয় সীমার কাছে। পেমেন্টে ৪ দিন বাকি। ফাইলটা দেখে নিন।' }).ok).toBe(true);
    expect(guardCaseSummary({ summaryBn: 'Income is close to the limit.' }).ok).toBe(false);
  });
});

describe('what is sent to the model', () => {
  it('strips bank, Aadhaar, and EPIC before the prompt is built', () => {
    const redacted = redactForModel(
      {
        applicantName: 'মৌসুমী',
        bank_last4: '4321',
        ifsc: 'SBIN0001234',
        notes: 'পাসবুক 4321 এবং আধার 123456789012। কার্ড ABC1234567। ফোন 9876543210।',
        phone: '9876543210',
      },
      ['4321'],
    );
    const payload = JSON.stringify(redacted);
    expect(payload).not.toContain('4321');
    expect(payload).not.toContain('SBIN0001234');
    expect(payload).not.toContain('123456789012');
    expect(payload).not.toContain('ABC1234567');
    expect(payload).not.toContain('9876543210');
    expect(payload).toContain('মৌসুমী');
    expect(() => assertNoSecrets(payload, ['4321'])).not.toThrow();
    expect(() => assertNoSecrets('account 123456789012', [])).toThrow(/personal number/);
  });

  it('redacts an Aadhaar written with spaces', () => {
    const redacted = redactForModel({ notes: 'আধার 1234 5678 9012 দেওয়া আছে।' });
    const payload = JSON.stringify(redacted);
    expect(payload).not.toContain('1234 5678 9012');
    expect(payload).not.toContain('123456789012');
    expect(payload).toContain('আধার');
    expect(() => assertNoSecrets(payload, [])).not.toThrow();
  });

  it('redacts an Aadhaar written in Bangla digits', () => {
    const redacted = redactForModel({ notes: 'আধার ১২৩৪৫৬৭৮৯০১২।' });
    const payload = JSON.stringify(redacted);
    expect(payload).not.toContain('১২৩৪৫৬৭৮৯০১২');
    expect(payload).not.toContain('123456789012');
    expect(() => assertNoSecrets('নম্বর ১২৩৪ ৫৬৭৮ ৯০১২ আছে', [])).toThrow(/personal number/);
  });

  it('redacts a phone number written with spaces', () => {
    const redacted = redactForModel({ notes: 'ফোন +91 98300 12345।' });
    const payload = JSON.stringify(redacted);
    expect(payload).not.toContain('+91 98300 12345');
    expect(payload).not.toContain('9830012345');
    expect(payload).not.toContain('919830012345');
    expect(() => assertNoSecrets(payload, [])).not.toThrow();
  });

  it('redacts an account number written with dashes', () => {
    const redacted = redactForModel({ notes: 'অ্যাকাউন্ট 1234-567890-123456।' });
    const payload = JSON.stringify(redacted);
    expect(payload).not.toContain('1234-567890-123456');
    expect(payload).not.toContain('1234567890123456');
    expect(() => assertNoSecrets(payload, [])).not.toThrow();
  });

  it.each([
    ['dots in an Aadhaar', '1234.5678.9012', '123456789012'],
    ['dots in a phone', '98300.12345', '9830012345'],
    ['dots in an account', '1234.567890.123456', '1234567890123456'],
    ['a lowercase voter id', 'wbx1234567', 'WBX1234567'],
    ['a spaced voter id', 'WBX 1234567', 'WBX1234567'],
    ['en dashes', '1234\u20135678\u20139012', '123456789012'],
    ['Bangla digits with dots', '১২৩৪.৫৬৭৮.৯০১২', '123456789012'],
    ['slashes', '1234/5678/9012', '123456789012'],
    ['a WB-style id', 'WB/12/123/456789', 'WB12123456789'],
  ])('redacts %s', (_label, raw, compact) => {
    const payload = JSON.stringify(redactForModel({ notes: `নম্বর ${raw} আছে।` }));
    expect(payload).not.toContain(raw);
    expect(payload).not.toContain(compact);
    expect(() => assertNoSecrets(payload, [])).not.toThrow();
  });

  it('redacts numbers split by zero-width characters', () => {
    const raw = `1234\u200B5678\u200C9012\u200D\uFEFF`;
    const payload = JSON.stringify(redactForModel({ notes: raw }));
    expect(payload).not.toContain('123456789012');
    expect(payload).not.toContain('\u200B');
    expect(() => assertNoSecrets(`আধার ${raw}`, [])).toThrow(/personal number/);
  });

  it('does not glue two dates into one number', () => {
    const text = 'কাগজ 30-11-2026 01-12-2026 তারিখের।';
    const redacted = redactSensitiveNumbers(text);
    expect(redacted).toContain('30-11-2026');
    expect(redacted).toContain('01-12-2026');
  });

  it('leaves an application number in place', () => {
    expect(redactSensitiveNumbers('আবেদন 001/2026-27 জমা।')).toContain('001/2026-27');
  });
});
