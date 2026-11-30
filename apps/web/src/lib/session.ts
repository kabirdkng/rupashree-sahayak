import type { Session } from './types';

const KEY = 'rupashree.session';

/** Drop a legacy `{ token, user }` value. The browser must never keep the token. */
function stripToken(raw: string): { session: Session; migrated: boolean } | null {
  try {
    const parsed = JSON.parse(raw) as { token?: unknown; user?: Session['user'] };
    if (!parsed.user || typeof parsed.user !== 'object') return null;
    return { session: { user: parsed.user }, migrated: 'token' in parsed };
  } catch {
    return null;
  }
}

export function loadSession(): Session | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  const loaded = stripToken(raw);
  if (!loaded) return null;
  if (loaded.migrated) saveSession(loaded.session);
  return loaded.session;
}

export function saveSession(session: Session) {
  window.localStorage.setItem(KEY, JSON.stringify({ user: session.user }));
}

export function clearSession() {
  window.localStorage.removeItem(KEY);
}
