import { loadSession } from './session';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Network drops and server errors are worth retrying. A 4xx will not succeed on the next try. */
export function shouldKeepInOutbox(error: unknown): boolean {
  if (error instanceof ApiError) return error.status >= 500;
  return error instanceof Error && error.message.includes('নেটওয়ার্ক');
}

export function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const session = loadSession();
  const token = options.token ?? session?.token;
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new Error('নেটওয়ার্ক নেই। একটু পরে আবার চেষ্টা করুন।');
  }
  if (response.status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth/login')) {
    window.localStorage.removeItem('rupashree.session');
    window.location.href = '/login';
  }
  const payload = (await response.json().catch(() => ({}))) as { messageBn?: string; message?: string };
  if (!response.ok) throw new ApiError(response.status, payload.messageBn || payload.message || 'কাজটা হয়নি।');
  return payload as T;
}
