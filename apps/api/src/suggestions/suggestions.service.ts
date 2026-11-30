import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  PROMPT_VERSION,
  RULES_VERSION,
  caseFlags,
  daysUntilPayment,
  evaluateApplication,
  guardCaseSummary,
  guardEnquiryStructure,
  guardRejectionLetter,
  guardReturnSlip,
  todayISO,
  type SuggestionKind,
} from '@rupashree/shared';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { insertEvent } from '../db/events';
import { DbService, type SessionUser } from '../db/db.service';
import { notFound, tooManyRequests } from '../http';
import { personFromRow, type AppRow } from '../applications/present';
import { aiMode, completeJson, type LlmResult } from './llm';
import { isAtOrOverQuota, suggestionDailyLimit } from './quota';
import { buildSuggestion, hashRedacted, type SuggestionRequest } from './prompts';

type JobData = SuggestionRequest & { applicationId: string; requestedBy: string | null };

@Injectable()
export class SuggestionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SuggestionsService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  mode: 'redis' | 'inline' = 'inline';

  constructor(@Inject(DbService) private readonly db: DbService) {}

  async onModuleInit(): Promise<void> {
    if (process.env.AI_QUEUE === 'inline' || !process.env.REDIS_URL) {
      this.mode = 'inline';
      return;
    }
    const url = process.env.REDIS_URL;
    const probe = new IORedis(url, {
      connectTimeout: 1500,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    try {
      await Promise.race([
        probe.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('redis timeout')), 1500)),
      ]);
      const connection = { url, maxRetriesPerRequest: null as null };
      this.queue = new Queue('rupashree-ai', { connection });
      this.worker = new Worker('rupashree-ai', async (job) => this.run(job.data as JobData), {
        connection,
        concurrency: 2,
      });
      this.mode = 'redis';
    } catch (error) {
      this.logger.warn(
        `Redis is not available, AI jobs will run in-process. ${error instanceof Error ? error.message : ''}`,
      );
      this.mode = 'inline';
    } finally {
      probe.disconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  async enqueue(user: SessionUser, applicationId: string, request: SuggestionRequest) {
    await this.assertVisible(user, applicationId);
    const facts = await this.facts(applicationId);
    if (!facts) notFound();
    const built = buildSuggestion(request.kind, facts, request);
    const inputHash = hashRedacted(built.redacted);
    const existing = await this.find(user, applicationId, request.kind, inputHash);
    if (existing && existing.guard_result !== 'PENDING') {
      return { status: 'ready' as const, suggestion: mapSuggestion(existing) };
    }
    if (!existing) {
      await this.assertQuota(user);
      try {
        await this.db.asUser(user, async (client) => {
          await client.query(
            `INSERT INTO ai_suggestions (
              application_id, kind, input_hash, input_redacted, prompt_version, rules_version, output, guard_result, requested_by
            ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,'{}'::jsonb,'PENDING',$7)`,
            [
              applicationId,
              request.kind,
              inputHash,
              JSON.stringify(built.redacted),
              PROMPT_VERSION,
              RULES_VERSION,
              user.id,
            ],
          );
        });
      } catch (error) {
        if ((error as { code?: string }).code !== '23505') throw error;
      }
    }
    const job: JobData = { ...request, applicationId, requestedBy: user.id };
    if (this.mode === 'inline' && aiMode() === 'fallback') {
      await this.run(job);
      const done = await this.find(user, applicationId, request.kind, inputHash);
      if (done) return { status: 'ready' as const, suggestion: mapSuggestion(done) };
    } else if (this.queue && this.mode === 'redis') {
      await this.queue.add('suggest', job, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 200,
        removeOnFail: 50,
      });
    } else {
      void this.run(job).catch((error) => this.logger.error(error));
    }
    return { status: 'queued' as const, inputHash };
  }

  async byHash(user: SessionUser, applicationId: string, kind: SuggestionKind, inputHash: string) {
    await this.assertVisible(user, applicationId);
    const row = await this.find(user, applicationId, kind, inputHash);
    if (!row || row.guard_result === 'PENDING') return { status: 'queued' as const };
    return { status: 'ready' as const, suggestion: mapSuggestion(row) };
  }

  async recordOutcome(
    user: SessionUser,
    applicationId: string,
    suggestionId: string,
    outcome: 'ACCEPTED' | 'EDITED' | 'IGNORED',
  ) {
    return this.db.asUser(user, async (client) => {
      const updated = await client.query(
        `UPDATE ai_suggestions SET outcome = $1 WHERE id = $2 AND application_id = $3 RETURNING kind`,
        [outcome, suggestionId, applicationId],
      );
      if (!updated.rows[0]) notFound('খসড়াটা খুঁজে পাওয়া যায়নি।');
      await insertEvent(client, {
        applicationId,
        actorId: user.id,
        type: 'AI_OUTCOME',
        payload: { suggestionId, outcome, kind: updated.rows[0].kind },
      });
      return { ok: true };
    });
  }

  private async assertVisible(user: SessionUser, applicationId: string) {
    const visible = await this.db.asUser(user, async (client) => {
      const result = await client.query(`SELECT id FROM applications WHERE id = $1`, [
        applicationId,
      ]);
      return result.rows[0];
    });
    if (!visible) notFound();
  }

  /**
   * Count with the admin pool: RLS can hide a suggestion once a file is reassigned
   * away from an enquiry officer, and the quota is per person, not per visible file.
   * This is best-effort under simultaneous submissions from the same user.
   */
  private async assertQuota(user: SessionUser): Promise<void> {
    const limit = suggestionDailyLimit();
    const used = await this.db.asAdmin(async (client) => {
      const result = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM ai_suggestions
         WHERE requested_by = $1
           AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`,
        [user.id],
      );
      return Number(result.rows[0]?.count ?? 0);
    });
    if (isAtOrOverQuota(used, limit)) {
      tooManyRequests('আজকের জন্য নতুন খসড়া তৈরির সীমা শেষ। কাল আবার চেষ্টা করুন।');
    }
  }

  private async find(user: SessionUser, applicationId: string, kind: string, inputHash: string) {
    return this.db.asUser(user, async (client) => {
      const result = await client.query(
        `SELECT * FROM ai_suggestions
         WHERE application_id = $1 AND kind = $2 AND input_hash = $3 AND prompt_version = $4 AND rules_version = $5
         LIMIT 1`,
        [applicationId, kind, inputHash, PROMPT_VERSION, RULES_VERSION],
      );
      return result.rows[0] ?? null;
    });
  }

  private async facts(applicationId: string) {
    return this.db.asAdmin(async (client) => {
      const result = await client.query(
        `SELECT a.*, g.name_bn AS gp_name_bn, b.name_bn AS block_name_bn,
          (
            SELECT r.recommend FROM enquiry_reports r
            WHERE r.application_id = a.id ORDER BY r.submitted_at DESC LIMIT 1
          ) AS recommend,
          (
            SELECT jsonb_array_length(r.witnesses) FROM enquiry_reports r
            WHERE r.application_id = a.id ORDER BY r.submitted_at DESC LIMIT 1
          ) AS witness_count
         FROM applications a
         JOIN gram_panchayats g ON g.id = a.gp_id
         JOIN blocks b ON b.id = a.block_id
         WHERE a.id = $1`,
        [applicationId],
      );
      const row = result.rows[0] as
        (AppRow & { recommend: boolean | null; witness_count: number | null }) | undefined;
      if (!row) return null;
      const witnessCount =
        row.state === 'ENQUIRY' && Array.isArray(row.enquiry_draft?.witnesses)
          ? row.enquiry_draft.witnesses.length
          : row.witness_count == null
            ? null
            : Number(row.witness_count);
      const daysLeft = daysUntilPayment(row.marriage_date, todayISO());
      const flags = caseFlags({
        rules: evaluateApplication(personFromRow(row)),
        witnessCount,
        recommend: row.recommend,
        falsePoints: [],
        unsurePoints: [],
        daysLeft,
      });
      return {
        id: row.id,
        applicant_name: row.applicant_name,
        application_no: row.application_no,
        village_bn: row.village_bn,
        gp_name_bn: row.gp_name_bn ?? '',
        block_name_bn: row.block_name_bn ?? '',
        family_income: Number(row.family_income),
        marriage_date: row.marriage_date,
        received_on: row.received_on,
        state: row.state,
        bank_last4: row.bank_last4,
        ifsc: row.ifsc,
        daysLeft,
        witnessCount,
        recommend: row.recommend,
        problems: flags.filter((flag) => flag.severity !== 'info').map((flag) => flag.textBn),
      };
    });
  }

  private async run(job: JobData): Promise<void> {
    const startedAt = Date.now();
    const factsStartedAt = Date.now();
    const facts = await this.facts(job.applicationId);
    const factsMs = Date.now() - factsStartedAt;
    if (!facts) return;
    const built = buildSuggestion(job.kind, facts, job);
    const inputHash = hashRedacted(built.redacted);
    const notes =
      typeof (built.redacted as { notes?: string }).notes === 'string'
        ? (built.redacted as { notes: string }).notes
        : (job.notes ?? '');

    let llm: LlmResult = { value: null, model: null, usage: null, mode: 'fallback', durationMs: 0 };
    const modelStartedAt = Date.now();
    try {
      llm = await completeJson(built.system, built.user, built.secrets);
    } catch (error) {
      this.logger.warn(error instanceof Error ? error.message : 'suggestion failed');
    }
    const modelMs = Date.now() - modelStartedAt;

    const guardStartedAt = Date.now();
    const guarded = applyGuard(job.kind, notes, llm.value, built.fallback, [
      facts.applicant_name,
      facts.application_no,
      facts.block_name_bn,
    ]);
    const guardMs = Date.now() - guardStartedAt;
    const timings = {
      facts_ms: factsMs,
      model_ms: modelMs,
      guard_ms: guardMs,
      total_ms: Date.now() - startedAt,
    };
    // A fallback row keeps model null; usage still records what the provider
    // charged for a call whose output failed the guard.
    const storedModel = guarded.guardResult === 'PASSED' ? llm.model : null;

    await this.db.asAdmin(async (client) => {
      const updated = await client.query(
        `UPDATE ai_suggestions
         SET output = $1::jsonb, guard_result = $2, model = $3, usage = $4::jsonb, timings = $5::jsonb
         WHERE application_id = $6 AND kind = $7 AND input_hash = $8 AND prompt_version = $9 AND guard_result = 'PENDING'
         RETURNING id`,
        [
          JSON.stringify(guarded.output),
          guarded.guardResult,
          storedModel,
          llm.usage ? JSON.stringify(llm.usage) : null,
          JSON.stringify(timings),
          job.applicationId,
          job.kind,
          inputHash,
          PROMPT_VERSION,
        ],
      );
      const suggestionId = updated.rows[0]?.id as string | undefined;
      if (!suggestionId) return;
      await insertEvent(client, {
        applicationId: job.applicationId,
        actorId: null,
        type: 'AI_SUGGESTION',
        fromState: facts.state,
        toState: facts.state,
        payload: {
          suggestionId,
          kind: job.kind,
          guardResult: guarded.guardResult,
          mode: llm.mode,
          model: storedModel,
          noteBn: 'এটা খসড়া। সিদ্ধান্ত নয়।',
        },
      });
    });
  }
}

function applyGuard(
  kind: SuggestionKind,
  notes: string,
  raw: unknown,
  fallback: Record<string, unknown>,
  extraAllow: string[],
): { output: unknown; guardResult: string } {
  if (raw == null) return { output: fallback, guardResult: 'FALLBACK' };
  if (kind === 'RETURN_SLIP') {
    const guard = guardReturnSlip(raw, extraAllow);
    if (!guard.ok) return { output: fallback, guardResult: guard.reason };
    return {
      output: { paragraphs: guard.paragraphs, textBn: guard.textBn },
      guardResult: 'PASSED',
    };
  }
  if (kind === 'ENQUIRY_STRUCTURE') return guardEnquiryStructure(notes, raw);
  if (kind === 'CASE_SUMMARY') {
    const guard = guardCaseSummary(raw, extraAllow);
    if (!guard.ok) return { output: fallback, guardResult: guard.reason };
    return { output: { summaryBn: guard.summaryBn }, guardResult: 'PASSED' };
  }
  const guard = guardRejectionLetter(raw, extraAllow);
  if (!guard.ok) return { output: fallback, guardResult: guard.reason };
  return { output: { letterBn: guard.letterBn }, guardResult: 'PASSED' };
}

function mapSuggestion(row: {
  id: string;
  kind: string;
  output: unknown;
  guard_result: string;
  outcome: string | null;
  input_hash: string;
  prompt_version: string;
  rules_version: string;
  created_at: Date | string;
}) {
  return {
    id: row.id,
    kind: row.kind,
    output: row.output,
    guardResult: row.guard_result,
    outcome: row.outcome,
    inputHash: row.input_hash,
    promptVersion: row.prompt_version,
    rulesVersion: row.rules_version,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}
