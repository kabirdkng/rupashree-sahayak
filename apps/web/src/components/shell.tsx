'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ROLE_LABELS } from '@rupashree/shared';
import { api } from '@/lib/api';
import { listOutbox, removeOutbox } from '@/lib/offline';
import { clearSession } from '@/lib/session';
import type { Session } from '@/lib/types';

export function Shell({ session, children }: { session: Session; children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const flush = () => {
      void listOutbox().then(async (items) => {
        for (const item of items) {
          try {
            await api(`/applications/${item.applicationId}/enquiry`, { method: 'POST', body: item.body });
            await removeOutbox(item.id);
          } catch (error) {
            const message = error instanceof Error ? error.message : '';
            if (!message.includes('নেটওয়ার্ক')) break;
          }
        }
      });
    };
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, []);

  return (
    <>
      <header className="topbar">
        <h1>রূপশ্রী সহায়ক</h1>
        <p className="who">
          {session.user.nameBn}
          <span className="en">{ROLE_LABELS[session.user.role].bn} · {ROLE_LABELS[session.user.role].en}</span>
        </p>
        <nav>
          <Link href="/">তালিকা</Link>
          {session.user.role === 'RECEIVER' && <Link href="/applications/new">নতুন আবেদন</Link>}
          {session.user.role !== 'ENQUIRY_OFFICER' && <Link href="/metrics">হিসাব</Link>}
          <button
            className="linkish"
            type="button"
            onClick={() => {
              clearSession();
              router.replace('/login');
            }}
          >
            বেরোন
          </button>
        </nav>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
