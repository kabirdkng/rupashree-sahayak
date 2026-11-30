# Small-PR plan: release gate and end-to-end coverage

This is the execution plan for the release-readiness pack. Each PR is independently
reviewable, has a single concern, and names the test that proves it. P0/P1 labels follow
`docs/release/REVIEW_AND_RELEASE_GATE.md`.

## Why this order

1. **Baseline first.** The repo had a failing `next/font` build and no runnable release
   gate. Nothing else can be verified until the build is green and the harness exists.
2. **Correctness before hardening.** Date validation and receipt numbering are small,
   testable, and directly affect every application. They do not depend on auth changes.
3. **API privacy before UI security.** `no-store`, RLS boot assertions, and CORS trimming
   are server-side, low-risk, and provable with supertest.
4. **E2E coverage next.** The new tests lock the workflow boundaries that the unit tests
   cannot see.
5. **Headers after coverage.** Security headers are additive and can be tested with a
   single HTTP request. Strict CSP comes after the server-component migration, because a
   nonce forces dynamic rendering.

## PRs

| PR | Branch | Scope | Files | Tests | Gate | Status |
|---|---|---|---|---|---|---|
| **1** | `pr/release-baseline` | Local harness, release pack, PR template, font build fix, lint globals | `AGENTS.md`, `docs/release/**`, `docs/LOCAL_HARNESS.md`, `scripts/**`, `.githooks/**`, `.github/**`, `.opencode/**`, `package.json`, `pnpm-workspace.yaml`, `README.md`, `.env.example`, `docker-compose.yml`, `apps/web/src/app/layout.tsx`, `eslint.config.js` | `pnpm run doctor`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, shared/web/runtime unit tests | Demo | Merged |
| **2** | `pr/date-serial` | Real calendar-date validation; numeric receipt serial past 999 | `packages/shared/src/dates.ts`, `applications.service.ts`, tests | Date boundaries, leap day, invalid day, 999→1000 helper + API create | Demo/pilot | Merged |
| **3** | `pr/api-hardening` | RLS boot assertion; `no-store` on API responses; CORS origin trim; minimal production health | `db.service.ts`, `runtime-config.ts`, `main.ts`, `http/no-store.interceptor.ts`, `app.module.ts`, `health.controller.ts`, tests | Unit for role boundary/origin parse; supertest for headers and health | Pilot | Merged |
| **4** | `pr/e2e-coverage` | Playwright coverage for return/override, isolation, enquiry validation, risky sanction | `apps/web/e2e/**` | E2E on mobile Bangla journey | Pilot | Merged |
| **5** | `pr/security-headers` | Static security headers + report-only CSP; header E2E | `apps/web/next.config.ts`, `apps/web/src/app/csp-report/route.ts`, `apps/web/e2e/headers.spec.ts`, docs | Header smoke + Playwright request | Pilot | Merged |
| **6** | `pr/strict-csp` | Nonce middleware, inline-style removal, enforced CSP, a11y | `apps/web/src/middleware.ts`, `apps/web/src/app/layout.tsx`, components, `globals.css`, `apps/web/next.config.ts`, `apps/web/e2e/headers.spec.ts`, docs | Header smoke, nonce-on-inline-scripts browser test, full Playwright journey | Pilot/100 | Merged |
| **7** | `pr/cookie-session` | `HttpOnly` session cookie, CSRF/origin check, same-origin `/api` proxy | API auth, web session/middleware, tests | Login/logout/expiry/CSRF/cookie proxy | Pilot | Merged |
| **8** | `pr/login-throttle` | Login rate limit and lockout (in-memory) | `apps/api/src/auth/login-throttle.service.ts`, `auth.controller.ts`, `main.ts`, `app.module.ts`, `http-exception.filter.ts`, tests | 5 bad logins → 429; success resets; separate keys | Pilot | Merged |
| **9** | `pr/ops-readiness` | `/ready`, graceful shutdown, request IDs/logs, ops runbook | `apps/api/src/health.controller.ts`, `main.ts`, `app.module.ts`, `http/request-log.middleware.ts`, `apps/api/test/ops.e2e.ts`, `docs/release/OPS_RUNBOOK.md`, release docs | `/ready` 200, request-id header/echo, no query or PII in log line | Pilot | Merged |
| **10** | `pr/ai-usage-quota` | Per-user daily suggestion quota; store usage, model, timings, requester | `apps/api/src/sql/003_ai_usage.sql`, `apps/api/src/suggestions/{llm,quota,suggestions.service}.ts`, `apps/api/src/http.ts`, `apps/api/test/{ai-quota.e2e,quota.test}.ts`, docs | Quota boundary and 429 Bangla; different user unaffected; model/usage/timings on the row; fallback still ready | Pilot | Merged |
| **11** | `pr/pagination` | Optional `limit`/`offset` on the list API | `apps/api/src/applications/{applications.controller,applications.service}.ts` | Clamp/validation; existing array shape unchanged | Pilot | Merged |

PR 6 (strict CSP) is merged with the rest of the pilot work. It changes the rendering
model, so it keeps its own commit and rollback note.

`docs/release/REMAINING_PLAN.md` numbers the login-throttle work as PR 6; in this table it
is PR 8 because CSP and the cookie session take the earlier slots.

## Verification of the first release (commit `b499b64`)

| Check | Result |
|---|---|
| `pnpm lint` | pass |
| `pnpm typecheck` | pass |
| `pnpm build` | pass after clearing `apps/web/.next`; web first-load JS 105–140 KB |
| Shared tests | 102 passed |
| Web unit tests | 10 passed |
| API tests | 57 passed, including cookie/logout/throttle, AI quota/usage, `/ready`, request IDs, date validation, serial, RLS, `no-store`, headers on 401 |
| Playwright | 9 passed on a production build through the `/api` proxy with enforced CSP, mobile 390×844 |
| Database | `rupashree_test`, disposable; migrations and seed run |
| Security headers | six static headers present; nonce CSP enforced; no `unsafe-inline`/`unsafe-eval` |
| RLS boot | app pool is `rupashree_app`, admin pool is the owner, assertion passes |
| Known open | live URL/host, backup restoration drill, field RUM, AI eval set |
| CI | GitHub Actions removed; Vercel preview build runs lint, typecheck, shared/web unit tests, and Next build |
| Production | Vercel initial production deployment is SSO-protected; future `main` pushes disabled until the API is hosted and `NEXT_PUBLIC_API_URL` is real |

Playwright ran on ports 3300/4300 because 3000/4000 were occupied by another app. The
committed `apps/web/playwright.config.ts` still targets 3000/4000 for CI. The temporary
config was deleted and is not committed.

## PR 6 — strict CSP (in review on `pr/strict-csp`)

CSP is **enforced**, not report-only:

- `apps/web/src/middleware.ts` generates a per-request nonce
  (`btoa(crypto.randomUUID())`) and sets the same `Content-Security-Policy` on the
  request and the response. Next reads the request header and tags its inline bootstrap
  and flight scripts with the nonce.
- Policy: `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'`;
  `style-src 'self'`; same-origin `connect-src`; no `object`/`frame`/`media`;
  `report-uri /csp-report`; `upgrade-insecure-requests` only in production. Production
  contains no `unsafe-inline` or `unsafe-eval`.
- `next.config.ts` sends only the static security headers, so there is one CSP header.
- Every inline `style={{ ... }}` was replaced with a class in `globals.css`.
- The root layout exports `dynamic = 'force-dynamic'`. Without it, a prerendered page is
  cached once and its inline scripts have no nonce, which the enforcing policy blocks.
- A11y: the overview filters are a labelled `role="group"` with `aria-pressed`; error
  banners are `role="alert"`; topbar controls are at least 48px.

Rollback: send the same policy as `Content-Security-Policy-Report-Only` and stop setting
the enforcing header in `middleware.ts`. The page then reports violations instead of
blocking inline scripts; no other code change is needed.

## Merge rule

For each PR:

1. Branch from the current `main`.
2. Keep the diff to the listed files; no drive-by formatting.
3. Run the listed tests plus `pnpm lint` and `pnpm typecheck`.
4. For UI/build changes, run `pnpm build` and the relevant Playwright spec.
5. Update the PR template evidence section with the commands and results.
6. Squash-merge into `main` with a factual message.
7. Delete the branch.

If a PR cannot pass its own test, it does not merge. Do not merge a red gate.

## First release contents

The first release to `main` is PRs 1–9. It is a **demo/pilot-with-fake-data** release:
strict CSP, model quota, and live deployment remain open and are listed in the release
gate. The release note must say that plainly.
