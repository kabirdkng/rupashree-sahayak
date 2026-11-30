'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DOCUMENT_ITEMS, formatBnAmount, formatBnDate } from '@rupashree/shared';
import { api } from '@/lib/api';
import type { CaseDetail, Meta, Session } from '@/lib/types';
import { Shell } from './shell';

export function NewApplication({ session }: { session: Session }) {
  const router = useRouter();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    gpId: '',
    applicantName: '',
    applicantDob: '',
    groomName: '',
    groomDob: '',
    familyIncome: '96000',
    marriageDate: '',
    receivedOn: '',
    villageBn: '',
    bankLast4: '',
    ifsc: '',
    bankInOwnName: true,
    bornInWb: true,
    residentYears: '',
    parentsPermanentResident: false,
    unmarriedDeclared: true,
    firstMarriageDeclared: true,
    documents: Object.fromEntries(DOCUMENT_ITEMS.map((item) => [item.id, false])) as Record<
      string,
      boolean
    >,
  });

  useEffect(() => {
    api<Meta>('/meta')
      .then((next) => {
        setMeta(next);
        const today = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
        setForm((current) => ({ ...current, gpId: next.gps[0]?.id ?? '', receivedOn: today }));
      })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await api<CaseDetail>('/applications', {
        method: 'POST',
        body: {
          ...form,
          familyIncome: Number(form.familyIncome),
          residentYears: form.residentYears === '' ? null : Number(form.residentYears),
          bankLast4: form.bankLast4 || null,
          ifsc: form.ifsc || null,
        },
      });
      router.push(`/applications/${created.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'আবেদন ওঠেনি।');
      setBusy(false);
    }
  }

  return (
    <Shell session={session}>
      <h2 className="page">নতুন আবেদন</h2>
      <p className="lede">
        রেজিস্টারে যেমন নম্বর ওঠে, এখানেও তেমন। সব তথ্য বানানো, আসল কাউকে লিখবেন না।
      </p>
      {error && (
        <div className="banner bad" role="alert">
          {error}
        </div>
      )}
      <form onSubmit={(event) => void submit(event)}>
        <label className="field">
          <span>গ্রাম পঞ্চায়েত</span>
          <select
            className="full"
            value={form.gpId}
            onChange={(event) => set('gpId', event.target.value)}
          >
            {meta?.gps.map((gp) => (
              <option key={gp.id} value={gp.id}>
                {gp.nameBn}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>গ্রাম</span>
          <input
            className="full"
            required
            value={form.villageBn}
            onChange={(event) => set('villageBn', event.target.value)}
          />
        </label>
        <label className="field">
          <span>আবেদনকারীর নাম</span>
          <input
            className="full"
            required
            value={form.applicantName}
            onChange={(event) => set('applicantName', event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            আবেদনকারীর জন্মতারিখ{' '}
            {form.applicantDob && <em className="hint">({formatBnDate(form.applicantDob)})</em>}
          </span>
          <input
            className="full"
            type="date"
            required
            value={form.applicantDob}
            onChange={(event) => set('applicantDob', event.target.value)}
          />
        </label>
        <label className="field">
          <span>বরের নাম</span>
          <input
            className="full"
            required
            value={form.groomName}
            onChange={(event) => set('groomName', event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            বরের জন্মতারিখ{' '}
            {form.groomDob && <em className="hint">({formatBnDate(form.groomDob)})</em>}
          </span>
          <input
            className="full"
            type="date"
            required
            value={form.groomDob}
            onChange={(event) => set('groomDob', event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            বিয়ের তারিখ{' '}
            {form.marriageDate && <em className="hint">({formatBnDate(form.marriageDate)})</em>}
          </span>
          <input
            className="full"
            type="date"
            required
            value={form.marriageDate}
            onChange={(event) => set('marriageDate', event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            যেদিন আবেদন এসেছে{' '}
            {form.receivedOn && <em className="hint">({formatBnDate(form.receivedOn)})</em>}
          </span>
          <input
            className="full"
            type="date"
            required
            value={form.receivedOn}
            onChange={(event) => set('receivedOn', event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            বছরে আয় (টাকায়, ইংরেজি সংখ্যা) — দেখাচ্ছে {formatBnAmount(Number(form.familyIncome) || 0)}
          </span>
          <input
            className="full"
            inputMode="numeric"
            required
            value={form.familyIncome}
            onChange={(event) => set('familyIncome', event.target.value)}
          />
        </label>
        <label className="field">
          <span>অ্যাকাউন্টের শেষ ৪ সংখ্যা</span>
          <input
            className="full"
            inputMode="numeric"
            value={form.bankLast4}
            onChange={(event) => set('bankLast4', event.target.value)}
          />
        </label>
        <label className="field">
          <span>IFSC</span>
          <input
            className="full"
            value={form.ifsc}
            onChange={(event) => set('ifsc', event.target.value.toUpperCase())}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.bankInOwnName}
            onChange={(event) => set('bankInOwnName', event.target.checked)}
          />
          <span>অ্যাকাউন্ট নিজের নামে</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.bornInWb}
            onChange={(event) => set('bornInWb', event.target.checked)}
          />
          <span>পশ্চিমবঙ্গে জন্ম</span>
        </label>
        {!form.bornInWb && (
          <label className="field">
            <span>পশ্চিমবঙ্গে কত বছর ধরে থাকেন</span>
            <input
              className="full"
              inputMode="numeric"
              value={form.residentYears}
              onChange={(event) => set('residentYears', event.target.value)}
            />
          </label>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={form.unmarriedDeclared}
            onChange={(event) => set('unmarriedDeclared', event.target.checked)}
          />
          <span>এখন অবিবাহিত</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.firstMarriageDeclared}
            onChange={(event) => set('firstMarriageDeclared', event.target.checked)}
          />
          <span>এটাই প্রথম বিয়ে</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.parentsPermanentResident}
            onChange={(event) => set('parentsPermanentResident', event.target.checked)}
          />
          <span>বাবা-মা এখানকার স্থায়ী বাসিন্দা</span>
        </label>
        <h3>যে কাগজ এখন সঙ্গে আছে</h3>
        {DOCUMENT_ITEMS.map((item) => (
          <label className="check" key={item.id}>
            <input
              type="checkbox"
              checked={form.documents[item.id]}
              onChange={(event) =>
                set('documents', { ...form.documents, [item.id]: event.target.checked })
              }
            />
            <span>{item.labelBn}</span>
          </label>
        ))}
        <button className="btn primary block" disabled={busy} type="submit">
          নথিভুক্ত করুন
        </button>
      </form>
    </Shell>
  );
}
