'use client';

import { useEffect, useState } from 'react';
import { STATE_LABELS, formatBnNumber, type AppState } from '@rupashree/shared';
import { api } from '@/lib/api';
import type { Session } from '@/lib/types';
import { Shell } from './shell';

type Metrics = {
  paidOnTime: { onTime: number; late: number; pct: number | null };
  medianDays: Array<{ id: string; labelBn: string; days: number | null }>;
  backlog: Array<{ state: AppState; count: number; oldestDays: number }>;
  returnReasons: Array<{ id: string; labelBn: string; count: number }>;
  enquiryReturns: number;
  ai: {
    passed: number;
    fallback: number;
    failed: number;
    accepted: number;
    edited: number;
    ignored: number;
  };
};

export function MetricsView({ session }: { session: Session }) {
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Metrics>('/metrics')
      .then(setData)
      .catch((reason: Error) => setError(reason.message));
  }, []);
  return (
    <Shell session={session}>
      <h2 className="page">হিসাব</h2>
      <p className="lede">
        সব সংখ্যা এই ব্লকের ঘটনা থেকে। মূল মাপ: অনুমোদিত টাকা বিয়ের অন্তত ৫ দিন আগে গেছে কি না।
      </p>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      {data && (
        <>
          <section className="card">
            <p className="quiet">সময়মতো পেমেন্ট</p>
            <p className="stat">
              {data.paidOnTime.pct == null ? '—' : `${formatBnNumber(data.paidOnTime.pct)}%`}
            </p>
            <p>
              সময়মতো {formatBnNumber(data.paidOnTime.onTime)}টি, দেরিতে{' '}
              {formatBnNumber(data.paidOnTime.late)}টি।
            </p>
          </section>
          <section className="card">
            <h3>ধাপে কত দিন, মাঝামাঝি</h3>
            {data.medianDays.map((row) => (
              <p key={row.id}>
                {row.labelBn}:{' '}
                {row.days == null ? 'এখনও হিসাব হয়নি' : `${formatBnNumber(row.days)} দিন`}
              </p>
            ))}
          </section>
          <section className="card">
            <h3>কোথায় জমে আছে</h3>
            {data.backlog.map((row) => (
              <p key={row.state}>
                {STATE_LABELS[row.state].bn}: {formatBnNumber(row.count)}টি, সবচেয়ে পুরনো{' '}
                {formatBnNumber(row.oldestDays)} দিন
              </p>
            ))}
            <p>বিডিও এনকোয়ারিতে ফেরত পাঠিয়েছেন {formatBnNumber(data.enquiryReturns)} বার।</p>
          </section>
          <section className="card">
            <h3>ফেরতের কারণ</h3>
            {data.returnReasons.length === 0 && <p>এখনও ফেরতের হিসাব নেই।</p>}
            {data.returnReasons.map((row) => (
              <p key={row.id}>
                {row.labelBn}: {formatBnNumber(row.count)}
              </p>
            ))}
          </section>
          <section className="card">
            <h3>খসড়া কেমন কাজে লাগছে</h3>
            <p>
              মডেল যে খসড়া দিয়েছে {formatBnNumber(data.ai.passed)}টি। হাতে লেখা নমুনা{' '}
              {formatBnNumber(data.ai.fallback)}টি। বাতিল {formatBnNumber(data.ai.failed)}টি।
            </p>
            <p>
              কর্মী অপরিবর্তিত রেখেছেন {formatBnNumber(data.ai.accepted)}, বদলেছেন{' '}
              {formatBnNumber(data.ai.edited)}, সরিয়ে রেখেছেন {formatBnNumber(data.ai.ignored)}।
            </p>
          </section>
        </>
      )}
    </Shell>
  );
}
