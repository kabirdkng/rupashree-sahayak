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
} from '@rupashree/shared';
import { api } from '@/lib/api';
import type { CaseDetail, Meta, Session } from '@/lib/types';
import { EnquiryForm } from './enquiry-form';
import { Sanction } from './sanction';
import { Scrutiny } from './scrutiny';
import { Shell } from './shell';

export function CaseScreen({ session, id }: { session: Session; id: string }) {
  const [app, setApp] = useState<CaseDetail | null>(null);
  const [officers, setOfficers] = useState<Meta['officers']>([]);
  const [officerId, setOfficerId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<CaseDetail>(`/applications/${id}`)
      .then(setApp)
      .catch((reason: Error) => setError(reason.message));
    api<Meta>('/meta')
      .then((meta) => {
        setOfficers(meta.officers);
        if (meta.officers[0]) setOfficerId(meta.officers[0].id);
      })
      .catch(() => undefined);
  }, [id]);

  async function assign() {
    if (!app) return;
    setBusy(true);
    setError('');
    try {
      const next = await api<CaseDetail>(`/applications/${app.id}/assign`, {
        method: 'POST',
        body: { version: app.version, enquiryOfficerId: officerId },
      });
      setApp(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'হয়নি।');
    } finally {
      setBusy(false);
    }
  }

  if (!app) {
    return (
      <Shell session={session}>
        {error ? (
          <div className="banner bad" role="alert">
            {error}
          </div>
        ) : (
          <p>আবেদন খুলছে…</p>
        )}
      </Shell>
    );
  }

  const tone = TERMINAL_STATES.includes(app.state)
    ? 'done'
    : app.daysLeft < 0 || app.daysLeft <= 7
      ? 'danger'
      : app.daysLeft <= 14
        ? 'warn'
        : 'ok';
  const daysText = TERMINAL_STATES.includes(app.state)
    ? STATE_LABELS[app.state].bn
    : daysLeftLabel(app.daysLeft);
  const role = session.user.role;
  const canScrutinise = app.state === 'RECEIVED' && (role === 'RECEIVER' || role === 'ADMIN');
  const canAssign =
    app.state === 'ACCEPTED' &&
    (role === 'RECEIVER' || role === 'SANCTIONING_OFFICER' || role === 'ADMIN');
  const canEnquire = app.state === 'ENQUIRY' && (role === 'ENQUIRY_OFFICER' || role === 'ADMIN');
  const showSanction =
    [
      'AWAITING_SANCTION',
      'SANCTIONED',
      'SENT_FOR_PAYMENT',
      'REJECTED',
      'PAID',
      'RETURNED_TO_APPLICANT',
    ].includes(app.state) ||
    (app.enquiry && !canEnquire);

  return (
    <Shell session={session}>
      <p className="quiet">
        <Link href="/">← তালিকায় ফিরুন</Link>
      </p>
      <div className="case-top">
        <div>
          <h2 className="page case-title">{app.applicantName}</h2>
          <p className="quiet">
            {app.gpNameBn} · {app.villageBn}
          </p>
          <p className="state-line">{STATE_LABELS[app.state].bn}</p>
          <span className="en">{STATE_LABELS[app.state].en}</span>
        </div>
        <div className={`days ${tone}`}>{daysText}</div>
      </div>
      <p className="reason">{app.waitingReason}</p>
      <p className="quiet">
        {formatIdentifier(app.applicationNo)} · বিয়ে {formatBnDate(app.marriageDate)} · শেষ তারিখ{' '}
        {formatBnDate(paymentDeadline(app.marriageDate))} · {daysAtStepLabel(app.daysAtStep)}
      </p>
      <p className="quiet">
        বর: {app.groomName}। অ্যাকাউন্টের শেষ চার সংখ্যা: {app.bankLast4 ?? 'নেই'}। IFSC:{' '}
        {app.ifsc ?? 'নেই'}।
      </p>
      <p>
        <Link href={`/applications/${app.id}/history`}>ইতিহাস দেখুন</Link>
      </p>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      {canScrutinise && <Scrutiny app={app} onChange={setApp} />}
      {canAssign && (
        <section className="card">
          <h2>এনকোয়ারি অফিসার</h2>
          <label className="field">
            <span>কার নামে দেবেন</span>
            <select
              className="full"
              value={officerId}
              onChange={(event) => setOfficerId(event.target.value)}
            >
              {officers.map((officer) => (
                <option key={officer.id} value={officer.id}>
                  {officer.nameBn}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn primary"
            type="button"
            disabled={busy || !officerId}
            onClick={() => void assign()}
          >
            এনকোয়ারিতে পাঠান
          </button>
        </section>
      )}
      {canEnquire && <EnquiryForm app={app} onChange={setApp} />}
      {showSanction && <Sanction app={app} session={session} onChange={setApp} />}
    </Shell>
  );
}
