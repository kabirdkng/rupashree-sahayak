export const APP_STATES = [
  'RECEIVED',
  'RETURNED_TO_APPLICANT',
  'ACCEPTED',
  'ENQUIRY',
  'AWAITING_SANCTION',
  'SANCTIONED',
  'REJECTED',
  'SENT_FOR_PAYMENT',
  'PAID',
] as const;

export type AppState = (typeof APP_STATES)[number];

export const ROLES = ['RECEIVER', 'ENQUIRY_OFFICER', 'SANCTIONING_OFFICER', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const DECISION_ACTIONS = [
  'ACCEPT',
  'RETURN',
  'ASSIGN',
  'SUBMIT_ENQUIRY',
  'SANCTION',
  'REJECT',
  'RETURN_TO_ENQUIRY',
  'SEND_FOR_PAYMENT',
  'MARK_PAID',
] as const;

export type DecisionAction = (typeof DECISION_ACTIONS)[number];

export type Transition = {
  from: AppState;
  action: DecisionAction;
  to: AppState;
  roles: readonly Role[];
};

export const TRANSITIONS: readonly Transition[] = [
  { from: 'RECEIVED', action: 'ACCEPT', to: 'ACCEPTED', roles: ['RECEIVER', 'ADMIN'] },
  { from: 'RECEIVED', action: 'RETURN', to: 'RETURNED_TO_APPLICANT', roles: ['RECEIVER', 'ADMIN'] },
  { from: 'ACCEPTED', action: 'ASSIGN', to: 'ENQUIRY', roles: ['RECEIVER', 'SANCTIONING_OFFICER', 'ADMIN'] },
  { from: 'ENQUIRY', action: 'SUBMIT_ENQUIRY', to: 'AWAITING_SANCTION', roles: ['ENQUIRY_OFFICER', 'ADMIN'] },
  { from: 'AWAITING_SANCTION', action: 'SANCTION', to: 'SANCTIONED', roles: ['SANCTIONING_OFFICER', 'ADMIN'] },
  { from: 'AWAITING_SANCTION', action: 'REJECT', to: 'REJECTED', roles: ['SANCTIONING_OFFICER', 'ADMIN'] },
  {
    from: 'AWAITING_SANCTION',
    action: 'RETURN_TO_ENQUIRY',
    to: 'ENQUIRY',
    roles: ['SANCTIONING_OFFICER', 'ADMIN'],
  },
  {
    from: 'SANCTIONED',
    action: 'SEND_FOR_PAYMENT',
    to: 'SENT_FOR_PAYMENT',
    roles: ['SANCTIONING_OFFICER', 'ADMIN'],
  },
  {
    from: 'SENT_FOR_PAYMENT',
    action: 'MARK_PAID',
    to: 'PAID',
    roles: ['SANCTIONING_OFFICER', 'RECEIVER', 'ADMIN'],
  },
];

export const TERMINAL_STATES: readonly AppState[] = ['RETURNED_TO_APPLICANT', 'REJECTED', 'PAID'];

export type TransitionResult =
  | { ok: true; to: AppState }
  | { ok: false; reason: 'forbidden_transition' | 'forbidden_role' };

export function transition(from: AppState, action: DecisionAction, role: Role): TransitionResult {
  const match = TRANSITIONS.find((item) => item.from === from && item.action === action);
  if (!match) return { ok: false, reason: 'forbidden_transition' };
  if (!match.roles.includes(role)) return { ok: false, reason: 'forbidden_role' };
  return { ok: true, to: match.to };
}

export function isOpenState(state: AppState): boolean {
  return !TERMINAL_STATES.includes(state);
}
