# Ops runbook — demo data only

This application holds **fictional demo data** for the Rupashree Prakalpa workflow. It is
not cleared for real applicant names, Aadhaar, EPIC, phone numbers, addresses, or full bank
accounts. Before any real data is loaded, stop and complete the production-class gate in
[`REVIEW_AND_RELEASE_GATE.md`](REVIEW_AND_RELEASE_GATE.md) (DPIA, retention, access review,
incident process, and an encrypted backup drill).

Use this runbook for the private pilot with seeded demo rows. Commands assume the two
database URLs from `.env`:

- `DATABASE_ADMIN_URL` — the table owner. Use it for backup, restore, migrations, and seed.
- `DATABASE_URL` — the restricted `rupashree_app` role. Use it for the API and for checks
  that prove RLS is active.

Never paste passwords, dumps, or connection strings into a ticket, chat, or commit. Pull
them from the secret manager at the time of the operation. On a shared host, prefer a
`.pgpass` file (`PGPASSFILE`) or the platform's secret injection so a password is not left
in shell history or process arguments.

---

## 1. Backup

Take a backup before every migration, before a demo reset anyone cares about, and on the
schedule the host requires. Use the owner URL so row-level security does not hide rows.

```bash
export BACKUP_DIR="${BACKUP_DIR:-$HOME/rupashree-backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

pg_dump \
  --dbname "$DATABASE_ADMIN_URL" \
  --format=custom \
  --no-owner \
  --file "$BACKUP_DIR/rupashree-$STAMP.dump"

sha256sum "$BACKUP_DIR/rupashree-$STAMP.dump" > "$BACKUP_DIR/rupashree-$STAMP.dump.sha256"
# macOS: use `shasum -a 256` in place of `sha256sum`.
```

Store the dump and checksum outside the application host (object storage with encryption at
rest and restricted access). Do not commit a dump.

Verify the archive is readable before you rely on it:

```bash
pg_restore --list "$BACKUP_DIR/rupashree-$STAMP.dump" | head
sha256sum --check "$BACKUP_DIR/rupashree-$STAMP.dump.sha256"
```

## 2. Restore and row-count verification

Restore into a **scratch database** first. Only restore over the live database after the
scratch restore and the row counts match the source.

```bash
# Owner connection details, without the database name.
export PGHOST="..." PGPORT="5432" PGUSER="..." PGPASSWORD="..."

createdb rupashree_restore_check
psql -d rupashree_restore_check -c "CREATE ROLE rupashree_app LOGIN NOSUPERUSER NOBYPASSRLS" 2>/dev/null || true

pg_restore \
  --dbname "dbname=rupashree_restore_check host=$PGHOST port=$PGPORT user=$PGUSER" \
  --no-owner \
  --exit-on-error \
  "$BACKUP_DIR/rupashree-$STAMP.dump"
```

Compare exact counts on the source and the restored copy. Record both outputs in the
release ticket.

```bash
cat > row-count.sql <<'SQL'
SELECT 'blocks' AS table_name, count(*) FROM blocks
UNION ALL SELECT 'gram_panchayats', count(*) FROM gram_panchayats
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'applications', count(*) FROM applications
UNION ALL SELECT 'enquiry_reports', count(*) FROM enquiry_reports
UNION ALL SELECT 'decisions', count(*) FROM decisions
UNION ALL SELECT 'application_events', count(*) FROM application_events
UNION ALL SELECT 'ai_suggestions', count(*) FROM ai_suggestions
ORDER BY table_name;
SQL
```

Run the same query against both URLs:

```bash
psql "$DATABASE_ADMIN_URL" -f row-count.sql > source-counts.txt
psql "dbname=rupashree_restore_check host=$PGHOST port=$PGPORT user=$PGUSER" \
  -f row-count.sql > restored-counts.txt
diff -u source-counts.txt restored-counts.txt
```

The restore is good only when `diff` is empty **and** the restored copy passes:

```bash
psql "dbname=rupashree_restore_check host=$PGHOST port=$PGPORT user=$PGUSER" \
  -c "SELECT current_user, rolbypassrls FROM pg_roles WHERE rolname = current_user"
# Keep the same APP_DB_PASSWORD as the live environment: migrate also updates the
# cluster-wide rupashree_app password.
DATABASE_ADMIN_URL="postgres://$PGUSER:$PGPASSWORD@$PGHOST:$PGPORT/rupashree_restore_check" \
  pnpm db:migrate   # must be a no-op
```

To replace a broken live database: stop the API, take a fresh backup of the broken state,
restore the last known-good dump into the target database, run migrations, start the API,
then check `/ready`, `/health`, and one login. Never run `pnpm db:seed` to recover a
database that contains data you want.

Clean up the scratch copy after the ticket is closed:

```bash
dropdb rupashree_restore_check
```

## 3. Secret rotation

Rotate on a schedule, after a suspected exposure, and whenever a person with access leaves.
Change one secret at a time and record the time of the change.

### `JWT_SECRET`

1. Generate a new secret (at least 32 characters; the repo rejects sample values):

   ```bash
   openssl rand -base64 48
   ```

2. Put it in the secret manager, not in a file, ticket, or shell history. Use a read
   without echo or the platform's secret UI.
3. Deploy the API with the new value. All existing sessions become invalid because the API
   supports one signing key; tell the pilot users they must log in again.
4. Confirm a fresh login works and that an old cookie is rejected with the Bangla 401.

### `APP_DB_PASSWORD`

`pnpm db:migrate` sets the `rupashree_app` password from `APP_DB_PASSWORD` when that variable
is present, so the secret manager and the role must stay in sync.

1. Generate a new password and store it in the secret manager as `APP_DB_PASSWORD`.
2. Update the role as the owner. Use `\password` so the new password is prompted and is
   not echoed into shell history:

   ```bash
   psql "$DATABASE_ADMIN_URL"
   # inside psql:
   \password rupashree_app
   ```

3. Update `DATABASE_URL` (URL-encode special characters) and `APP_DB_PASSWORD` in the API
   environment, then restart the API.
4. Confirm the API boots (the RLS boot assertion still passes) and `/ready` returns 200.
5. Roll any other service that uses `rupashree_app`; old connections keep working until they
   are recycled, so restart them deliberately.

### Demo seed reset

This is destructive and **demo-only**. It deletes demo applications, history, decisions,
and AI drafts, then recreates the seeded block.

```bash
# Check which database the URLs point at first. Never run this against a live pilot.
psql "$DATABASE_ADMIN_URL" -c "SELECT current_database(), current_user"

pnpm db:seed
```

In Docker Compose:

```bash
docker compose run --rm api node apps/api/dist/db/seed.js
```

Take a backup first if anyone cares about the current demo state. Re-running seed is the
documented way to get back to the known demo rows; it is never a production repair step.

## 4. Alerts and thresholds

Wire these to the host's monitor with the on-call route named in the release ticket. The API
emits one JSON line per request (`timestamp`, `requestId`, `method`, `path`, `status`,
`durationMs`); health and readiness probes are skipped. Filters and applicant identifiers
are deliberately absent, so build alerts from `status`, `path`, and counts only.

| Signal | Threshold | Source | First action |
|---|---|---|---|
| API 5xx rate | > 1% of requests for 5 minutes | Request log `status >= 500` | Check `/ready`, recent deploy, and database errors; roll back the image digest if the rate started at deploy. |
| Login failures | > 20% of `/auth/login` requests for 5 minutes | Request log `path = "/auth/login"` and `status = 401/429` | Check for a credential-stuffing burst and the in-memory lockout; confirm the seeded passwords were not rotated by accident. |
| DB pool saturation | > 80% of `max_connections` for 5 minutes, or connect timeouts in API logs | Postgres `pg_stat_activity` | Find long transactions; restart one API instance at a time; raise the pool only with a matching `max_connections`. |
| Stuck `PENDING` suggestions | Any row older than 5 minutes | `ai_suggestions` | Check Redis and the worker; jobs fall back inline when Redis is down. |
| CSP violations | Any new blocked origin/directive, or a sustained spike | `/csp-report` log line `CSP violation` | Compare with the current CSP; never add `unsafe-inline`/`unsafe-eval` to silence a report. |
| API latency | p95 `/applications` > 1 s | Request log duration | Check database load and the connection pool; this is advisory until pagination lands. |

Connection query:

```sql
SELECT
  (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()) AS connections,
  (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections;
```

The API opens two pools (app and admin), each capped at 10 connections per instance
(`apps/api/src/db/pool.ts`). Budget `instances × 20` plus migration and admin sessions; do
not let the sum approach `max_connections`.

Stuck suggestions query:

```sql
SELECT count(*) AS stuck
FROM ai_suggestions
WHERE guard_result = 'PENDING'
  AND created_at < now() - interval '5 minutes';
```

If the count is non-zero, check `REDIS_URL` and the worker logs. With Redis unavailable the
API runs jobs inline, so a stuck row usually means the process died mid-job or the model
call is hanging past its timeout.

## 5. Rollback

Deploy by image **digest**, not `latest`. Record the previous digest in the release ticket
before the new deploy so rollback does not depend on memory.

```bash
# Current image and digest (example for a Docker host).
docker inspect --format '{{index .RepoDigests 0}}' rupashree-api:current
```

Rollback steps:

1. Re-deploy the previous digest with the same database URLs and secret references.
2. Check `/ready` (200), `/health` (200), one login, and one read of `/applications`.
3. Preserve logs and write an incident note before investigating.
4. Add a regression test before re-deploying the bad change.

Migration rule: **migrations are forward-only** in this repo. Take a backup or snapshot
before `pnpm db:migrate`. If a migration is bad, restore the snapshot; do not hand-edit
production tables and do not "fix" data with seed. Migrations are additive and re-runnable
where possible, and a shipped migration file is never edited.

Safe feature rollbacks:

- Model problems: set `AI_ENABLED=false`; authored Bangla fallbacks still run.
- Job worker problems: unset `REDIS_URL`; suggestions run inline in the API process.
- Request-log noise or malformed lines: the log line contains no PII; fix forward rather
  than disabling the middleware, because request IDs are needed for support.

Rollback triggers: 5xx rate above 1% for 5 minutes, login failure rate above 20% for 5
minutes, a block-isolation alert, an append-only trigger firing unexpectedly, or any P0
security report.

## 6. Routine checks

- `GET /health` is liveness only. It returns `{ "ok": true }` in production.
- `GET /ready` runs `SELECT 1` on the restricted app pool and returns 200
  `{ "ready": true }` or 503 `{ "ready": false }`. It never returns role names, hosts, or
  error text. Point the load balancer at `/ready` and the process supervisor at `/health`.
- On `SIGTERM`, the API enables Nest shutdown hooks: the Postgres pools close
  (`DbService.onModuleDestroy`) and the suggestions worker/queue close
  (`SuggestionsService.onModuleDestroy`). Give the platform a termination grace period long
  enough for in-flight requests.
- Re-run the backup/restore drill once on the pilot host and attach the row-count diff to
  the release ticket. A documented runbook is not the same as a performed restore.
