'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ACTION_LABELS,
  AI_OUTCOME_LABELS,
  STATE_LABELS,
  SUGGESTION_KIND_LABELS,
  formatBnDateTime,
  type SuggestionKind,
} from '@rupashree/shared';
import { api } from '@/lib/api';
import type { Session } from '@/lib/types';
import { Shell } from './shell';

type EventRow = {
  id: string;
  type: string;
  fromState: string | null;
  toState: string | null;
  payload: {
    letterTextBn?: string | null;
    note?: string | null;
    noteBn?: string;
    kind?: string;
    guardResult?: string;
    outcome?: string;
  };
  createdAt: string;
  actorId: string | null;
  actorNameBn: string | null;
};

export function History({ session, id }: { session: Session; id: string }) {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<EventRow[]>(`/applications/${id}/events`)
      .then(setEvents)
      .catch((reason: Error) => setError(reason.message));
  }, [id]);

  return (
    <Shell session={session}>
      <p className="quiet">
        <Link href={`/applications/${id}`}>← আবেদনে ফিরুন</Link>
      </p>
      <h2 className="page">ইতিহাস</h2>
      <p className="lede">কে কী করেছেন, কখন। খসড়া আলাদা করে দেখানো। এটা মুছে ফেলা যায় না।</p>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      <ol className="timeline" data-testid="history-list">
        {events?.map((event) => {
          const label =
            ACTION_LABELS[event.type as keyof typeof ACTION_LABELS]?.bn ?? event.type;
          const who = event.actorNameBn ?? 'সহায়ক';
          const kind =
            event.payload.kind && event.payload.kind in SUGGESTION_KIND_LABELS
              ? SUGGESTION_KIND_LABELS[event.payload.kind as SuggestionKind]
              : '';
          return (
            <li key={event.id}>
              <strong>{who}</strong> {label}
              {kind ? ` (${kind})` : ''}
              <div className="when">{formatBnDateTime(event.createdAt)}</div>
              {event.fromState && event.toState && event.fromState !== event.toState && (
                <div className="quiet">
                  {STATE_LABELS[event.fromState as keyof typeof STATE_LABELS]?.bn} →{' '}
                  {STATE_LABELS[event.toState as keyof typeof STATE_LABELS]?.bn}
                </div>
              )}
              {event.type.startsWith('AI') && (
                <div className="banner">এটা খসড়া। আবেদন এতে নিজে থেকে এগোয় না।</div>
              )}
              {event.payload.outcome && (
                <p className="quiet">
                  {AI_OUTCOME_LABELS[event.payload.outcome] ?? event.payload.outcome}
                </p>
              )}
              {event.payload.note && <p>{event.payload.note}</p>}
              {event.payload.letterTextBn && (
                <div className="letter">{event.payload.letterTextBn}</div>
              )}
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}
