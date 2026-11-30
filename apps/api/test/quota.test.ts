import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SUGGESTION_DAILY_LIMIT,
  isAtOrOverQuota,
  suggestionDailyLimit,
} from '../src/suggestions/quota';

describe('suggestion quota helpers', () => {
  it('uses a default of 50 when the env value is missing or malformed', () => {
    expect(DEFAULT_SUGGESTION_DAILY_LIMIT).toBe(50);
    expect(suggestionDailyLimit({})).toBe(50);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: '' })).toBe(50);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: '  ' })).toBe(50);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: 'many' })).toBe(50);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: '-1' })).toBe(50);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: '2.5' })).toBe(50);
  });

  it('accepts a whole, non-negative override', () => {
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: '1' })).toBe(1);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: '0' })).toBe(0);
    expect(suggestionDailyLimit({ SUGGESTION_DAILY_LIMIT: ' 75 ' })).toBe(75);
  });

  it('is at the limit on the boundary, not one past it', () => {
    expect(isAtOrOverQuota(0, 1)).toBe(false);
    expect(isAtOrOverQuota(1, 1)).toBe(true);
    expect(isAtOrOverQuota(2, 1)).toBe(true);
    expect(isAtOrOverQuota(49, 50)).toBe(false);
    expect(isAtOrOverQuota(50, 50)).toBe(true);
  });

  it('treats a zero limit as no allowance', () => {
    expect(isAtOrOverQuota(0, 0)).toBe(true);
  });
});
