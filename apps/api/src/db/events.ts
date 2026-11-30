import type { PoolClient } from 'pg';

export async function insertEvent(
  client: PoolClient,
  event: {
    applicationId: string;
    actorId: string | null;
    type: string;
    fromState?: string | null;
    toState?: string | null;
    payload?: unknown;
    createdAt?: string | null;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO application_events (application_id, actor_id, type, from_state, to_state, payload, created_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, COALESCE($7::timestamptz, now()))`,
    [
      event.applicationId,
      event.actorId,
      event.type,
      event.fromState ?? null,
      event.toState ?? null,
      JSON.stringify(event.payload ?? {}),
      event.createdAt ?? null,
    ],
  );
}
