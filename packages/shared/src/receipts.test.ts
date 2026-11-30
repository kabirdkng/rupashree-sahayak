import { describe, expect, it } from 'vitest';
import { formatReceiptNo, nextReceiptSerial, parseReceiptSerial } from './receipts';

describe('receipt serials', () => {
  it('reads the numeric serial from a receipt number', () => {
    expect(parseReceiptSerial('001/2026-27')).toBe(1);
    expect(parseReceiptSerial('999/2026-27')).toBe(999);
    expect(parseReceiptSerial('1000/2026-27')).toBe(1000);
  });

  it('returns null for anything that is not a receipt number', () => {
    expect(parseReceiptSerial('')).toBeNull();
    expect(parseReceiptSerial('abc')).toBeNull();
    expect(parseReceiptSerial('001')).toBeNull();
    expect(parseReceiptSerial('/2026-27')).toBeNull();
    expect(parseReceiptSerial('001/2026')).toBeNull();
    expect(parseReceiptSerial('001/2026-27x')).toBeNull();
  });

  it('formats at least three digits and grows past 999', () => {
    expect(formatReceiptNo(1, '2026-27')).toBe('001/2026-27');
    expect(formatReceiptNo(42, '2025-26')).toBe('042/2025-26');
    expect(formatReceiptNo(999, '2026-27')).toBe('999/2026-27');
    expect(formatReceiptNo(1000, '2026-27')).toBe('1000/2026-27');
    expect(formatReceiptNo(1001, '2026-27')).toBe('1001/2026-27');
  });
});

describe('nextReceiptSerial', () => {
  it('starts at 1 and follows the highest serial', () => {
    expect(nextReceiptSerial([])).toBe(1);
    expect(nextReceiptSerial(['001/2026-27', '002/2026-27'])).toBe(3);
    expect(nextReceiptSerial(['999/2026-27'])).toBe(1000);
  });

  it('rolls 999 -> 1000 -> 1001 instead of colliding on a text sort', () => {
    expect(nextReceiptSerial(['999/2026-27', '1000/2026-27'])).toBe(1001);
    // "999" sorts after "1000" as text, so a text-max would return 1000 again.
    expect(nextReceiptSerial(['1000/2026-27', '999/2026-27'])).toBe(1001);
  });

  it('ignores values that are not receipt numbers', () => {
    expect(nextReceiptSerial(['001/2026-27', 'draft', '', '1000/2026-27'])).toBe(1001);
  });
});
