import { HttpStatus } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { LoginThrottleService, LoginThrottledException } from '../src/auth/login-throttle.service';

const MINUTE = 60_000;

function createLimiter(overrides: { maxEntries?: number } = {}) {
  let now = 0;
  const limiter = new LoginThrottleService(() => now, {
    maxAttempts: 5,
    windowMs: 15 * MINUTE,
    lockMs: 15 * MINUTE,
    maxEntries: overrides.maxEntries ?? 100,
  });
  return {
    limiter,
    advance(milliseconds: number) {
      now += milliseconds;
    },
  };
}

describe('LoginThrottleService', () => {
  it('locks a key after five failures with a Bangla 429 and Retry-After value', () => {
    const { limiter } = createLimiter();
    for (let attempt = 0; attempt < 5; attempt += 1)
      limiter.recordFailure('receiver\u0000127.0.0.1');

    let caught: unknown;
    try {
      limiter.assertAllowed('receiver\u0000127.0.0.1');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(LoginThrottledException);
    const locked = caught as LoginThrottledException;
    expect(locked.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(locked.retryAfterSeconds).toBe(15 * 60);
    const body = locked.getResponse() as { messageBn?: string };
    expect(body.messageBn).toMatch(/[\u0980-\u09FF]/);
    expect(body.messageBn).toContain('১৫ মিনিট');
  });

  it('clears the counter after a successful login', () => {
    const { limiter } = createLimiter();
    for (let attempt = 0; attempt < 4; attempt += 1)
      limiter.recordFailure('receiver\u0000127.0.0.1');
    limiter.recordSuccess('receiver\u0000127.0.0.1');

    for (let attempt = 0; attempt < 4; attempt += 1)
      limiter.recordFailure('receiver\u0000127.0.0.1');
    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).not.toThrow();

    limiter.recordFailure('receiver\u0000127.0.0.1');
    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).toThrow(LoginThrottledException);
  });

  it('starts a fresh window once the window expires', () => {
    const { limiter, advance } = createLimiter();
    for (let attempt = 0; attempt < 4; attempt += 1)
      limiter.recordFailure('receiver\u0000127.0.0.1');
    advance(15 * MINUTE + 1);

    limiter.recordFailure('receiver\u0000127.0.0.1');
    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).not.toThrow();
  });

  it('lifts the lock when the lockout expires', () => {
    const { limiter, advance } = createLimiter();
    for (let attempt = 0; attempt < 5; attempt += 1)
      limiter.recordFailure('receiver\u0000127.0.0.1');
    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).toThrow(LoginThrottledException);

    advance(15 * MINUTE + 1);
    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).not.toThrow();

    limiter.recordFailure('receiver\u0000127.0.0.1');
    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).not.toThrow();
  });

  it('keeps separate keys independent', () => {
    const { limiter } = createLimiter();
    for (let attempt = 0; attempt < 5; attempt += 1)
      limiter.recordFailure('receiver\u0000127.0.0.1');

    expect(() => limiter.assertAllowed('receiver\u0000127.0.0.1')).toThrow(LoginThrottledException);
    expect(() => limiter.assertAllowed('receiver\u000010.0.0.2')).not.toThrow();
    expect(() => limiter.assertAllowed('bdo\u0000127.0.0.1')).not.toThrow();
  });

  it('prunes expired entries so the map stays bounded', () => {
    const { limiter, advance } = createLimiter({ maxEntries: 3 });
    limiter.recordFailure('one');
    limiter.recordFailure('two');
    limiter.recordFailure('three');
    expect(limiter.size).toBe(3);

    advance(15 * MINUTE + 1);
    limiter.recordFailure('four');
    expect(limiter.size).toBe(1);
  });
});
