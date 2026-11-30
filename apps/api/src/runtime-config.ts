/** Sample values that have appeared in the README or .env.example. Production must not keep them. */
export const SAMPLE_JWT_SECRETS = [
  'change-me',
  'change-me-to-a-long-random-string',
  'put-a-long-random-string-here',
];

/** Split a comma-separated allow-list, trimming blanks and dropping duplicates. */
export function parseOrigins(value: string | undefined): string[] {
  if (!value) return [];
  const origins = new Set<string>();
  for (const part of value.split(',')) {
    const origin = part.trim();
    if (origin) origins.add(origin);
  }
  return [...origins];
}

/** The exact browser origins allowed for CORS and for cookie-authenticated writes. */
export function allowedWebOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return parseOrigins(env.WEB_ORIGIN || 'http://localhost:3000');
}

export type RlsBoundary = {
  appRole: string;
  adminRole: string;
  appSuperuser: boolean;
  appBypassRls: boolean;
};

/**
 * Refuse to start when the app pool could bypass row-level security. The app pool must be a
 * different, non-superuser role without BYPASSRLS; otherwise block isolation is not enforced.
 */
export function assertRlsBoundary(input: RlsBoundary): void {
  if (input.appRole === input.adminRole) {
    throw new Error(
      'RLS is not enforced: DATABASE_URL and DATABASE_ADMIN_URL must use different Postgres roles',
    );
  }
  if (input.appSuperuser) {
    throw new Error('RLS is not enforced: the app role must not be a superuser');
  }
  if (input.appBypassRls) {
    throw new Error('RLS is not enforced: the app role must not have BYPASSRLS');
  }
}

export function assertRuntimeConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  const secret = env.JWT_SECRET ?? '';
  if (secret.length < 32 || SAMPLE_JWT_SECRETS.includes(secret)) {
    throw new Error('JWT_SECRET must be at least 32 characters and must not be a sample value');
  }
  if (!env.APP_DB_PASSWORD) {
    throw new Error('APP_DB_PASSWORD is required in production');
  }
  const origins = parseOrigins(env.WEB_ORIGIN);
  if (origins.length === 0) {
    throw new Error('WEB_ORIGIN is required in production');
  }
  if (origins.some((origin) => origin === '*' || !origin.startsWith('https://'))) {
    throw new Error('WEB_ORIGIN must be one or more HTTPS origins in production');
  }
}
