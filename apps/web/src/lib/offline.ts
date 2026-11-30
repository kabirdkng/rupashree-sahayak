import type { EnquiryDraft } from './types';

export type OutboxItem = {
  id: string;
  userId: string;
  applicationId: string;
  body: Record<string, unknown>;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rupashree', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox');
      else request.transaction?.objectStore('outbox').clear();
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

export async function listOutbox(userId: string): Promise<OutboxItem[]> {
  const db = await openDb();
  const rows = await requestToPromise(db.transaction('outbox').objectStore('outbox').getAll());
  return ((rows as OutboxItem[]) ?? []).filter((item) => item.userId === userId);
}

export async function removeOutbox(id: string): Promise<void> {
  const db = await openDb();
  await requestToPromise(db.transaction('outbox', 'readwrite').objectStore('outbox').delete(id));
}
