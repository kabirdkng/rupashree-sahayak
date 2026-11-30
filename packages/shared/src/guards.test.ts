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

  const hidden = [
    ['plain Aadhaar', '123456789012'],
    ['spaced Aadhaar', '1234 5678 9012'],
    ['double spaces', '1234  5678  9012'],
    ['spaces around dots', '1234 . 5678 . 9012'],
    ['dots', '1234.5678.9012'],
    ['slashes', '1234/5678/9012'],
    ['hyphens', '1234-5678-9012'],
    ['en dashes', '1234\u20135678\u20139012'],
    ['underscores', '1234_5678_9012'],
    ['commas', '1234,5678,9012'],
    ['middle dots', '1234\u00b75678\u00b79012'],
    ['pipes', '1234|5678|9012'],
    ['dandas', '1234\u09645678\u09649012'],
    ['Bangla digits', '১২৩৪৫৬৭৮৯০১২'],
    ['Bangla digits with spaces', '১২৩৪ ৫৬৭৮ ৯০১২'],
    ['Bangla digits with dots', '১২৩৪.৫৬৭৮.৯০১২'],
    ['Devanagari digits', '\u0967\u0968\u0969\u096a \u096b\u096c\u096d\u096e \u096f\u0966\u0967\u0968'],
    ['full-width digits', '\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18\uff19\uff10\uff11\uff12'],
    ['Arabic-Indic digits', '\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\u0660\u0661\u0662'],
    ['zero-width splits', '1234\u200b5678\u200c9012\u200d\ufeff'],
    ['phone with spaces', '+91 98300 12345'],
    ['phone with dots', '98300.12345'],
    ['phone with a double space', '98300  12345'],
    ['phone in brackets', '(98300) 12345'],
    ['plain phone', '9876543210'],
    ['dashed account', '1234-567890-123456'],
    ['dotted account', '1234.567890.123456'],
    ['UID prefix', 'UID 123456789012'],
    ['UID with groups', 'UID 1234 5678 9012'],
    ['VID prefix', 'VID 123456789012'],
    ['Mob prefix', 'Mob 9830012345'],
    ['Tel prefix', 'Tel 98300 12345'],
    ['Acc prefix', 'Acc 12345678901234'],
    ['SBI prefix', 'SBI 123456789012'],
    ['WB style id', 'WB/12/123/456789'],
    ['lowercase EPIC', 'wbx1234567'],
    ['spaced EPIC', 'WBX 1234567'],
    ['EPIC with spaces between the letters', 'W B X 1234567'],
    ['compact EPIC', 'ABC1234567'],
    ['Bangla digits across lines', '১২৩৪\n৫৬৭৮\n৯০১২'],
    ['a phone across a line break', '98300\n12345'],
    ['an EPIC across a line break', 'WBX\n1234567'],
    ['digits across CRLF', '1234\r\n5678\r\n9012'],
    ['digits across a unicode line separator', '1234\u20285678\u20289012'],
    ['a fake comma grouping', '1234,5678,9012'],
    ['an Indian amount of 10 digits', '1,23,45,67,890'],
  ] as const;

  it.each(hidden)('redacts %s', (_label, raw) => {
    const redacted = redactSensitiveNumbers(`নোট ${raw} শেষ।`);
    expect(redacted).not.toContain(raw);
    expect(redacted).toContain('[বাদ]');
    expect(() => assertNoSecrets(redacted, [])).not.toThrow();
    expect(() => assertNoSecrets(raw, [])).toThrow(/personal number/);
  });

  it.each([
    ['a date pair', 'কাগজ 30-11-2026 01-12-2026 তারিখের।', ['30-11-2026', '01-12-2026']],
    ['a slash date', 'বিয়ে 30/11/2026।', ['30/11/2026']],
    ['an application number', 'আবেদন 001/2026-27 জমা।', ['001/2026-27']],
    ['a four-digit application number', 'আবেদন 1000/2026-27 জমা।', ['1000/2026-27']],
    ['a Bangla-digit application number', 'আবেদন ০০১/২০২৬-২৭ জমা।', ['০০১/২০২৬-২৭']],
    ['a dotted date', 'বিয়ে 18.01.2027।', ['18.01.2027']],
    ['a Bangla dotted date', 'বিয়ে ১৮.০১.২০২৭।', ['১৮.০১.২০২৭']],
    ['an ISO date', 'বিয়ে 2027-01-18।', ['2027-01-18']],
    ['a time', 'সকাল 10:30 এ।', ['10:30']],
    ['a date and an amount', '18/01/2027 ২৫,০০০ টাকা', ['18/01/2027', '২৫,০০০']],
    ['two Indian amounts', '২৫,০০০ / ১,২০,০০০', ['২৫,০০০', '১,২০,০০০']],
    ['an amount and a financial year', '₹1,20,000 (2025-26)', ['1,20,000', '2025-26']],
    ['two dates with a comma', '18/01/2027, 19/01/2027', ['18/01/2027', '19/01/2027']],
    ['two Bangla times', '১০:৩০, ১২:৪৫', ['১০:৩০', '১২:৪৫']],
    ['a 9-digit Indian amount', 'টাকা 12,34,56,789।', ['12,34,56,789']],
    ['a pin beside a date', '18/01/2027 741235', ['18/01/2027', '741235']],
  ])('keeps %s', (_label, text, parts) => {
    const redacted = redactSensitiveNumbers(text);
    for (const part of parts) expect(redacted).toContain(part);
    expect(redacted).not.toContain('[বাদ]');
  });

  it.each([
    ['a pin beside a year', 'পিন 741235, 2026 সাল।', ['741235'], ['2026']],
    ['a pin beside a financial year', 'পিন 741235 (2025-26)।', ['741235'], ['2025-26']],
    ['a pin beside a time', 'সময় 741235 10:30 এ।', ['741235'], ['10:30']],
    ['two pins beside each other', 'পিন 741235, 741236।', ['741235', '741236'], []],
    ['a 13-digit spaced run', 'নম্বর 1234567 2026 12 শেষ।', ['1234567', '2026', '12'], []],
    ['an 18-digit spaced run', 'নম্বর 123456 2026 12345678 শেষ।', ['123456', '2026', '12345678'], []],
  ])('drops %s and keeps the neighbour', (_label, text, gone, kept) => {
    const redacted = redactSensitiveNumbers(text);
    for (const part of gone) expect(redacted).not.toContain(part);
    for (const part of kept) expect(redacted).toContain(part);
    expect(redacted).toContain('[বাদ]');
  });
});
