import { describe, expect, it } from 'vitest';
import { isRealISODate, parseISODate } from './dates';

describe('isRealISODate', () => {
  it('accepts real calendar dates in the supported years', () => {
    expect(isRealISODate('2026-01-01')).toBe(true);
    expect(isRealISODate('2026-12-31')).toBe(true);
    expect(isRealISODate('2024-02-29')).toBe(true);
    expect(isRealISODate('1900-01-01')).toBe(true);
    expect(isRealISODate('2100-12-31')).toBe(true);
  });

  it('rejects days that the calendar does not have', () => {
    expect(isRealISODate('2026-02-29')).toBe(false);
    expect(isRealISODate('2025-02-29')).toBe(false);
    expect(isRealISODate('2026-04-31')).toBe(false);
    expect(isRealISODate('2026-01-32')).toBe(false);
    expect(isRealISODate('2026-01-00')).toBe(false);
  });

  it('rejects impossible months and years outside 1900-2100', () => {
    expect(isRealISODate('2026-13-01')).toBe(false);
    expect(isRealISODate('2026-00-10')).toBe(false);
    expect(isRealISODate('1899-12-31')).toBe(false);
    expect(isRealISODate('2101-01-01')).toBe(false);
  });

  it('requires exactly YYYY-MM-DD', () => {
    expect(isRealISODate('2026-1-01')).toBe(false);
    expect(isRealISODate('2026-01-1')).toBe(false);
    expect(isRealISODate('2026-01-01T10:30:00Z')).toBe(false);
    expect(isRealISODate('01/01/2026')).toBe(false);
    expect(isRealISODate('')).toBe(false);
  });
});

describe('parseISODate', () => {
  it('parses a real date, and ignores a time suffix', () => {
    expect(parseISODate('2026-01-01')).toBe(Date.UTC(2026, 0, 1));
    expect(parseISODate('2024-02-29')).toBe(Date.UTC(2024, 1, 29));
    expect(parseISODate('2026-01-01T10:30:00Z')).toBe(Date.UTC(2026, 0, 1));
  });

  it('throws instead of letting Date.UTC roll a bad date over', () => {
    expect(() => parseISODate('2026-02-29')).toThrow(/Bad date/);
    expect(() => parseISODate('2026-13-01')).toThrow(/Bad date/);
    expect(() => parseISODate('2026-01-32')).toThrow(/Bad date/);
    expect(() => parseISODate('2026-01-00')).toThrow(/Bad date/);
    expect(() => parseISODate('not-a-date')).toThrow(/Bad date/);
  });
});
