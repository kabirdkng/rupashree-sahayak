# Remaining release plan

The first release is on `main` at `d7616f9`. It is demo-ready and pilot-safe only for fake
data. This plan closes the remaining P0/P1 items in small PRs.

## Order and rationale

1. **Login throttle + model quota** — smallest P0/P1 pair, API-only, directly reduces abuse.
2. **Cookie session** — removes the token from JavaScript; touches API auth + web session.
3. **Strict CSP** — implemented on `pr/strict-csp` (nonce middleware, inline-style
   removal); it waits for its own review and rollback window.
4. **Ops readiness** — readiness endpoint, graceful shutdown, structured logs, backup
   runbook.
5. **Pagination + load test** — only if the pilot block exceeds the current list size.
6. **Live deployment** — host API, set Vercel production env, replace `[LIVE_URL]`.

Do not combine 1–3. Each changes a different trust boundary and needs its own rollback.

## PR 6 — Login throttle and model quota (done)

**Priority:** P0 for login, P1 for model. **Status:** login throttle merged; per-user model
quota implemented on `pr/ai-usage-quota` (`apps/api/src/suggestions/quota.ts` and
`SuggestionsService.enqueue`).

**Scope**

- `apps/api/src/auth/login-throttle.service.ts`: in-memory fixed-window or token bucket
  keyed by IP + username. Defaults: 5 failures / 15 minutes, 15-minute lockout.
- `apps/api/src/auth/auth.controller.ts`: check before bcrypt; record failure/success.
- `apps/api/src/suggestions/quota.ts`: per-user daily count, default 50, counted over the
  Asia/Kolkata day. Reject with 429 and Bangla copy before inserting a new row.
- `apps/api/src/main.ts`: set `trust proxy` correctly for the host.
- Env: `LOGIN_MAX_ATTEMPTS`, `LOGIN_WINDOW_MINUTES`, `LOGIN_LOCK_MINUTES`,
  `SUGGESTION_DAILY_LIMIT`.
- Tests: 5 wrong passwords → 429/lock; a success clears the counter; window expiry;
  quota boundary; 429 does not create a suggestion.

**Caveat:** in-memory limits are per instance. For multi-instance, move the counters to
Redis/Postgres. Document this in the PR.

**Rollback:** unset the env limits (defaults still apply) or revert the guard.

## PR 7 — Cookie session (done)

**Priority:** P0. **Status:** merged, including the same-origin `/api` proxy.

**Scope**

- API login sets `rupashree_session` as `HttpOnly; Secure; SameSite=Lax; Path=/`.
- `AuthGuard` reads the cookie first, then the existing bearer token for CLI/tests.
- Add `POST /auth/logout` that clears the cookie.
- Web `api()` uses `credentials: 'include'` and stops sending `Authorization` for browser
  requests. Keep bearer support for tests.
- Remove the token from `localStorage`; store only the display user, or fetch `/auth/me`.
- CORS: exact origin + `credentials: true`.
- Add an `Origin` check for state-changing requests when auth came from a cookie.
- Tests: login/logout, expired cookie, tampered cookie, CSRF origin rejection, old bearer
  path still works, Playwright journey/outbox.

**Rollback:** keep the bearer path; revert the web client first, then the API.

## PR 8 — Strict CSP (done)

**Priority:** P0. **Status:** enforced with a per-request nonce on `pr/strict-csp`. The
released demo on `main` keeps the report-only header until this merges.

**Scope (implemented)**

- `apps/web/src/middleware.ts`: per-request nonce, enforcing `Content-Security-Policy` on
  the request and response; `report-uri /csp-report`.
- `next.config.ts` keeps only the static security headers, so there is one CSP header.
- Every `style={{ ... }}` in `apps/web/src` moved to a class in `globals.css`.
- The root layout is `force-dynamic` so a cached prerender cannot serve nonce-less scripts.
- Tests: headers spec expects enforcing CSP; no `unsafe-inline`/`unsafe-eval` in
  production; every inline script on `/login` has a nonce; full Playwright journey with no
  CSP console errors.
- Lighthouse: rerun after merge; LCP/TBT may move because pages are now dynamic.

**Rollback:** send the same policy as `Content-Security-Policy-Report-Only` and drop the
enforcing header from `middleware.ts`.

## PR 9 — Ops readiness (done)

**Priority:** P1. **Status:** merged; host-side backup drill and alerts remain.

**Scope**

- `GET /health` stays liveness only. Add `GET /ready` that checks the app DB and returns
  503 if it cannot query.
- `app.enableShutdownHooks()` and close pools/queues.
- Structured JSON request logs with request id, route, status, duration; no PII.
- Add a backup/restore runbook and a scheduled snapshot in the host.
- Alert on 5xx rate, login failures, DB pool saturation, stuck `PENDING` suggestions.

**Rollback:** health/readiness probes are additive.

## PR 10 — Pagination and load test (API done)

**Priority:** P2. **Status:** `limit`/`offset` merged; UI load-more and the 5,000-row load test remain.

**Scope**

- Cursor pagination for `GET /applications`, history, and metrics.
- Index review for block/state/date queries.
- Load test with 5,000 applications in one block.
- UI "load more" or page links; no infinite scroll on the critical path.

## PR 11 — Live deployment (external)

**Priority:** P1. **Status:** open; see `PILOT_DEPLOY.md`.

**Scope**

- Host API (Render/Railway/Fly) with `rupashree_app` + owner URLs, `JWT_SECRET`,
  `APP_DB_PASSWORD`, `WEB_ORIGIN`.
- Deploy web on Vercel with the real `NEXT_PUBLIC_API_URL`.
- Enable production `main` deployments in `apps/web/vercel.json`.
- Run smoke: login, one full journey, isolation, headers, `/health`.
- Replace `[LIVE_URL]` and regenerate screenshots.
- Attach Lighthouse evidence.

## Gate for each PR

```bash
pnpm run doctor
pnpm lint
pnpm typecheck
pnpm build
pnpm test            # disposable DB
pnpm test:e2e        # production build + disposable DB
```

Plus the Vercel preview build for the PR. A red Vercel build or a red local gate blocks
merge. Update `docs/release/PR_PLAN.md` and the PR template with evidence.
