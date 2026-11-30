import { describe, expect, it } from 'vitest';
import { assertRuntimeConfig } from '../src/runtime-config';

const longSecret = 'a'.repeat(32);

describe('production secrets', () => {
  it('accepts a long unique JWT secret and an app password', () => {
    expect(() => assertRuntimeConfig({ NODE_ENV: 'production', JWT_SECRET: longSecret, APP_DB_PASSWORD: 'local-app-password' })).not.toThrow();
  });

  it('rejects a short secret, the sample values, and a missing app password', () => {
    expect(() => assertRuntimeConfig({ NODE_ENV: 'production', JWT_SECRET: 'ci-test-secret', APP_DB_PASSWORD: 'x' })).toThrow(/32/);
    expect(() => assertRuntimeConfig({ NODE_ENV: 'production', JWT_SECRET: 'change-me-to-a-long-random-string', APP_DB_PASSWORD: 'x' })).toThrow(/sample/);
    expect(() => assertRuntimeConfig({ NODE_ENV: 'production', JWT_SECRET: 'put-a-long-random-string-here', APP_DB_PASSWORD: 'x' })).toThrow(/sample/);
    expect(() => assertRuntimeConfig({ NODE_ENV: 'production', JWT_SECRET: longSecret })).toThrow(/APP_DB_PASSWORD/);
  });

  it('does not apply the production rules outside production', () => {
    expect(() => assertRuntimeConfig({ NODE_ENV: 'development', JWT_SECRET: 'change-me' })).not.toThrow();
  });
});
