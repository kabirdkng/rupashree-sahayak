import {
  authoredCaseSummary,
  daysUntilPayment,
  evaluateApplication,
  hardFailures,
  todayISO,
} from '@rupashree/shared';
import { draftWitnessCount, personFromRow, presentCaseBrief, presentListItem, type AppRow } from './present';

type Decision = {
  action: string;
  letter_text_bn: string | null;
  note: string | null;
  decided_at: string | Date;
};

type Report = {
  id: string;
  eo_id: string;
  gp_secretary_name: string;
  answers: unknown;
  witnesses: unknown[];
  notes_text: string;
  recommend: boolean;
  submitted_at: string | Date;
};

export function buildDetail(row: AppRow & { latest_report?: Report | null; latest_decision?: Decision | null }) {
  const today = todayISO();
  const rules = evaluateApplication(personFromRow(row, today));
  const report = row.latest_report ?? null;
  const answers = (Array.isArray(report?.answers) ? report.answers : []) as Array<{ point: string; value: string }>;
  const falsePoints = answers.filter((answer) => answer.value === 'FALSE').map((answer) => answer.point);
  const unsurePoints = answers.filter((answer) => answer.value === 'NOT_SURE').map((answer) => answer.point);
  const witnessCount = row.state === 'ENQUIRY'
    ? draftWitnessCount(row)
    : Array.isArray(report?.witnesses)
      ? report.witnesses.length
      : null;
  const recommend = report?.recommend ?? null;
  const daysLeft = daysUntilPayment(row.marriage_date, today);
  const brief = presentCaseBrief({ row, rules, witnessCount, recommend, falsePoints, unsurePoints, daysLeft });
  const problems = brief.flags.filter((flag) => flag.severity !== 'info').map((flag) => flag.textBn);
  return {
    ...presentListItem({ ...row, recommend }, today),
    blockNameBn: row.block_name_bn ?? '',
    applicantDob: row.applicant_dob,
    groomName: row.groom_name,
    groomDob: row.groom_dob,
    bankLast4: row.bank_last4,
    ifsc: row.ifsc,
    bankInOwnName: row.bank_in_own_name,
    bornInWb: row.born_in_wb,
    residentYears: row.resident_years,
    parentsPermanentResident: row.parents_permanent_resident,
    unmarriedDeclared: row.unmarried_declared,
    firstMarriageDeclared: row.first_marriage_declared,
    documents: row.documents ?? {},
    enquiryDraft: row.enquiry_draft,
    rules,
    hardFailureIds: hardFailures(rules).map((rule) => rule.id),
    flags: brief.flags,
    summaryBn: authoredCaseSummary({
      applicantName: row.applicant_name,
      gpNameBn: row.gp_name_bn ?? '',
      villageBn: row.village_bn,
      income: Number(row.family_income),
      daysLeft,
      witnessCount,
      recommend,
      problems,
    }),
    enquiry: report
      ? {
          id: report.id,
          eoId: report.eo_id,
          gpSecretaryName: report.gp_secretary_name,
          answers: report.answers,
          witnesses: report.witnesses,
          notesText: report.notes_text,
          recommend: report.recommend,
          submittedAt: report.submitted_at instanceof Date ? report.submitted_at.toISOString() : report.submitted_at,
        }
      : null,
    latestDecision: row.latest_decision
      ? {
          action: row.latest_decision.action,
          letterTextBn: row.latest_decision.letter_text_bn,
          note: row.latest_decision.note,
          decidedAt: row.latest_decision.decided_at instanceof Date
            ? row.latest_decision.decided_at.toISOString()
            : row.latest_decision.decided_at,
        }
      : null,
  };
}
