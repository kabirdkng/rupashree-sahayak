import { z } from 'zod';
import { bengaliScriptGuard, quoteAppearsInNotes } from './guards';
import { blankEnquiryPoints } from './copy';
import { ENQUIRY_POINTS, type EnquiryPointId } from './labels';

export const enquiryValueSchema = z.enum(['TRUE', 'FALSE', 'NOT_SURE']);

export const modelEnquirySchema = z.object({
  points: z
    .array(
      z.object({
        point: z.string(),
        value: enquiryValueSchema,
        quote: z.string().nullable().optional(),
        noteBn: z.string().nullable().optional(),
      }),
    )
    .min(1),
});

export type GuardedEnquiryPoint = {
  point: EnquiryPointId;
  value: 'TRUE' | 'FALSE' | 'NOT_SURE';
  quote: string | null;
  noteBn: string | null;
};

export function guardEnquiryStructure(
  notes: string,
  raw: unknown,
): { output: { points: GuardedEnquiryPoint[] }; guardResult: string } {
  const parsed = modelEnquirySchema.safeParse(raw);
  if (!parsed.success) {
    return { output: { points: blankEnquiryPoints() }, guardResult: 'FAILED_SCHEMA' };
  }

  const byId = new Map(parsed.data.points.map((point) => [point.point, point]));
  let dropped = 0;
  let kept = 0;
  const points: GuardedEnquiryPoint[] = ENQUIRY_POINTS.map((spec) => {
    const found = byId.get(spec.id);
    if (!found || found.value === 'NOT_SURE') {
      return { point: spec.id, value: 'NOT_SURE', quote: null, noteBn: null };
    }
    const quote = found.quote?.trim() || '';
    const note = found.noteBn?.trim() || '';
    if (note) {
      const noteGuard = bengaliScriptGuard(note, [], 240);
      if (!noteGuard.ok) {
        dropped += 1;
        return { point: spec.id, value: 'NOT_SURE', quote: null, noteBn: null };
      }
    }
    if (!quoteAppearsInNotes(notes, quote)) {
      dropped += 1;
      return { point: spec.id, value: 'NOT_SURE', quote: null, noteBn: null };
    }
    kept += 1;
    return { point: spec.id, value: found.value, quote, noteBn: note || null };
  });

  if (kept === 0 && dropped > 0) {
    return { output: { points: blankEnquiryPoints() }, guardResult: 'FAILED_EVIDENCE' };
  }
  if (dropped > 0) return { output: { points }, guardResult: 'FAILED_EVIDENCE' };
  return { output: { points }, guardResult: 'PASSED' };
}

export const modelReturnSlipSchema = z.object({
  paragraphs: z.array(z.string().min(1)).min(1).max(4),
});

export function guardReturnSlip(
  raw: unknown,
  extraAllow: string[] = [],
): { ok: true; paragraphs: string[]; textBn: string } | { ok: false; reason: string } {
  const parsed = modelReturnSlipSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'FAILED_SCHEMA' };
  for (const paragraph of parsed.data.paragraphs) {
    const guard = bengaliScriptGuard(paragraph, extraAllow, 500);
    if (!guard.ok) return { ok: false, reason: guard.reason === 'length' ? 'FAILED_LENGTH' : `FAILED_${guard.reason.toUpperCase()}` };
  }
  const textBn = parsed.data.paragraphs.join('\n\n');
  const whole = bengaliScriptGuard(textBn, extraAllow, 1200);
  if (!whole.ok) return { ok: false, reason: whole.reason === 'length' ? 'FAILED_LENGTH' : `FAILED_${whole.reason.toUpperCase()}` };
  return { ok: true, paragraphs: parsed.data.paragraphs, textBn };
}

export const modelSummarySchema = z.object({
  summaryBn: z.string().min(1),
});

export function guardCaseSummary(
  raw: unknown,
  extraAllow: string[] = [],
): { ok: true; summaryBn: string } | { ok: false; reason: string } {
  const parsed = modelSummarySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'FAILED_SCHEMA' };
  const guard = bengaliScriptGuard(parsed.data.summaryBn, extraAllow, 700);
  if (!guard.ok) return { ok: false, reason: guard.reason === 'length' ? 'FAILED_LENGTH' : `FAILED_${guard.reason.toUpperCase()}` };
  return { ok: true, summaryBn: parsed.data.summaryBn.trim() };
}

export const modelLetterSchema = z.object({
  letterBn: z.string().min(1),
});

export function guardRejectionLetter(
  raw: unknown,
  extraAllow: string[] = [],
): { ok: true; letterBn: string } | { ok: false; reason: string } {
  const parsed = modelLetterSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'FAILED_SCHEMA' };
  const guard = bengaliScriptGuard(parsed.data.letterBn, extraAllow, 1200);
  if (!guard.ok) return { ok: false, reason: guard.reason === 'length' ? 'FAILED_LENGTH' : `FAILED_${guard.reason.toUpperCase()}` };
  return { ok: true, letterBn: parsed.data.letterBn.trim() };
}
