'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { loadSession } from '@/lib/session';
import type { Session } from '@/lib/types';

export function Gate({ children }: { children: (session: Session) => React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    const current = loadSession();
    if (!current) router.replace('/login');
    else setSession(current);
  }, [router]);
  if (!session) return <p className="wrap">খুলছে…</p>;
  return children(session);
}
