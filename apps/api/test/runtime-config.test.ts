import { describe, expect, it } from 'vitest';
import { assertRlsBoundary, assertRuntimeConfig, parseOrigins } from '../src/runtime-config';

const longSecret = 'a'.repeat(32);

describe('production secrets', () => {
  it('accepts a long unique JWT secret and an app password', () => {
    expect(() =>
      assertRuntimeConfig({
        NODE_ENV: 'production',
        JWT_SECRET: longSecret,
        APP_DB_PASSWORD: 'local-app-password',
        WEB_ORIGIN: 'https://app.example',
      }),
    ).not.toThrow();
  });

  it('rejects a short secret, the sample values, and a missing app password', () => {
    expect(() =>
      assertRuntimeConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'ci-test-secret',
        APP_DB_PASSWORD: 'x',
      }),
    ).toThrow(/32/);
    expect(() =>
      assertRuntimeConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'change-me-to-a-long-random-string',
        APP_DB_PASSWORD: 'x',
      }),
    ).toThrow(/sample/);
    expect(() =>
      assertRuntimeConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'put-a-long-random-string-here',
        APP_DB_PASSWORD: 'x',
      }),
    ).toThrow(/sample/);
    expect(() =>
      assertRuntimeConfig({
        NODE_ENV: 'production',
        JWT_SECRET: longSecret,
        WEB_ORIGIN: 'https://app.example',
      }),
    ).toThrow(/APP_DB_PASSWORD/);
  });

  it('requires an HTTPS WEB_ORIGIN in production', () => {
    const base = {
      NODE_ENV: 'production',
      JWT_SECRET: longSecret,
      APP_DB_PASSWORD: 'local-app-password',
    };
    expect(() => assertRuntimeConfig(base)).toThrow(/WEB_ORIGIN/);
    expect(() => assertRuntimeConfig({ ...base, WEB_ORIGIN: 'http://localhost:3000' })).toThrow(
      /HTTPS/,
    );
    expect(() => assertRuntimeConfig({ ...base, WEB_ORIGIN: '*' })).toThrow(/HTTPS/);
    expect(() =>
      assertRuntimeConfig({ ...base, WEB_ORIGIN: 'https://app.example' }),
    ).not.toThrow();
  });

  it('does not apply the production rules outside production', () => {
    expect(() =>
      assertRuntimeConfig({ NODE_ENV: 'development', JWT_SECRET: 'change-me' }),
    ).not.toThrow();
  });
});

describe('CORS origin parsing', () => {
  it('trims spaces, drops empty entries, and keeps the first duplicate', () => {
    expect(parseOrigins(' https://a.example , https://b.example ,, https://a.example , ')).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it('returns an empty list for a missing or blank value', () => {
    expect(parseOrigins(undefined)).toEqual([]);
    expect(parseOrigins('')).toEqual([]);
    expect(parseOrigins(' , ')).toEqual([]);
  });
});

describe('RLS boundary', () => {
  const good = {
    appRole: 'rupashree_app',
    adminRole: 'rupashree',
    appSuperuser: false,
    appBypassRls: false,
  };

  it('accepts a restricted app role that differs from the owner', () => {
    expect(() => assertRlsBoundary(good)).not.toThrow();
  });

  it('rejects the same role for the app and admin pools', () => {
    expect(() =>
      assertRlsBoundary({ ...good, appRole: 'rupashree', adminRole: 'rupashree' }),
    ).toThrow(/different/);
  });

  it('rejects a superuser app role', () => {
    expect(() => assertRlsBoundary({ ...good, appSuperuser: true })).toThrow(/superuser/);
  });

  it('rejects an app role with BYPASSRLS', () => {
    expect(() => assertRlsBoundary({ ...good, appBypassRls: true })).toThrow(/BYPASSRLS/);
  });
});
