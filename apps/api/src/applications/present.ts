import {
  caseFlags,
  daysBetween,
  daysUntilPayment,
  todayISO,
  waitingReasonBn,
  type AppState,
  type CaseFlag,
  type PersonInput,
  type RuleResult,
} from '@rupashree/shared';

export type AppRow = {
  id: string;
  block_id: string;
  gp_id: string;
  application_no: string;
  applicant_name: string;
  applicant_dob: string;
  groom_name: string;
  groom_dob: string;
  family_income: number;
  marriage_date: string;
  received_on: string;
  village_bn: string;
  bank_last4: string | null;
  ifsc: string | null;
  bank_in_own_name: boolean;
  born_in_wb: boolean;
  resident_years: number | null;
  parents_permanent_resident: boolean;
  unmarried_declared: boolean;
  first_marriage_declared: boolean;
  documents: Record<string, boolean>;
  enquiry_draft: { witnesses?: unknown[] } | null;
  state: AppState;
  assigned_eo_id: string | null;
  version: number;
  created_at: Date | string;
  updated_at: Date | string;
  gp_name_bn?: string;
  block_name_bn?: string;
  step_started_at?: Date | string | null;
  recommend?: boolean | null;
};

export function kolkataDay(value: Date | string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  if (value instanceof Date) return todayISO(value);
  return String(value).slice(0, 10);
}

export function personFromRow(row: AppRow, today = todayISO()): PersonInput {
  return {
    applicantDob: row.applicant_dob,
    groomDob: row.groom_dob,
    familyIncome: Number(row.family_income),
    marriageDate: row.marriage_date,
    receivedOn: row.received_on,
    bornInWb: row.born_in_wb,
    residentYears: row.resident_years,
    parentsPermanentResident: row.parents_permanent_resident,
    unmarriedDeclared: row.unmarried_declared,
    firstMarriageDeclared: row.first_marriage_declared,
    bankInOwnName: row.bank_in_own_name,
    ifsc: row.ifsc,
    documents: row.documents ?? {},
    today,
  };
}

export function draftWitnessCount(row: AppRow): number | null {
  const witnesses = row.enquiry_draft?.witnesses;
  return Array.isArray(witnesses) ? witnesses.length : null;
}

export function presentListItem(row: AppRow, today = todayISO()) {
  const daysLeft = daysUntilPayment(row.marriage_date, today);
  const witnessCount = row.state === 'ENQUIRY' ? draftWitnessCount(row) : null;
  const started = kolkataDay(row.step_started_at ?? row.created_at, today);
  return {
    id: row.id,
    applicationNo: row.application_no,
    applicantName: row.applicant_name,
    gpId: row.gp_id,
    gpNameBn: row.gp_name_bn ?? '',
    villageBn: row.village_bn,
    state: row.state,
    marriageDate: row.marriage_date,
    receivedOn: row.received_on,
    daysLeft,
    waitingReason: waitingReasonBn({
      state: row.state as Parameters<typeof waitingReasonBn>[0]['state'],
      witnessCount,
      recommend: row.recommend ?? null,
    }),
    daysAtStep: Math.max(0, daysBetween(started, today)),
    assignedEoId: row.assigned_eo_id,
    recommend: row.recommend ?? null,
    familyIncome: Number(row.family_income),
    version: row.version,
  };
}

export function presentCaseBrief(input: {
  row: AppRow;
  rules: RuleResult[];
  witnessCount: number | null;
  recommend: boolean | null;
  falsePoints: string[];
  unsurePoints: string[];
  daysLeft: number;
}): { flags: CaseFlag[] } {
  return {
    flags: caseFlags({
      rules: input.rules,
      witnessCount: input.witnessCount,
      recommend: input.recommend,
      falsePoints: input.falsePoints,
      unsurePoints: input.unsurePoints,
      daysLeft: input.daysLeft,
    }),
  };
}
