import { describe, expect, it } from 'vitest';
import { APP_STATES, DECISION_ACTIONS, ROLES, TRANSITIONS, transition, type AppState, type DecisionAction, type Role } from './states';

describe('state machine', () => {
  it('allows every listed transition for its roles and no others', () => {
    for (const item of TRANSITIONS) {
      for (const role of ROLES) {
        const result = transition(item.from, item.action, role);
        if (item.roles.includes(role)) {
          expect(result).toEqual({ ok: true, to: item.to });
        } else {
          expect(result).toEqual({ ok: false, reason: 'forbidden_role' });
        }
      }
    }
  });

  it('rejects every state and action pair that is not in the table', () => {
    const allowed = new Set(TRANSITIONS.map((item) => `${item.from}:${item.action}`));
    for (const from of APP_STATES) {
      for (const action of DECISION_ACTIONS) {
        if (allowed.has(`${from}:${action}`)) continue;
        expect(transition(from as AppState, action as DecisionAction, 'ADMIN')).toEqual({
          ok: false,
          reason: 'forbidden_transition',
        });
      }
    }
  });

  it('covers the three worker steps and both ways out of sanction', () => {
    expect(transition('RECEIVED', 'ACCEPT', 'RECEIVER').ok).toBe(true);
    expect(transition('RECEIVED', 'RETURN', 'RECEIVER').ok).toBe(true);
    expect(transition('ENQUIRY', 'SUBMIT_ENQUIRY', 'ENQUIRY_OFFICER').ok).toBe(true);
    expect(transition('AWAITING_SANCTION', 'SANCTION', 'SANCTIONING_OFFICER').ok).toBe(true);
    expect(transition('AWAITING_SANCTION', 'REJECT', 'SANCTIONING_OFFICER').ok).toBe(true);
    expect(transition('AWAITING_SANCTION', 'RETURN_TO_ENQUIRY', 'SANCTIONING_OFFICER').ok).toBe(true);
    expect(transition('AWAITING_SANCTION', 'SANCTION', 'RECEIVER')).toEqual({ ok: false, reason: 'forbidden_role' });
    expect(transition('PAID', 'SANCTION', 'ADMIN')).toEqual({ ok: false, reason: 'forbidden_transition' });
  });

  it('does not let the enquiry officer sanction or the receiver reject', () => {
    const blocked: Array<[AppState, DecisionAction, Role]> = [
      ['AWAITING_SANCTION', 'REJECT', 'ENQUIRY_OFFICER'],
      ['AWAITING_SANCTION', 'SANCTION', 'RECEIVER'],
      ['RECEIVED', 'ACCEPT', 'ENQUIRY_OFFICER'],
      ['ENQUIRY', 'SUBMIT_ENQUIRY', 'SANCTIONING_OFFICER'],
      ['SANCTIONED', 'MARK_PAID', 'SANCTIONING_OFFICER'],
    ];
    for (const [from, action, role] of blocked) {
      expect(transition(from, action, role).ok).toBe(false);
    }
  });
});
