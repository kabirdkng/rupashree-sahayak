export const SIGN_IN_AGAIN_NOTE =
  'আবার ঢুকতে হবে। যে রিপোর্ট জমা হয়নি, সেটা এই ফোনে আছে। একই নামে ঢুকলে সেটা পাঠানো হবে।';

export type OutboxAction = 'keep' | 'retry' | 'drop';

/** 401 keeps the report for the same user. Network and 5xx wait. Other 4xx are dropped. */
export function outboxAction(status: number | undefined, message: string): OutboxAction {
  if (status === 401) return 'keep';
  if (status != null && status >= 500) return 'retry';
  if (message.includes('নেটওয়ার্ক')) return 'retry';
  return 'drop';
}

export type StoredOutboxItem = {
  id: string;
  userId?: string;
  applicationId: string;
  body: Record<string, unknown>;
};

export const DROPPED_UNOWNED_NOTE = 'একটা পুরনো রিপোর্ট এই ফোনে ছিল। সেটা এনকোয়ারি অফিসারের নয়, তাই বাদ দেওয়া হলো।';

/** An untagged report is only kept for the enquiry officer. Anyone else causes it to be dropped. */
export function partitionOutbox(
  items: StoredOutboxItem[],
  userId: string,
  role: string,
): { keep: Array<StoredOutboxItem & { userId: string }>; dropIds: string[] } {
  const keep: Array<StoredOutboxItem & { userId: string }> = [];
  const dropIds: string[] = [];
  for (const item of items) {
    if (item.userId === userId) keep.push({ ...item, userId });
    else if (!item.userId && role === 'ENQUIRY_OFFICER') keep.push({ ...item, userId });
    else if (!item.userId) dropIds.push(item.id);
  }
  return { keep, dropIds };
}
