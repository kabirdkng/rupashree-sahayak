'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ENQUIRY_POINTS } from '@rupashree/shared';
import { api, shouldKeepInOutbox } from '@/lib/api';
import { clearDraft, enqueueOutbox, loadDraft, removeOutbox, saveDraft } from '@/lib/offline';
import { loadSession } from '@/lib/session';
import {
  appendSpeechText,
  speechErrorMessage,
  speechRecognitionConstructor,
  type SpeechRecognitionLike,
} from '@/lib/speech';
import type { CaseDetail, EnquiryDraft, Suggestion, Witness } from '@/lib/types';
import { askSuggestion, guardNote } from './suggest';

const emptyWitness = (): Witness => ({ name: '', address: '', phone: '', supports: true });

export function EnquiryForm({
  app,
  onChange,
}: {
  app: CaseDetail;
  onChange: (next: CaseDetail) => void;
}) {
  const [draft, setDraft] = useState<EnquiryDraft | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [offlineNote, setOfflineNote] = useState('');
  const [speechSupported, setSpeechSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [speechError, setSpeechError] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const local = await loadDraft(app.id).catch(() => null);
      if (cancelled) return;
      const server = app.enquiryDraft;
      const initial: EnquiryDraft = local ?? server ?? {};
      if (!initial.idempotencyKey) initial.idempotencyKey = crypto.randomUUID();
      if (!initial.witnesses || initial.witnesses.length < 5) {
        initial.witnesses = [
          ...(initial.witnesses ?? []),
          ...Array.from({ length: 5 }, emptyWitness),
        ].slice(0, 5);
      }
      setDraft(initial);
    })();
    return () => {
      cancelled = true;
    };
  }, [app.id, app.enquiryDraft]);

  useEffect(() => {
    setSpeechSupported(Boolean(speechRecognitionConstructor()));
    return () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!draft) return;
    const handle = window.setTimeout(() => {
      void saveDraft(app.id, draft);
      void api(`/applications/${app.id}/enquiry-draft`, { method: 'PUT', body: draft }).catch(
        () => undefined,
      );
    }, 400);
    return () => window.clearTimeout(handle);
  }, [app.id, draft]);

  const suggested = useMemo(() => {
    const map = new Map<string, NonNullable<Suggestion['output']['points']>[number]>();
    for (const point of suggestion?.output.points ?? []) map.set(point.point, point);
    return map;
  }, [suggestion]);

  if (!draft) return <p>ফর্ম খুলছে…</p>;

  function patch(next: EnquiryDraft) {
    setDraft(next);
  }

  async function structure() {
    setBusy(true);
    setError('');
    try {
      const next = await askSuggestion(app.id, {
        kind: 'ENQUIRY_STRUCTURE',
        notes: draft?.notesText ?? '',
      });
      setSuggestion(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'খসড়া আসেনি।');
    } finally {
      setBusy(false);
    }
  }

  function toggleMic() {
    setSpeechError('');
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const Recognition = speechRecognitionConstructor();
    if (!Recognition) {
      setSpeechError('এই ব্রাউজারে মাইক দিয়ে লেখা নেই। নোট টাইপ করে নিন।');
      return;
    }

    const recognition = new Recognition();
    recognition.lang = 'bn-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => {
      setListening(true);
      setSpeechError('');
    };
    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) finalText += ` ${text}`;
        else interimText += ` ${text}`;
      }
      if (finalText.trim()) {
        setDraft((current) =>
          current
            ? { ...current, notesText: appendSpeechText(current.notesText ?? '', finalText) }
            : current,
        );
      }
      setInterim(interimText.trim());
    };
    recognition.onerror = (event) => {
      const message = speechErrorMessage(event.error);
      if (message) setSpeechError(message);
      setInterim('');
    };
    recognition.onend = () => {
      setListening(false);
      setInterim('');
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setSpeechError('মাইক চালু করা যায়নি। আবার চেষ্টা করুন, বা নোট টাইপ করুন।');
    }
  }

  async function submit() {
    if (!draft) return;
    const answers = ENQUIRY_POINTS.map((point) => {
      const value = draft.answers?.[point.id];
      if (value !== 'TRUE' && value !== 'FALSE') return null;
      const hinted = suggested.get(point.id)?.value;
      const source =
        draft.sources?.[point.id] ??
        (hinted && hinted === value ? 'AI_ACCEPTED' : hinted ? 'AI_EDITED' : 'HUMAN');
      return { point: point.id, value, source };
    });
    if (answers.some((answer) => !answer)) {
      setError('প্রতিটা প্রশ্নে হ্যাঁ বা না দিন। নিশ্চিত নই রেখে জমা দেওয়া যায় না।');
      return;
    }
    const witnesses = draft.witnesses ?? [];
    if (
      witnesses.length !== 5 ||
      witnesses.some(
        (witness) => !witness.name || !witness.address || !/^[0-9+\-\s]{8,15}$/.test(witness.phone),
      )
    ) {
      setError('পাঁচজন সাক্ষীর নাম, ঠিকানা আর ফোন দিন। ফোন ল্যাটিন সংখ্যায়।');
      return;
    }
    if (draft.recommend == null) {
      setError('অনুমোদনের সুপারিশ হ্যাঁ না না, সেটা বেছে নিন।');
      return;
    }
    if ((draft.gpSecretaryName ?? '').trim().length < 2) {
      setError('সঙ্গে থাকা পঞ্চায়েত সেক্রেটারির নাম লিখুন।');
      return;
    }
    const usedSuggestion =
      suggestion && answers.some((answer) => answer && answer.source !== 'HUMAN');
    const outcome = !suggestion
      ? undefined
      : usedSuggestion
        ? answers.every((answer) => answer?.source !== 'AI_EDITED')
          ? 'ACCEPTED'
          : 'EDITED'
        : 'IGNORED';
    const body = {
      version: app.version,
      gpSecretaryName: draft.gpSecretaryName,
      notesText: draft.notesText ?? '',
      recommend: draft.recommend,
      clientIdempotencyKey: draft.idempotencyKey,
      suggestionId: suggestion?.id,
      suggestionOutcome: outcome,
      answers,
      witnesses,
    };
    const userId = loadSession()?.user.id;
    if (!userId) {
      setError('আবার ঢুকতে হবে।');
      return;
    }
    setBusy(true);
    setError('');
    await enqueueOutbox({
      id: draft.idempotencyKey as string,
      userId,
      applicationId: app.id,
      body,
    });
    try {
      const next = await api<CaseDetail>(`/applications/${app.id}/enquiry`, {
        method: 'POST',
        body,
      });
      await removeSafe(draft.idempotencyKey as string, app.id);
      onChange(next);
    } catch (reason) {
      if (shouldKeepInOutbox(reason)) {
        setOfflineNote(
          'নেটওয়ার্ক নেই, বা সার্ভার এই মুহূর্তে নেয়নি। রিপোর্ট এই ফোনে রয়ে গেছে। সিগন্যাল এলে আপনাআপনি যাবে, দুবার জমা হবে না।',
        );
      } else {
        await removeOutbox(draft.idempotencyKey as string);
        setError(reason instanceof Error ? reason.message : 'জমা হয়নি।');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" data-testid="enquiry-form">
      <h2>এনকোয়ারি রিপোর্ট</h2>
      <span className="en">Enquiry report</span>
      <p className="quiet">গ্রাম পঞ্চায়েতের সেক্রেটারি বা নির্বাহী সহকারীর সঙ্গে বাড়ি গিয়ে ভরুন।</p>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      {offlineNote && (
        <div className="banner" role="status">
          {offlineNote}
        </div>
      )}
      <label className="field">
        <span>পঞ্চায়েত সেক্রেটারির নাম</span>
        <input
          className="full"
          value={draft.gpSecretaryName ?? ''}
          onChange={(event) => patch({ ...draft, gpSecretaryName: event.target.value })}
        />
      </label>
      <label className="field">
        <span>যা দেখেছি আর শুনেছি</span>
        <textarea
          className="full"
          value={draft.notesText ?? ''}
          onChange={(event) => patch({ ...draft, notesText: event.target.value })}
        />
      </label>
      <div className="notes-tools">
        <button
          className={`btn mic-btn ${listening ? 'listening' : ''}`}
          type="button"
          data-testid="notes-mic"
          aria-pressed={listening}
          aria-describedby="speech-hint"
          disabled={busy || !speechSupported}
          onClick={toggleMic}
        >
          {listening ? 'শোনা বন্ধ করুন' : 'মাইক দিয়ে বলুন'}
        </button>
        <span id="speech-hint" className="hint">
          {speechSupported
            ? 'বাংলায় বলুন; ব্রাউজার কথা লিখে নোটে যোগ করবে। এই অ্যাপ অডিও সংরক্ষণ করে না।'
            : 'এই ব্রাউজারে মাইক দিয়ে লেখা নেই। নোট টাইপ করে নিন।'}
        </span>
      </div>
      {interim && (
        <p className="interim" aria-live="polite">
          শুনছি: {interim}
        </p>
      )}
      {speechError && (
        <div className="banner bad" role="alert">
          {speechError}
        </div>
      )}
      <button className="btn" type="button" disabled={busy} onClick={() => void structure()}>
        নোট থেকে খসড়া বানান
      </button>
      {suggestion && (
        <div className="banner" data-testid="suggestion-status">
          {guardNote(suggestion.guardResult)}
        </div>
      )}
      {ENQUIRY_POINTS.map((point) => {
        const hint = suggested.get(point.id);
        const value = draft.answers?.[point.id] ?? '';
        return (
          <div key={point.id} className="enquiry-point">
            <p className="point-question">{point.questionBn}</p>
            <span className="en">{point.en}</span>
            {hint?.quote && <p className="quote">নোট থেকে: “{hint.quote}”</p>}
            {hint?.value === 'NOT_SURE' && <p className="quiet">খসড়ায় এটা পরিষ্কার নয়। নিজে দিন।</p>}
            <div className="choice" role="group" aria-label={point.questionBn}>
              <button
                type="button"
                data-testid={`yes-${point.id}`}
                className={`${value === 'TRUE' ? 'on-yes' : ''} ${hint?.value === 'TRUE' ? 'suggested' : ''}`}
                onClick={() => choose(draft, point.id, 'TRUE', hint?.value, patch)}
              >
                হ্যাঁ
              </button>
              <button
                type="button"
                className={`${value === 'FALSE' ? 'on-no' : ''} ${hint?.value === 'FALSE' ? 'suggested' : ''}`}
                onClick={() => choose(draft, point.id, 'FALSE', hint?.value, patch)}
              >
                না
              </button>
              <button
                type="button"
                className={value === '' ? 'on-unsure' : ''}
                onClick={() => choose(draft, point.id, '', undefined, patch)}
              >
                নিশ্চিত নই
              </button>
            </div>
          </div>
        );
      })}
      <h3>পাঁচজন সাক্ষী</h3>
      {(draft.witnesses ?? []).map((witness, index) => (
        <div key={index} className="card witness-card" data-testid={`witness-${index}`}>
          <label className="field">
            <span>নাম</span>
            <input
              className="full"
              value={witness.name}
              onChange={(event) => editWitness(draft, index, { name: event.target.value }, patch)}
            />
          </label>
          <label className="field">
            <span>ঠিকানা</span>
            <input
              className="full"
              value={witness.address}
              onChange={(event) =>
                editWitness(draft, index, { address: event.target.value }, patch)
              }
            />
          </label>
          <label className="field">
            <span>ফোন (ইংরেজি সংখ্যা)</span>
            <input
              className="full"
              inputMode="numeric"
              value={witness.phone}
              onChange={(event) => editWitness(draft, index, { phone: event.target.value }, patch)}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={witness.supports}
              onChange={(event) =>
                editWitness(draft, index, { supports: event.target.checked }, patch)
              }
            />
            <span>কথাটা সমর্থন করছেন</span>
          </label>
        </div>
      ))}
      <h3>সুপারিশ</h3>
      <span className="en">Recommended for sanction</span>
      <div className="choice choice-2">
        <button
          type="button"
          className={draft.recommend === true ? 'on-yes' : ''}
          onClick={() => patch({ ...draft, recommend: true })}
        >
          হ্যাঁ, অনুমোদন করা যায়
        </button>
        <button
          type="button"
          className={draft.recommend === false ? 'on-no' : ''}
          onClick={() => patch({ ...draft, recommend: false })}
        >
          না
        </button>
      </div>
      <div className="btnrow">
        <button
          className="btn primary block"
          type="button"
          disabled={busy}
          onClick={() => void submit()}
        >
          রিপোর্ট জমা দিন
        </button>
      </div>
    </section>
  );
}

function choose(
  draft: EnquiryDraft,
  point: string,
  value: 'TRUE' | 'FALSE' | '',
  hinted: string | undefined,
  patch: (next: EnquiryDraft) => void,
) {
  const source =
    value === ''
      ? 'HUMAN'
      : hinted && hinted === value
        ? 'AI_ACCEPTED'
        : hinted
          ? 'AI_EDITED'
          : 'HUMAN';
  patch({
    ...draft,
    answers: { ...draft.answers, [point]: value },
    sources: { ...draft.sources, [point]: source },
  });
}

function editWitness(
  draft: EnquiryDraft,
  index: number,
  change: Partial<Witness>,
  patch: (next: EnquiryDraft) => void,
) {
  const witnesses = [...(draft.witnesses ?? [])];
  witnesses[index] = { ...witnesses[index], ...change };
  patch({ ...draft, witnesses });
}

async function removeSafe(id: string, applicationId: string) {
  await removeOutbox(id);
  await clearDraft(applicationId);
}
