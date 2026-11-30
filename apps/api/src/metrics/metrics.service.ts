import { Inject, Injectable } from '@nestjs/common';
import { daysBetween, median, paymentDeadline, todayISO, type AppState } from '@rupashree/shared';
import { DbService, type SessionUser } from '../db/db.service';
import { forbidden } from '../http';
import { kolkataDay } from '../applications/present';

const RETURN_LABELS: Record<string, string> = {
  form_signed: 'আবেদনপত্রে সই নেই',
  age_proof: 'বয়সের প্রমাণ নেই',
  income_cert: 'আয়ের প্রমাণ নেই',
  residence_proof: 'থাকার প্রমাণ নেই',
  unmarried_decl: 'অবিবাহিত ঘোষণা নেই',
  bank_passbook: 'পাসবুক নেই',
  marriage_date_proof: 'বিয়ের তারিখের প্রমাণ নেই',
  groom_age_proof: 'বরের বয়সের প্রমাণ নেই',
  window: '৩০–৬০ দিনের বাইরে',
  bride_age: 'বয়স ১৮ হয় না',
  groom_age: 'বরের বয়স ২১ হয় না',
  income: 'আয় সীমার বেশি',
  residence: 'বাসিন্দার শর্ত মিলছে না',
  unmarried: 'অবিবাহিত নন',
  first_marriage: 'প্রথম বিয়ে নয়',
  bank: 'অ্যাকাউন্ট বা IFSC ঠিক নয়',
  withdrawn: 'আবেদনকারী নিজে ফেরত চেয়েছেন',
  duplicate: 'আবেদন দুইবার জমা পড়েছে',
  other: 'অন্য কারণ',
};

@Injectable()
export class MetricsService {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  async summary(user: SessionUser) {
    if (user.role === 'ENQUIRY_OFFICER') {
      forbidden('এই হিসাব পুরো ব্লকের। এনকোয়ারি অফিসার শুধু নিজের ফাইল দেখেন।');
    }
    const today = todayISO();
    const data = await this.db.asUser(user, async (client) => {
      const apps = await client.query(
        `SELECT id, state, marriage_date, received_on, created_at FROM applications`,
      );
      const events = await client.query(
        `SELECT application_id, type, to_state, created_at FROM application_events ORDER BY created_at`,
      );
      const decisions = await client.query(`SELECT reasons FROM decisions WHERE action = 'RETURN'`);
      const suggestions = await client.query(
        `SELECT guard_result, outcome FROM ai_suggestions WHERE guard_result <> 'PENDING'`,
      );
      return {
        apps: apps.rows as Array<{
          id: string;
          state: AppState;
          marriage_date: string;
          received_on: string;
          created_at: Date;
        }>,
        events: events.rows as Array<{
          application_id: string;
          type: string;
          to_state: string | null;
          created_at: Date;
        }>,
        decisions: decisions.rows as Array<{ reasons: { ids?: string[] } | null }>,
        suggestions: suggestions.rows as Array<{ guard_result: string; outcome: string | null }>,
      };
    });

    let onTime = 0;
    let late = 0;
    const firstEntry = new Map<string, Map<string, string>>();
    for (const event of data.events) {
      if (!event.to_state) continue;
      const perApp = firstEntry.get(event.application_id) ?? new Map<string, string>();
      if (!perApp.has(event.to_state))
        perApp.set(event.to_state, kolkataDay(event.created_at, today));
      firstEntry.set(event.application_id, perApp);
      if (event.type === 'MARK_PAID') {
        const app = data.apps.find((item) => item.id === event.application_id);
        if (!app) continue;
        const paidOn = kolkataDay(event.created_at, today);
        if (paidOn <= paymentDeadline(app.marriage_date)) onTime += 1;
        else late += 1;
      }
    }

    const spans = {
      receiptToEnquiry: [] as number[],
      enquiryToReport: [] as number[],
      reportToDecision: [] as number[],
      sanctionToPayment: [] as number[],
    };
    for (const app of data.apps) {
      const entries = firstEntry.get(app.id);
      if (!entries) continue;
      const received = entries.get('RECEIVED') ?? app.received_on;
      pushSpan(spans.receiptToEnquiry, received, entries.get('ENQUIRY'));
      pushSpan(spans.enquiryToReport, entries.get('ENQUIRY'), entries.get('AWAITING_SANCTION'));
      const decision = entries.get('SANCTIONED') ?? entries.get('REJECTED');
      pushSpan(spans.reportToDecision, entries.get('AWAITING_SANCTION'), decision);
      pushSpan(spans.sanctionToPayment, entries.get('SANCTIONED'), entries.get('SENT_FOR_PAYMENT'));
    }

    const backlogMap = new Map<string, { count: number; oldest: number }>();
    for (const app of data.apps) {
      const started = firstEntry.get(app.id)?.get(app.state) ?? app.received_on;
      const age = Math.max(0, daysBetween(started, today));
      const current = backlogMap.get(app.state) ?? { count: 0, oldest: 0 };
      current.count += 1;
      current.oldest = Math.max(current.oldest, age);
      backlogMap.set(app.state, current);
    }

    const reasonCounts = new Map<string, number>();
    for (const decision of data.decisions) {
      for (const id of decision.reasons?.ids ?? []) {
        reasonCounts.set(id, (reasonCounts.get(id) ?? 0) + 1);
      }
    }

    const ai = {
      passed: 0,
      fallback: 0,
      failed: 0,
      accepted: 0,
      edited: 0,
      ignored: 0,
      pendingOutcome: 0,
    };
    for (const suggestion of data.suggestions) {
      if (suggestion.guard_result === 'PASSED') ai.passed += 1;
      else if (suggestion.guard_result === 'FALLBACK') ai.fallback += 1;
      else ai.failed += 1;
      if (suggestion.outcome === 'ACCEPTED') ai.accepted += 1;
      else if (suggestion.outcome === 'EDITED') ai.edited += 1;
      else if (suggestion.outcome === 'IGNORED') ai.ignored += 1;
      else ai.pendingOutcome += 1;
    }

    const decided = onTime + late;
    return {
      paidOnTime: {
        onTime,
        late,
        pct: decided ? Math.round((onTime / decided) * 100) : null,
      },
      medianDays: [
        {
          id: 'receiptToEnquiry',
          labelBn: 'পাওয়া থেকে এনকোয়ারি',
          days: median(spans.receiptToEnquiry),
        },
        {
          id: 'enquiryToReport',
          labelBn: 'এনকোয়ারি থেকে রিপোর্ট',
          days: median(spans.enquiryToReport),
        },
        {
          id: 'reportToDecision',
          labelBn: 'রিপোর্ট থেকে সিদ্ধান্ত',
          days: median(spans.reportToDecision),
        },
        {
          id: 'sanctionToPayment',
          labelBn: 'অনুমোদন থেকে পেমেন্ট',
          days: median(spans.sanctionToPayment),
        },
      ],
      backlog: [...backlogMap.entries()].map(([state, value]) => ({
        state,
        count: value.count,
        oldestDays: value.oldest,
      })),
      returnReasons: [...reasonCounts.entries()]
        .map(([id, count]) => ({ id, labelBn: RETURN_LABELS[id] ?? id, count }))
        .sort((a, b) => b.count - a.count),
      enquiryReturns: data.events.filter((event) => event.type === 'RETURN_TO_ENQUIRY').length,
      ai,
    };
  }
}

function pushSpan(bucket: number[], from?: string, to?: string) {
  if (!from || !to) return;
  bucket.push(Math.max(0, daysBetween(from, to)));
}
