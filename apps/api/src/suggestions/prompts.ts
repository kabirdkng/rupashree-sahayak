import {
  ENQUIRY_POINTS,
  PROMPT_VERSION,
  RULES_VERSION,
  RETURN_SENTENCES,
  authoredCaseSummary,
  authoredRejectionLetter,
  authoredReturnSlip,
  blankEnquiryPoints,
  redactForModel,
  type SuggestionKind,
} from '@rupashree/shared';
import { createHash } from 'crypto';
import { stableStringify } from '@rupashree/shared';

export type SuggestionRequest = {
  kind: SuggestionKind;
  reasonIds?: string[];
  notes?: string;
  rejectReason?: string;
};

type AppFacts = {
  id: string;
  applicant_name: string;
  application_no: string;
  village_bn: string;
  gp_name_bn: string;
  block_name_bn: string;
  family_income: number;
  marriage_date: string;
  received_on: string;
  state: string;
  bank_last4: string | null;
  ifsc: string | null;
  daysLeft: number;
  witnessCount: number | null;
  recommend: boolean | null;
  problems: string[];
};

export function buildSuggestion(kind: SuggestionKind, app: AppFacts, request: SuggestionRequest) {
  const secrets = [app.bank_last4, app.ifsc].filter((item): item is string => Boolean(item && item.length >= 4));
  if (kind === 'RETURN_SLIP') {
    const reasonIds = request.reasonIds?.length ? request.reasonIds : ['income_cert'];
    const fallback = authoredReturnSlip(reasonIds);
    const redacted = redactForModel({
      kind,
      promptVersion: PROMPT_VERSION,
      rulesVersion: RULES_VERSION,
      applicantName: app.applicant_name,
      reasons: reasonIds.map((id) => RETURN_SENTENCES[id] || id),
    }, secrets);
    return {
      redacted,
      secrets,
      fallback: { paragraphs: fallback.paragraphs, textBn: fallback.textBn },
      system: 'You write a short note for a family in rural Nadia, West Bengal, telling them why their Rupashree application is being handed back. Use simple spoken Bangla, not official Sanskritised Bangla. Two or three short sentences. No English sentences, no Devanagari, no bank account, Aadhaar, or voter-card numbers. Return JSON {"paragraphs":["...","..."]}.',
      user: JSON.stringify(redacted),
    };
  }
  if (kind === 'ENQUIRY_STRUCTURE') {
    const notes = request.notes ?? '';
    const redacted = redactForModel({
      kind,
      promptVersion: PROMPT_VERSION,
      rulesVersion: RULES_VERSION,
      notes,
      points: ENQUIRY_POINTS.map((point) => ({ id: point.id, question: point.questionBn })),
    }, secrets);
    return {
      redacted,
      secrets,
      fallback: { points: blankEnquiryPoints() },
      system: 'You turn a field officer\'s notes into a Rupashree enquiry checklist. For each point return TRUE, FALSE, or NOT_SURE. TRUE or FALSE must include a quote copied exactly from the notes. If the notes do not say it, use NOT_SURE and quote null. Do not invent. Any note you add must be Bangla. Return JSON {"points":[{"point":"unmarried","value":"NOT_SURE","quote":null,"noteBn":null}]}.',
      user: JSON.stringify(redacted),
    };
  }
  if (kind === 'CASE_SUMMARY') {
    const summaryBn = authoredCaseSummary({
      applicantName: app.applicant_name,
      gpNameBn: app.gp_name_bn,
      villageBn: app.village_bn,
      income: Number(app.family_income),
      daysLeft: app.daysLeft,
      witnessCount: app.witnessCount,
      recommend: app.recommend,
      problems: app.problems,
    });
    const redacted = redactForModel({
      kind,
      promptVersion: PROMPT_VERSION,
      rulesVersion: RULES_VERSION,
      applicantName: app.applicant_name,
      village: app.village_bn,
      gp: app.gp_name_bn,
      income: Number(app.family_income),
      daysLeft: app.daysLeft,
      witnessCount: app.witnessCount,
      recommend: app.recommend,
      problems: app.problems,
    }, secrets);
    return {
      redacted,
      secrets,
      fallback: { summaryBn },
      system: 'Write three or four short Bangla sentences for a Block Development Officer about this Rupashree file. Be plain and honest. Do not hide problems and do not invent any. No English sentences, no bank, Aadhaar, or voter-card numbers. Return JSON {"summaryBn":"..."}.',
      user: JSON.stringify(redacted),
    };
  }
  const reason = request.rejectReason?.trim() || 'যাচাইয়ে শর্ত মিলছে না।';
  const letterBn = authoredRejectionLetter({
    applicantName: app.applicant_name,
    applicationNo: app.application_no,
    reason,
    blockNameBn: app.block_name_bn,
  });
  const redacted = redactForModel({
    kind,
    promptVersion: PROMPT_VERSION,
    rulesVersion: RULES_VERSION,
    applicantName: app.applicant_name,
    applicationNo: app.application_no,
    block: app.block_name_bn,
    reason,
  }, secrets);
  return {
    redacted,
    secrets,
    fallback: { letterBn },
    system: 'Draft a rejection letter in simple spoken Bangla for the applicant\'s family. Keep the officer\'s reason. No English sentences, no Devanagari, no bank, Aadhaar, or voter-card numbers. Return JSON {"letterBn":"..."}.',
    user: JSON.stringify(redacted),
  };
}

export function hashRedacted(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}
