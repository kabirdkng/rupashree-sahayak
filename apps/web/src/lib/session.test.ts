import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSession, saveSession } from './session';
import type { SessionUser } from './types';

const KEY = 'rupashree.session';
const user: SessionUser = {
  id: 'user-1',
  username: 'receiver',
  role: 'RECEIVER',
  blockId: 'block-1',
  nameBn: 'রেখা সরকার',
};

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

let storage: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browser session storage', () => {
  it('never writes the token', () => {
    saveSession({ user });
    expect(JSON.parse(storage.getItem(KEY) as string)).toEqual({ user });
  });

  it('strips a token left by the old localStorage session', () => {
    storage.setItem(KEY, JSON.stringify({ token: 'old-jwt', user }));

    expect(loadSession()).toEqual({ user });
    expect(JSON.parse(storage.getItem(KEY) as string)).toEqual({ user });
    expect(storage.getItem(KEY)).not.toContain('old-jwt');
  });

  it('ignores a value without a user', () => {
    storage.setItem(KEY, JSON.stringify({ token: 'old-jwt' }));
    expect(loadSession()).toBeNull();
  });
});
