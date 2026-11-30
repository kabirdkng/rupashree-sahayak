'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ROLE_LABELS } from '@rupashree/shared';
import { ApiError, api, shouldKeepInOutbox } from '@/lib/api';
import { DROPPED_UNOWNED_NOTE, SIGN_IN_AGAIN_NOTE } from '@/lib/outbox-policy';
import { listOutbox, removeOutbox } from '@/lib/offline';
import { clearSession } from '@/lib/session';
import type { Session } from '@/lib/types';

export function Shell({ session, children }: { session: Session; children: React.ReactNode }) {
  const router = useRouter();
  const [outboxNote, setOutboxNote] = useState('');
  useEffect(() => {
    const flush = () => {
      void listOutbox(session.user.id, session.user.role).then(async ({ items, dropped }) => {
        const failed: string[] = [];
        if (dropped) failed.push(DROPPED_UNOWNED_NOTE);
        for (const item of items) {
          try {
            await api(`/applications/${item.applicationId}/enquiry`, {
              method: 'POST',
              body: item.body,
            });
            await removeOutbox(item.id);
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              setOutboxNote(SIGN_IN_AGAIN_NOTE);
              break;
            }
            if (shouldKeepInOutbox(error)) break;
            await removeOutbox(item.id);
            failed.push(error instanceof Error ? error.message : 'জমা হয়নি।');
          }
        }
        if (failed.length) setOutboxNote(failed.join(' '));
      });
    };
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [session.user.id, session.user.role]);

  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // The cookie may already be gone or the network offline; clear the display user anyway.
    } finally {
      clearSession();
      router.replace('/login');
    }
  }

  return (
    <>
      <header className="topbar">
        <h1>রূপশ্রী সহায়ক</h1>
        <p className="who">
          {session.user.nameBn}
          <span className="en">
            {ROLE_LABELS[session.user.role].bn} · {ROLE_LABELS[session.user.role].en}
          </span>
        </p>
        <nav>
          <Link href="/">তালিকা</Link>
          {session.user.role === 'RECEIVER' && <Link href="/applications/new">নতুন আবেদন</Link>}
          {session.user.role !== 'ENQUIRY_OFFICER' && <Link href="/metrics">হিসাব</Link>}
          <button className="linkish" type="button" onClick={() => void signOut()}>
            বেরোন
          </button>
        </nav>
      </header>
      <main className="wrap">
        {outboxNote && (
          <div className="banner bad" role="alert">
            {outboxNote}
          </div>
        )}
        {children}
      </main>
    </>
  );
}
