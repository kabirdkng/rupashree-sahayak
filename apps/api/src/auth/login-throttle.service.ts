import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { formatBnNumber } from '@rupashree/shared';

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MINUTES = 15;
const DEFAULT_LOCK_MINUTES = 15;
const DEFAULT_MAX_ENTRIES = 10_000;

export type LoginThrottleOptions = {
  maxAttempts?: number;
  windowMs?: number;
  lockMs?: number;
  maxEntries?: number;
};

type ThrottleEntry = {
  windowStart: number;
  failures: number;
  lockedUntil: number;
};

/** 429 with a `Retry-After` header so the client knows when to try again. */
export class LoginThrottledException extends HttpException {
  constructor(
    readonly retryAfterSeconds: number,
    messageBn: string,
  ) {
    super({ message: 'Too many login attempts', messageBn }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * In-memory fixed-window limiter for login attempts, keyed by normalized username and
 * client IP. Counters live in this process only: with more than one API instance each
 * instance keeps its own window, so move the counters to Redis/Postgres before scaling out.
 */
@Injectable()
export class LoginThrottleService {
  private readonly entries = new Map<string, ThrottleEntry>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly lockMs: number;
  private readonly maxEntries: number;
  private operations = 0;

  constructor(
    private readonly now: () => number = Date.now,
    options: LoginThrottleOptions = {},
  ) {
    this.maxAttempts =
      options.maxAttempts ?? positiveInteger(process.env.LOGIN_MAX_ATTEMPTS, DEFAULT_MAX_ATTEMPTS);
    this.windowMs =
      options.windowMs ??
      positiveInteger(process.env.LOGIN_WINDOW_MINUTES, DEFAULT_WINDOW_MINUTES) * 60_000;
    this.lockMs =
      options.lockMs ??
      positiveInteger(process.env.LOGIN_LOCK_MINUTES, DEFAULT_LOCK_MINUTES) * 60_000;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  }

  /** Number of tracked keys. Exposed for tests and operational assertions. */
  get size(): number {
    return this.entries.size;
  }

  /** Throw 429 when the key is locked. Call before the password hash comparison. */
  assertAllowed(key: string): void {
    const now = this.now();
    this.prune(now);
    const entry = this.liveEntry(key, now);
    if (!entry || entry.lockedUntil <= now) return;
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
    throw new LoginThrottledException(retryAfterSeconds, this.lockMessageBn());
  }

  /** Count one failed credential check. The fifth failure starts the lockout. */
  recordFailure(key: string): void {
    const now = this.now();
    this.prune(now);
    let entry = this.liveEntry(key, now);
    if (entry && entry.lockedUntil > now) return;
    if (!entry) {
      entry = { windowStart: now, failures: 0, lockedUntil: 0 };
      this.entries.set(key, entry);
    }
    entry.failures += 1;
    if (entry.failures >= this.maxAttempts) entry.lockedUntil = now + this.lockMs;
  }

  /** Clear the window after a successful login. */
  recordSuccess(key: string): void {
    this.entries.delete(key);
  }

  private liveEntry(key: string, now: number): ThrottleEntry | undefined {
    const entry = this.entries.get(key);
    if (entry && this.isExpired(entry, now)) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  /**
   * Drop expired windows so unique keys cannot grow the map forever. Runs on every 64th
   * operation, and always when the map reaches its cap; at the cap the oldest keys are
   * evicted too.
   */
  private prune(now: number): void {
    this.operations += 1;
    const atCap = this.entries.size >= this.maxEntries;
    if (!atCap && this.operations % 64 !== 0) return;
    for (const [key, entry] of this.entries) {
      if (this.isExpired(entry, now)) this.entries.delete(key);
    }
    if (this.entries.size < this.maxEntries) return;
    const overflow = this.entries.size - this.maxEntries + 1;
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (removed >= overflow) break;
      this.entries.delete(key);
      removed += 1;
    }
  }

  private isExpired(entry: ThrottleEntry, now: number): boolean {
    if (entry.lockedUntil > 0) return entry.lockedUntil <= now;
    return entry.windowStart + this.windowMs <= now;
  }

  private lockMessageBn(): string {
    const minutes = Math.max(1, Math.ceil(this.lockMs / 60_000));
    return `অনেকবার ভুল হয়েছে। ${formatBnNumber(minutes)} মিনিট পরে আবার চেষ্টা করুন।`;
  }
}
