import { partitionOutbox, type StoredOutboxItem } from './outbox-policy';
import type { EnquiryDraft } from './types';

export type OutboxItem = StoredOutboxItem & { userId: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rupashree', 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadDraft(applicationId: string): Promise<EnquiryDraft | null> {
  const db = await openDb();
  const value = await requestToPromise(db.transaction('drafts').objectStore('drafts').get(applicationId));
  return (value as EnquiryDraft | undefined) ?? null;
}

export async function saveDraft(applicationId: string, draft: EnquiryDraft): Promise<void> {
  const db = await openDb();
  await requestToPromise(db.transaction('drafts', 'readwrite').objectStore('drafts').put(draft, applicationId));
}

export async function clearDraft(applicationId: string): Promise<void> {
  const db = await openDb();
  await requestToPromise(db.transaction('drafts', 'readwrite').objectStore('drafts').delete(applicationId));
}

export async function enqueueOutbox(item: OutboxItem): Promise<void> {
  const db = await openDb();
  await requestToPromise(db.transaction('outbox', 'readwrite').objectStore('outbox').put(item, item.id));
}

export async function listOutbox(userId: string, role: string): Promise<{ items: OutboxItem[]; dropped: boolean }> {
  const db = await openDb();
  const rows = ((await requestToPromise(db.transaction('outbox').objectStore('outbox').getAll())) ?? []) as StoredOutboxItem[];
  const { keep, dropIds } = partitionOutbox(rows, userId, role);
  const claimed = keep.filter((item) => !rows.some((row) => row.id === item.id && row.userId === userId));
  if (claimed.length || dropIds.length) {
    const tx = db.transaction('outbox', 'readwrite');
    for (const item of claimed) tx.objectStore('outbox').put(item, item.id);
    for (const id of dropIds) tx.objectStore('outbox').delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  return { items: keep, dropped: dropIds.length > 0 };
}

export async function removeOutbox(id: string): Promise<void> {
  const db = await openDb();
  await requestToPromise(db.transaction('outbox', 'readwrite').objectStore('outbox').delete(id));
}
