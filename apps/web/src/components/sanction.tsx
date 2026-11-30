'use client';

import { useState } from 'react';
import {
  ENQUIRY_POINTS,
  STATE_LABELS,
  authoredRejectionLetter,
  formatBnAmount,
} from '@rupashree/shared';
import { api } from '@/lib/api';
import type { CaseDetail, Session, Suggestion } from '@/lib/types';
import { askSuggestion, guardNote } from './suggest';

export function Sanction({
  app,
  session,
  onChange,
}: {
  app: CaseDetail;
  session: Session;
  onChange: (next: CaseDetail) => void;
}) {
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [letter, setLetter] = useState('');
  const [summary, setSummary] = useState<Suggestion | null>(null);
  const [letterSuggestion, setLetterSuggestion] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const template = authoredRejectionLetter({
    applicantName: app.applicantName,
    applicationNo: app.applicationNo,
    reason: reason || 'যাচাইয়ে শর্ত মিলছে না।',
    blockNameBn: app.blockNameBn || 'ব্লক',
  });

  async function act(
    action: 'SANCTION' | 'REJECT' | 'RETURN_TO_ENQUIRY' | 'SEND_FOR_PAYMENT' | 'MARK_PAID',
  ) {
    setBusy(true);
    setError('');
    try {
      const text = letter || template;
      const outcome = letterSuggestion
        ? text.trim() === letterSuggestion.output.letterBn?.trim()
          ? 'ACCEPTED'
          : text.trim() === template.trim()
            ? 'IGNORED'
            : 'EDITED'
        : undefined;
      const next = await api<CaseDetail>(`/applications/${app.id}/decisions`, {
        method: 'POST',
        body: {
          action,
          version: app.version,
          note: action === 'REJECT' ? note || reason || undefined : note || undefined,
          letterTextBn: action === 'REJECT' ? text : undefined,
          suggestionId: action === 'REJECT' ? letterSuggestion?.id : summary?.id,
          suggestionOutcome: action === 'REJECT' ? outcome : undefined,
        },
      });
      onChange(next);
    } catch (reasonError) {
      setError(reasonError instanceof Error ? reasonError.message : 'হয়নি।');
    } finally {
      setBusy(false);
    }
  }

  async function draftSummary() {
    setBusy(true);
    setError('');
    try {
      setSummary(await askSuggestion(app.id, { kind: 'CASE_SUMMARY' }));
    } catch (reasonError) {
      setError(reasonError instanceof Error ? reasonError.message : 'সারাংশ আসেনি।');
    } finally {
      setBusy(false);
    }
  }

  async function draftLetter() {
    setBusy(true);
    setError('');
    try {
      const next = await askSuggestion(app.id, {
        kind: 'REJECTION_LETTER',
        rejectReason: reason || note,
      });
      setLetterSuggestion(next);
      if (next?.output.letterBn && !letter) setLetter(next.output.letterBn);
    } catch (reasonError) {
      setError(reasonError instanceof Error ? reasonError.message : 'চিঠি আসেনি।');
    } finally {
      setBusy(false);
    }
  }

  const canDecide = session.user.role === 'SANCTIONING_OFFICER' || session.user.role === 'ADMIN';

  return (
    <section className="card" data-testid="sanction-panel">
      <h2>অনুমোদন</h2>
      <span className="en">Sanction</span>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      <p data-testid="case-summary">
        {summary?.guardResult === 'PASSED' && summary.output.summaryBn
          ? summary.output.summaryBn
          : app.summaryBn}
      </p>
      {summary && <div className="banner">{guardNote(summary.guardResult)}</div>}
      <button className="btn" type="button" disabled={busy} onClick={() => void draftSummary()}>
        আরেকটু ছোট সারাংশ চাই
      </button>
      <h3>খেয়াল করার কথা</h3>
      {app.flags.length === 0 && <p>নিয়মে বড় ফাঁক দেখা যাচ্ছে না। তবু ফাইলটা দেখে নিন।</p>}
      {app.flags.map((flag) => (
        <div key={flag.code} className={`flag ${flag.severity}`}>
          {flag.textBn}
        </div>
      ))}
      <p>
        ঘোষিত আয় {formatBnAmount(app.familyIncome)}। অনুমোদন হলে {formatBnAmount(25000)}।
      </p>
      {app.enquiry && (
        <>
          <h3>এনকোয়ারির উত্তর</h3>
          <p>
            সুপারিশ: {app.enquiry.recommend ? 'হ্যাঁ' : 'না'}। সেক্রেটারি: {app.enquiry.gpSecretaryName}
            ।
          </p>
          {app.enquiry.notesText && <p className="letter">{app.enquiry.notesText}</p>}
          <ul>
            {app.enquiry.answers.map((answer) => {
              const point = ENQUIRY_POINTS.find((item) => item.id === answer.point);
              const word =
                answer.value === 'TRUE' ? 'হ্যাঁ' : answer.value === 'FALSE' ? 'না' : 'নিশ্চিত নই';
              return (
                <li key={answer.point}>
                  {point?.questionBn ?? answer.point}: {word}
                </li>
              );
            })}
          </ul>
          <h3>সাক্ষী</h3>
          <ul>
            {app.enquiry.witnesses.map((witness, index) => (
              <li key={index}>
                {witness.name}, {witness.address}, {witness.phone} —{' '}
                {witness.supports ? 'সমর্থন' : 'সমর্থন নয়'}
              </li>
            ))}
          </ul>
        </>
      )}
      {canDecide && app.state === 'AWAITING_SANCTION' && (
        <>
          <label className="field">
            <span>নোট (আপত্তি থাকলে অনুমোদনের আগে লাগবে)</span>
            <textarea
              className="full"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="btnrow">
            <button
              className="btn ok"
              type="button"
              disabled={busy}
              onClick={() => void act('SANCTION')}
            >
              অনুমোদন করুন
            </button>
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => void act('RETURN_TO_ENQUIRY')}
            >
              এনকোয়ারিতে ফেরত
            </button>
          </div>
          <h3>নামঞ্জুরের চিঠি</h3>
          <label className="field">
            <span>কারণ, সহজ ভাষায়</span>
            <input
              className="full"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {letterSuggestion && (
            <div className="banner">{guardNote(letterSuggestion.guardResult)}</div>
          )}
          <textarea
            className="full"
            value={letter || template}
            onChange={(event) => setLetter(event.target.value)}
          />
          <div className="btnrow">
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => void draftLetter()}
            >
              চিঠির খসড়া চাই
            </button>
            <button className="btn" type="button" onClick={() => setLetter(template)}>
              হাতে লেখা নমুনা
            </button>
            <button
              className="btn danger"
              type="button"
              disabled={busy}
              onClick={() => void act('REJECT')}
            >
              নামঞ্জুর করুন
            </button>
          </div>
        </>
      )}
      {app.state === 'SANCTIONED' &&
        (session.user.role === 'SANCTIONING_OFFICER' || session.user.role === 'ADMIN') && (
          <button
            className="btn primary"
            type="button"
            disabled={busy}
            onClick={() => void act('SEND_FOR_PAYMENT')}
          >
            পেমেন্টে পাঠান
          </button>
        )}
      {app.state === 'SENT_FOR_PAYMENT' && session.user.role !== 'ENQUIRY_OFFICER' && (
        <button
          className="btn ok"
          type="button"
          disabled={busy}
          onClick={() => void act('MARK_PAID')}
        >
          টাকা চলে গেছে
        </button>
      )}
      {app.latestDecision?.letterTextBn && (
        <>
          <h3>শেষ চিঠি</h3>
          <p className="quiet">{STATE_LABELS[app.state].bn}</p>
          <div className="letter">{app.latestDecision.letterTextBn}</div>
        </>
      )}
    </section>
  );
}
