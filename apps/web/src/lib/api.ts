import { loadSession } from './session';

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
  if (!response.ok) throw new Error(payload.messageBn || payload.message || 'কাজটা হয়নি।');
  return payload as T;
}
