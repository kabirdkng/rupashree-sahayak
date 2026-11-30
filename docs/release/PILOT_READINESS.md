# Pilot readiness — demo data

**Goal:** a private pilot with fictional/demo data, one block, named staff. Not production
with real applicant data. "100%" here means every code-side P0/P1 is closed and the only
remaining blockers are external hosting/secrets.

## Current state on `main` (after AI, ops, CSP, and pagination merges)

| Area | Status |
|---|---|
| Workflow, state machine, eligibility, deadlines | Ready |
| Block isolation, assignment isolation, append-only history | Ready |
| RLS boot assertion, `no-store`, CORS trim | Ready |
| Static security headers + enforced nonce CSP | Ready — one `Content-Security-Policy` |
| HttpOnly cookie session + same-origin `/api` proxy | Ready |
| Login lockout (in-memory) | Ready for one instance |
| Date validation, receipt serial >999 | Ready |
| Playwright coverage | Ready (9 tests) |
| Vercel preview build gate | Ready |
| Strict CSP | Ready (per-request nonce, no `unsafe-inline`/`unsafe-eval`) |
| Model quota, usage, model identity, spans | **Ready (PR B)** — per-user daily quota, `usage`/`model`/`timings` stored |
| Readiness endpoint, graceful shutdown, request logs | **Ready (PR C)** |
| Backup/restore runbook, alert thresholds | Runbook ready; host drill and alert route still open |
| Pagination / load test | **Open (P2)** |
| A11y: filter group semantics, announced errors, 48px topbar | Ready |
| Live API host + Vercel production + `[LIVE_URL]` | **External blocker** |

## Pilot gate

A pilot is go when:

- [ ] No P0 open.
- [ ] Every P1 has a dated mitigation or is closed.
- [x] Strict CSP is enforced, not report-only.
- [ ] The cookie session works through the same-origin proxy.
- [x] Login lockout works.
- [ ] Demo passwords are rotated for the pilot.
- [x] Model quota and usage are recorded; fallback rate is visible.
- [x] `/ready` checks the database; shutdown is graceful; request logs have no PII.
      Implemented and tested in PR C; re-check on the pilot host.
- [ ] Backup and restore have been performed once on the pilot host. The local runbook is ready. Runbook and row-count check are in
      `docs/release/OPS_RUNBOOK.md`; the host drill is still open.
- [x] Lighthouse mobile measured: `/login` 100/100/100/100, `/` 100/100/100/100. See `LIGHTHOUSE.md`.
- [ ] A smoke run passes on the pilot URL: login, scrutiny, enquiry, sanction, history.
- [ ] Data is demo only; no real Aadhaar/EPIC/account/phone.

## Implementation PRs

### PR A — Strict CSP and a11y (P0/P2)

Status: merged to `main`.

- Add `apps/web/src/middleware.ts` with a per-request nonce and enforcing
  `Content-Security-Policy`.
- Remove every `style={{ ... }}` from components/pages; add classes in `globals.css`.
- Keep `script-src 'self' 'nonce-…' 'strict-dynamic'`; no `unsafe-inline`/`unsafe-eval`
  in production.
- Keep `connect-src 'self'` because the API is proxied.
- Update `headers.spec.ts` to expect enforcing CSP and nonce-tagged scripts.
- A11y: labelled filter group with `aria-pressed`, `role="alert"` on error banners,
  minimum 48px topbar targets.
- Nonce tradeoff: the root layout is `force-dynamic` so prerendered HTML cannot serve
  nonce-less scripts.
- Rollback: send the same policy as `Content-Security-Policy-Report-Only` and drop the
  enforcing header from `middleware.ts`.

### PR B — AI usage, model identity, quota (P1)

**Status: merged to `main`.** Migration `003_ai_usage.sql`; tests
`apps/api/test/ai-quota.e2e.ts` and `apps/api/test/quota.test.ts`.

- Migration: `ai_suggestions` gets `requested_by`, `model`, `usage`, `timings`
  (`facts_ms`, `model_ms`, `guard_ms`, `total_ms`), plus the `(requested_by, created_at)`
  quota index.
- `llm.ts` returns `{ value, model, usage, mode, durationMs }`; it never returns or stores
  the key.
- `SuggestionsService` records model/usage/timings; stores `requested_by`; keeps `model`
  null on fallback or guard failure.
- Daily quota per user, `SUGGESTION_DAILY_LIMIT=50`, counted over the Asia/Kolkata day;
  429 with Bangla copy. A deduplicated replay does not spend quota.
- Metrics: fallback/guard counts already exist; the suggestion row now carries usage and
  the model name.
- Tests: quota boundary and helper, model/usage/timings stored, fallback works with the
  model off, no PII.
- Rollback: stop writing new columns; all are nullable and old code ignores them.

### PR C — Ops readiness (P1)

Status: merged to `main`.

Implemented on `pr/ops-readiness`:

- `GET /ready`: `SELECT 1` on the app pool; 200/503. `/health` stays liveness.
- `app.enableShutdownHooks()`; `DbService` ends both pools and the suggestions
  worker/queue close on module destroy.
- `RequestLogMiddleware`: request-id middleware and one structured JSON log line per
  request (no query/PII); `/health` and `/ready` are skipped.
- `docs/release/OPS_RUNBOOK.md`: backup, restore with row counts, rotate secrets,
  alert thresholds, rollback digest/migration rule, and seed-reset for demo.
- Tests: `/ready` 200; request-id header and supplied-id echo; no query/cookie/
  authorization/body in the log line.

Remaining ops work: run the backup/restore drill on the pilot host and connect the alert
thresholds to a monitor.

### PR D — Pagination/load guard (P2)

Status: API `limit`/`offset` merged; UI load-more and the 5,000-row load test remain.

- `GET /applications` accepts `limit` (default 200, max 500) and returns a stable page.
- UI requests the default page; no infinite scroll on the critical path.
- Add a load script for 5,000 rows and document the timing.
- Rollback: ignore the query params; default remains all for small blocks.

### PR E — Pilot deployment (external)

- Host the API (Render/Railway/Fly) with `rupashree_app` + owner URLs.
- Set Vercel `NEXT_PUBLIC_API_URL` to the API HTTPS origin; enable `main`.
- Seed demo data once.
- Run the smoke journey, headers, `/ready`, and Lighthouse.
- Replace `[LIVE_URL]` and screenshots.

## Definition of 100% (code-side)

- Strict CSP enforced with no console violations on the full journey.
- Cookie session and proxy verified in Playwright.
- Login lockout verified.
- AI quota/usage/model/spans recorded; fallback still works with no key.
- `/ready`, graceful shutdown, and request logs verified.
- 102 shared + 10 web + API tests + 9 Playwright tests pass on a disposable DB.
- Vercel preview build is green.
- The only open items are the external API host, real secrets, and a backup drill on
  that host.
