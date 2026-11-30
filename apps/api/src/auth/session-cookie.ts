/** Name of the browser session cookie. The JWT stays server-set and HttpOnly. */
export const SESSION_COOKIE = 'rupashree_session';

/** 12 hours, the same lifetime as the signed JWT. */
export const SESSION_MAX_AGE_SECONDS = 43_200;

function isSecure(): boolean {
  return process.env.NODE_ENV === 'production';
}

/** Serialize the login cookie. `Secure` is production-only so local HTTP works. */
export function buildSessionCookie(token: string): string {
  const secure = isSecure() ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`;
}

/** Clear the cookie even when the request carried no valid session. */
export function clearSessionCookie(): string {
  const secure = isSecure() ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/** Read one cookie value without pulling in a cookie-parsing dependency. */
export function readSessionCookie(header: string | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    return part.slice(separator + 1).trim();
  }
  return null;
}
