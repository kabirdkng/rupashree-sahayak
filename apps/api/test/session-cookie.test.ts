import { afterEach, describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  buildSessionCookie,
  clearSessionCookie,
  readSessionCookie,
} from '../src/auth/session-cookie';

const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
});

describe('session cookie', () => {
  it('sets the cookie without Secure outside production', () => {
    process.env.NODE_ENV = 'test';
    const cookie = buildSessionCookie('token-value');
    expect(cookie).toContain(`${SESSION_COOKIE}=token-value`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);
    expect(SESSION_MAX_AGE_SECONDS).toBe(43_200);
    expect(cookie).not.toContain('Secure');
  });

  it('adds Secure in production', () => {
    process.env.NODE_ENV = 'production';
    expect(buildSessionCookie('token-value')).toContain('; Secure');
  });

  it('expires the cookie on logout', () => {
    process.env.NODE_ENV = 'test';
    const cookie = clearSessionCookie();
    expect(cookie.startsWith(`${SESSION_COOKIE}=;`)).toBe(true);
    expect(cookie).toContain('Max-Age=0');
    expect(cookie).toContain('HttpOnly');
  });

  it('reads the session cookie from a cookie header', () => {
    expect(readSessionCookie(`${SESSION_COOKIE}=abc.def.ghi; other=1`)).toBe('abc.def.ghi');
    expect(readSessionCookie(`other=1; ${SESSION_COOKIE}=abc.def.ghi`)).toBe('abc.def.ghi');
    expect(readSessionCookie(`${SESSION_COOKIE}=`)).toBe('');
    expect(readSessionCookie('other=1')).toBeNull();
    expect(readSessionCookie(undefined)).toBeNull();
  });
});
