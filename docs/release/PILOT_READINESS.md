# Pilot readiness — demo data

**Goal:** a private pilot with fictional/demo data, one block, named staff. Not production
with real applicant data. "100%" here means every code-side P0/P1 is closed and the only
remaining blockers are external hosting/secrets.

## Current state after PR A (`pr/strict-csp`)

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
| Model quota, usage, model identity, spans | **Open (P1)** |
| Readiness endpoint, graceful shutdown, request logs | **Open (P1)** |
| Backup/restore drill, alert route | **Open (P1, ops)** |
| Pagination / load test | **Open (P2)** |
| A11y: filter group semantics, announced errors, 48px topbar | Ready |
| Live API host + Vercel production + `[LIVE_URL]` | **External blocker** |

## Pilot gate

A pilot is go when:

- [ ] No P0 open.
- [ ] Every P1 has a dated mitigation or is closed.
- [x] Strict CSP is enforced, not report-only.
- [ ] The cookie session works through the same-origin proxy.
- [ ] Login lockout works; demo passwords are rotated for the pilot.
- [ ] Model quota and usage are recorded; fallback rate is visible.
- [ ] `/ready` checks the database; shutdown is graceful; request logs have no PII.
- [ ] Backup and restore have been performed once.
- [ ] Lighthouse mobile is measured on `/login` and `/`; target 100/100/100/100.
- [ ] A smoke run passes on the pilot URL: login, scrutiny, enquiry, sanction, history.
- [ ] Data is demo only; no real Aadhaar/EPIC/account/phone.

## Implementation PRs

### PR A — Strict CSP and a11y (P0/P2)

Status: implemented on `pr/strict-csp`.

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

- Migration: `ai_suggestions` gets `requested_by`, `model`, `usage`, `timings`
  (`facts_ms`, `model_ms`, `guard_ms`).
- `llm.ts` returns `{ value, model, usage, mode, durationMs }`.
- `SuggestionsService` records model/usage/timings; stores `requested_by`.
- Daily quota per user, `SUGGESTION_DAILY_LIMIT=50`; 429 with Bangla copy.
- Metrics: fallback/guard counts already exist; add usage/model to the suggestion row.
- Tests: quota boundary, model/usage stored, no PII, fallback still works.
- Rollback: stop writing new columns; nullable.

### PR C — Ops readiness (P1)

- `GET /ready`: `SELECT 1` on the app pool; 200/503. `/health` stays liveness.
- `app.enableShutdownHooks()`; pools/queues close.
- Request-id middleware and one structured JSON log line per request (no query/PII).
- `docs/release/OPS_RUNBOOK.md`: backup, restore, rotate secrets, alert thresholds,
  seed-reset for demo.
- Tests: `/ready` 200; request-id header; no PII in the log line.

### PR D — Pagination/load guard (P2)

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
