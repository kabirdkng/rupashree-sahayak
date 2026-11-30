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

/** Old queued reports have no user id. The first signed-in user on this phone claims them. */
export function claimOutboxItems(items: StoredOutboxItem[], userId: string): Array<StoredOutboxItem & { userId: string }> {
  const visible: Array<StoredOutboxItem & { userId: string }> = [];
  for (const item of items) {
    if (!item.userId) visible.push({ ...item, userId });
    else if (item.userId === userId) visible.push({ ...item, userId: item.userId });
  }
  return visible;
}
