import { SIGN_IN_AGAIN_NOTE, outboxAction } from './outbox-policy';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Keep the queued report on 401, and retry network and server failures. */
export function shouldKeepInOutbox(error: unknown): boolean {
  const status = error instanceof ApiError ? error.status : undefined;
  const message = error instanceof Error ? error.message : '';
  const action = outboxAction(status, message);
  return action === 'keep' || action === 'retry';
}

export function apiBase(): string {
  // Same-origin proxy configured in next.config.ts. The browser never calls the API host
  // directly, so the session cookie is same-site and CORS is not involved.
  return '/api';
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method: options.method ?? 'GET',
      // The session is an HttpOnly cookie. Bearer auth stays available to tests and CLI.
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new Error('নেটওয়ার্ক নেই। একটু পরে আবার চেষ্টা করুন।');
  }
  const payload = (await response.json().catch(() => ({}))) as {
    messageBn?: string;
    message?: string;
  };
  if (response.status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth/login')) {
    window.sessionStorage.setItem('rupashree.outboxNote', SIGN_IN_AGAIN_NOTE);
    window.localStorage.removeItem('rupashree.session');
    window.location.href = '/login';
  }
  if (!response.ok)
    throw new ApiError(response.status, payload.messageBn || payload.message || 'কাজটা হয়নি।');
  return payload as T;
}
