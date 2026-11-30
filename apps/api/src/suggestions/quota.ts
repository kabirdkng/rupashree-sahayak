/** Daily suggestion quota. One clock: the Asia/Kolkata calendar day. */

export const DEFAULT_SUGGESTION_DAILY_LIMIT = 50;

/** Reads `SUGGESTION_DAILY_LIMIT`. Missing or malformed values use the default. */
export function suggestionDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.SUGGESTION_DAILY_LIMIT?.trim();
  if (!raw) return DEFAULT_SUGGESTION_DAILY_LIMIT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) return DEFAULT_SUGGESTION_DAILY_LIMIT;
  return value;
}

/** True when the user has already used the day's allowance. */
export function isAtOrOverQuota(count: number, limit: number): boolean {
  return count >= limit;
}
