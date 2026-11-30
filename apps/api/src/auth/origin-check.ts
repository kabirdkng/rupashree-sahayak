const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function isStateChanging(method: string | undefined): boolean {
  return STATE_CHANGING_METHODS.has((method ?? 'GET').toUpperCase());
}

/**
 * CSRF backstop for cookie-authenticated writes. `SameSite=Lax` is the primary control;
 * a present Origin must still match the allow-list. CLI and server-to-server callers send
 * no Origin, so they stay allowed.
 */
export function isAllowedOrigin(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true;
  return allowedOrigins.includes(origin);
}
