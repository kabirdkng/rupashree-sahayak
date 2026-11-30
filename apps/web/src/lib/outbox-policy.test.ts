import { describe, expect, it } from 'vitest';
import { DROPPED_UNOWNED_NOTE, partitionOutbox, outboxAction } from './outbox-policy';

describe('outbox after a failed submit', () => {
  it('keeps the report when the token has expired', () => {
    expect(outboxAction(401, 'আবার ঢুকতে হবে।')).toBe('keep');
  });

  it('retries a dropped network and a server error', () => {
    expect(outboxAction(undefined, 'নেটওয়ার্ক নেই।')).toBe('retry');
    expect(outboxAction(503, 'সার্ভার')).toBe('retry');
  });

  it('drops a rejection that will not succeed later', () => {
    expect(outboxAction(400, 'তথ্যটা ঠিক নয়।')).toBe('drop');
  });
});

describe('outbox items saved before they were tagged with a user', () => {
  const legacy = { id: 'old', applicationId: 'app-1', body: { version: 1 } };

  it('gives an untagged report only to the enquiry officer', () => {
    expect(partitionOutbox([legacy], 'officer-1', 'ENQUIRY_OFFICER')).toEqual({
      keep: [{ ...legacy, userId: 'officer-1' }],
      dropIds: [],
    });
  });

  it('says an old report on this phone was cleared', () => {
    expect(DROPPED_UNOWNED_NOTE).toBe('এই ফোনের একটা পুরনো রিপোর্ট মুছে দেওয়া হলো।');
    expect(DROPPED_UNOWNED_NOTE).not.toContain('এনকোয়ারি');
  });

  it('drops an untagged report for anyone else', () => {
    expect(partitionOutbox([legacy], 'clerk-1', 'RECEIVER')).toEqual({
      keep: [],
      dropIds: ['old'],
    });
  });

  it('does not hand another person\'s report over', () => {
    const theirs = { ...legacy, userId: 'officer-2' };
    expect(partitionOutbox([theirs], 'officer-1', 'ENQUIRY_OFFICER')).toEqual({ keep: [], dropIds: [] });
    expect(partitionOutbox([theirs], 'officer-2', 'ENQUIRY_OFFICER').keep).toEqual([theirs]);
  });
});
