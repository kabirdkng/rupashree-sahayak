'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  STATE_LABELS,
  TERMINAL_STATES,
  daysAtStepLabel,
  daysLeftLabel,
  formatBnDate,
  formatIdentifier,
  paymentDeadline,
  type AppState,
} from '@rupashree/shared';
import { api } from '@/lib/api';
import type { ListItem, Meta, Session } from '@/lib/types';
import { Shell } from './shell';

const FILTERS = [
  { id: 'open', label: 'খোলা আবেদন' },
  { id: 'mine', label: 'আমার কাজ' },
  { id: 'overdue', label: 'সময় পেরিয়ে গেছে' },
  { id: 'returned', label: 'ফেরত যাওয়া' },
  { id: 'all', label: 'সব' },
];

export function Overview({ session }: { session: Session }) {
  const [filter, setFilter] = useState('open');
  const [gpId, setGpId] = useState('');
  const [meta, setMeta] = useState<Meta | null>(null);
  const [rows, setRows] = useState<ListItem[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Meta>('/meta')
      .then(setMeta)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ filter });
    if (gpId) params.set('gpId', gpId);
    api<ListItem[]>(`/applications?${params.toString()}`)
      .then(setRows)
      .catch((reason: Error) => setError(reason.message));
  }, [filter, gpId]);

  return (
    <Shell session={session}>
      <h2 className="page" data-testid="overview-heading">
        আজ কী আগে দেখবেন
      </h2>
      <p className="lede">
        {meta?.block ? `${meta.block.nameBn} ব্লক, ${meta.block.districtBn}` : 'ব্লক'}। পেমেন্টের শেষ
        তারিখ ধরে সাজানো, বিয়ের ৫ দিন আগে। এখানে কোনো মডেল কাজ করে না।
      </p>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      <div className="filters" role="group" aria-label="আবেদনের ছাঁকনি">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={filter === item.id ? 'on' : ''}
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>গ্রাম পঞ্চায়েত</span>
        <select className="full" value={gpId} onChange={(event) => setGpId(event.target.value)}>
          <option value="">সব পঞ্চায়েত</option>
          {meta?.gps.map((gp) => (
            <option key={gp.id} value={gp.id}>
              {gp.nameBn}
            </option>
          ))}
        </select>
      </label>
      {rows === null && <p>তালিকা আসছে…</p>}
      {rows?.length === 0 && <div className="card">এই ছাঁকে কোনো আবেদন নেই।</div>}
      {rows?.map((item) => {
        const badge = deadlineBadge(item.state, item.daysLeft);
        return (
          <Link
            key={item.id}
            href={`/applications/${item.id}`}
            className="card"
            data-testid="case-card"
          >
            <div className="case-top">
              <div>
                <h2>{item.applicantName}</h2>
                <p className="quiet">
                  {item.gpNameBn} · {item.villageBn}
                </p>
                <p className="state-line">{STATE_LABELS[item.state].bn}</p>
                <span className="en">{STATE_LABELS[item.state].en}</span>
              </div>
              <div className={badge.className} data-testid="days-left">
                {badge.text}
              </div>
            </div>
            <p className="reason">{item.waitingReason}</p>
            <p className="quiet">{daysAtStepLabel(item.daysAtStep)}</p>
            <p className="quiet">
              {formatIdentifier(item.applicationNo)} · বিয়ে {formatBnDate(item.marriageDate)} · শেষ
              তারিখ {formatBnDate(paymentDeadline(item.marriageDate))}
            </p>
          </Link>
        );
      })}
    </Shell>
  );
}

function deadlineBadge(state: AppState, daysLeft: number): { className: string; text: string } {
  if (TERMINAL_STATES.includes(state)) {
    return { className: 'days done', text: STATE_LABELS[state].bn };
  }
  const tone = daysLeft < 0 || daysLeft <= 7 ? 'danger' : daysLeft <= 14 ? 'warn' : 'ok';
  return { className: `days ${tone}`, text: daysLeftLabel(daysLeft) };
}
