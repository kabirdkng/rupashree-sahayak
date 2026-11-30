'use client';

import { useMemo, useState } from 'react';
import {
  DOCUMENT_ITEMS,
  RETURN_REASON_OPTIONS,
  authoredReturnSlip,
  evaluateApplication,
  hardFailures,
} from '@rupashree/shared';
import { api } from '@/lib/api';
import type { CaseDetail, Suggestion } from '@/lib/types';
import { askSuggestion, guardNote } from './suggest';

export function Scrutiny({
  app,
  onChange,
}: {
  app: CaseDetail;
  onChange: (next: CaseDetail) => void;
}) {
  const [ticks, setTicks] = useState<Record<string, boolean>>({ ...app.documents });
  const [letter, setLetter] = useState('');
  const [note, setNote] = useState('');
  const [returnReason, setReturnReason] = useState('other');
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rules = useMemo(
    () =>
      evaluateApplication({
        applicantDob: app.applicantDob,
        groomDob: app.groomDob,
        familyIncome: app.familyIncome,
        marriageDate: app.marriageDate,
        receivedOn: app.receivedOn,
        bornInWb: app.bornInWb,
        residentYears: app.residentYears,
        parentsPermanentResident: app.parentsPermanentResident,
        unmarriedDeclared: app.unmarriedDeclared,
        firstMarriageDeclared: app.firstMarriageDeclared,
        bankInOwnName: app.bankInOwnName,
        ifsc: app.ifsc,
        documents: ticks,
      }),
    [app, ticks],
  );
  const failures = hardFailures(rules).map((rule) => rule.id);
  const returnReasonIds = failures.length ? failures : [returnReason];
  const template = authoredReturnSlip(returnReasonIds).textBn;
  const shownLetter = letter || template;

  async function draft() {
    setBusy(true);
    setError('');
    try {
      const next = await askSuggestion(app.id, {
        kind: 'RETURN_SLIP',
        reasonIds: returnReasonIds,
      });
      setSuggestion(next);
      if (next?.output.textBn && (letter === '' || letter === template))
        setLetter(next.output.textBn);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'খসড়া আসেনি।');
    } finally {
      setBusy(false);
    }
  }

  async function decide(action: 'ACCEPT' | 'RETURN') {
    setBusy(true);
    setError('');
    try {
      const outcome = suggestion
        ? shownLetter.trim() === suggestion.output.textBn?.trim()
          ? 'ACCEPTED'
          : shownLetter.trim() === template.trim()
            ? 'IGNORED'
            : 'EDITED'
        : undefined;
      const next = await api<CaseDetail>(`/applications/${app.id}/decisions`, {
        method: 'POST',
        body: {
          action,
          version: app.version,
          reasonIds: returnReasonIds,
          documents: ticks,
          letterTextBn: action === 'RETURN' ? shownLetter : undefined,
          note: note || undefined,
          override: action === 'ACCEPT' && failures.length > 0 ? true : undefined,
          suggestionId: suggestion?.id,
          suggestionOutcome: action === 'RETURN' ? outcome : undefined,
        },
      });
      onChange(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'হয়নি।');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>প্রাথমিক যাচাই</h2>
      <span className="en">Primary scrutiny</span>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      <h3>নিয়ম</h3>
      {rules
        .filter((rule) => rule.severity === 'hard' || !rule.ok)
        .map((rule) => (
          <div className="rule" key={rule.id}>
            <b>{rule.ok ? 'ঠিক আছে। ' : 'সমস্যা। '}</b>
            {rule.messageBn}
          </div>
        ))}
      <h3>কাগজপত্র</h3>
      {DOCUMENT_ITEMS.map((item) => (
        <label className="check" key={item.id}>
          <input
            type="checkbox"
            checked={ticks[item.id] === true}
            onChange={(event) => setTicks({ ...ticks, [item.id]: event.target.checked })}
          />
          <span>
            {item.labelBn}
            <span className="en">{item.en}</span>
          </span>
        </label>
      ))}
      <h3>ফেরতের চিঠি</h3>
      <p className="quiet">পরিবার পড়বে। সহজ বাংলায় লিখুন। হাতে লেখা নমুনা এক ট্যাপে বসে।</p>
      {failures.length === 0 && (
        <label className="field">
          <span>ফেরত দিলে কারণ</span>
          <select
            className="full"
            value={returnReason}
            onChange={(event) => {
              setReturnReason(event.target.value);
              setLetter('');
            }}
          >
            {RETURN_REASON_OPTIONS.map((reason) => (
              <option key={reason.id} value={reason.id}>
                {reason.labelBn}
              </option>
            ))}
          </select>
        </label>
      )}
      {suggestion && (
        <div className="banner" data-testid="suggestion-status">
          {guardNote(suggestion.guardResult)}
        </div>
      )}
      <textarea
        className="full"
        value={shownLetter}
        onChange={(event) => setLetter(event.target.value)}
      />
      <div className="btnrow">
        <button className="btn" type="button" disabled={busy} onClick={() => void draft()}>
          খসড়া চাই
        </button>
        <button className="btn" type="button" onClick={() => setLetter(template)}>
          হাতে লেখা নমুনা
        </button>
      </div>
      {failures.length > 0 && (
        <label className="field">
          <span>তবু গ্রহণ করতে চাইলে কারণ লিখুন</span>
          <input className="full" value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
      )}
      <div className="btnrow">
        <button
          className="btn ok"
          type="button"
          disabled={busy}
          onClick={() => void decide('ACCEPT')}
        >
          আবেদন গ্রহণ করুন
        </button>
        <button
          className="btn danger"
          type="button"
          disabled={busy}
          onClick={() => void decide('RETURN')}
        >
          ফেরত দিন
        </button>
      </div>
    </section>
  );
}
