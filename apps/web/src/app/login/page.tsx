'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { saveSession } from '@/lib/session';
import type { LoginResult } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = window.sessionStorage.getItem('rupashree.outboxNote');
    if (!saved) return;
    setNotice(saved);
    window.sessionStorage.removeItem('rupashree.outboxNote');
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<LoginResult>('/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      saveSession({ user: result.user });
      router.replace('/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ঢুকতে পারিনি।');
      setBusy(false);
    }
  }

  return (
    <main className="wrap">
      <form className="card login-card" onSubmit={(event) => void submit(event)}>
        <h1 className="login-title">রূপশ্রী সহায়ক</h1>
        <p>হরিণঘাটা ব্লক · আবেদন যাচাই, এনকোয়ারি, অনুমোদন</p>
        {notice && <div className="banner">{notice}</div>}
        {error && (
          <div className="banner bad" role="alert">
            {error}
          </div>
        )}
        <label className="field">
          <span>ব্যবহারকারীর নাম</span>
          <input
            className="full"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <label className="field">
          <span>পাসওয়ার্ড</span>
          <input
            className="full"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button className="btn primary block" type="submit" disabled={busy}>
          ঢুকুন
        </button>
        <p className="hint">পরীক্ষার অ্যাকাউন্ট: receiver, enquiry, bdo। পাসওয়ার্ড README-তে।</p>
      </form>
    </main>
  );
}
