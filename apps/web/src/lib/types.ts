import type { AppState, CaseFlag, Role, RuleResult } from '@rupashree/shared';

export type SessionUser = {
  id: string;
  username: string;
  role: Role;
  blockId: string;
  nameBn: string;
};

/** The browser keeps only the display user; the token lives in an HttpOnly cookie. */
export type Session = { user: SessionUser };

/** Login response for API/CLI clients. The browser ignores `token`. */
export type LoginResult = { token: string; user: SessionUser };

export type ListItem = {
  id: string;
  applicationNo: string;
  applicantName: string;
  gpId: string;
  gpNameBn: string;
  villageBn: string;
  state: AppState;
  marriageDate: string;
  receivedOn: string;
  daysLeft: number;
  waitingReason: string;
  daysAtStep: number;
  assignedEoId: string | null;
  recommend: boolean | null;
  familyIncome: number;
  version: number;
};

export type Witness = { name: string; address: string; phone: string; supports: boolean };

export type EnquiryDraft = {
  gpSecretaryName?: string;
  notesText?: string;
  recommend?: boolean | null;
  answers?: Record<string, 'TRUE' | 'FALSE' | ''>;
  sources?: Record<string, 'HUMAN' | 'AI_ACCEPTED' | 'AI_EDITED'>;
  witnesses?: Witness[];
  idempotencyKey?: string;
};

export type CaseDetail = ListItem & {
  blockNameBn: string;
  applicantDob: string;
  groomName: string;
  groomDob: string;
  bankLast4: string | null;
  ifsc: string | null;
  bankInOwnName: boolean;
  bornInWb: boolean;
  residentYears: number | null;
  parentsPermanentResident: boolean;
  unmarriedDeclared: boolean;
  firstMarriageDeclared: boolean;
  documents: Record<string, boolean>;
  enquiryDraft: EnquiryDraft | null;
  rules: RuleResult[];
  hardFailureIds: string[];
  flags: CaseFlag[];
  summaryBn: string;
  enquiry: null | {
    id: string;
    eoId: string;
    gpSecretaryName: string;
    answers: Array<{ point: string; value: string; source?: string }>;
    witnesses: Witness[];
    notesText: string;
    recommend: boolean;
    submittedAt: string;
  };
  latestDecision: null | {
    action: string;
    letterTextBn: string | null;
    note: string | null;
    decidedAt: string;
  };
};

export type Suggestion = {
  id: string;
  kind: string;
  output: {
    textBn?: string;
    paragraphs?: string[];
    summaryBn?: string;
    letterBn?: string;
    points?: Array<{
      point: string;
      value: 'TRUE' | 'FALSE' | 'NOT_SURE';
      quote: string | null;
      noteBn: string | null;
    }>;
  };
  guardResult: string;
  outcome: string | null;
};

export type Meta = {
  block: { nameBn: string; nameEn: string; districtBn: string; districtEn: string } | null;
  gps: Array<{ id: string; nameBn: string; nameEn: string }>;
  officers: Array<{ id: string; nameBn: string; username: string; role: string }>;
  me: SessionUser;
};
