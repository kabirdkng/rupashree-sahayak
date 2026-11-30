/** Sample values that have appeared in the README or .env.example. Production must not keep them. */
export const SAMPLE_JWT_SECRETS = [
  'change-me',
  'change-me-to-a-long-random-string',
  'put-a-long-random-string-here',
];

export function assertRuntimeConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  const secret = env.JWT_SECRET ?? '';
  if (secret.length < 32 || SAMPLE_JWT_SECRETS.includes(secret)) {
    throw new Error('JWT_SECRET must be at least 32 characters and must not be a sample value');
  }
  if (!env.APP_DB_PASSWORD) {
    throw new Error('APP_DB_PASSWORD is required in production');
  }
}
