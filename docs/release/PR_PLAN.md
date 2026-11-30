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
| **1** | `pr/release-baseline` | Local harness, release pack, PR template, font build fix, lint globals | `AGENTS.md`, `docs/release/**`, `docs/LOCAL_HARNESS.md`, `scripts/**`, `.githooks/**`, `.github/**`, `.opencode/**`, `package.json`, `pnpm-workspace.yaml`, `README.md`, `.env.example`, `docker-compose.yml`, `apps/web/src/app/layout.tsx`, `eslint.config.js` | `pnpm run doctor`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, shared/web/runtime unit tests | Demo | In review |
| **2** | `pr/date-serial` | Real calendar-date validation; numeric receipt serial past 999 | `packages/shared/src/dates.ts`, `applications.service.ts`, tests | Date boundaries, leap day, invalid day, 999→1000 helper + API create | Demo/pilot | In review |
| **3** | `pr/api-hardening` | RLS boot assertion; `no-store` on API responses; CORS origin trim; minimal production health | `db.service.ts`, `runtime-config.ts`, `main.ts`, `http/no-store.interceptor.ts`, `app.module.ts`, `health.controller.ts`, tests | Unit for role boundary/origin parse; supertest for headers and health | Pilot | In review |
| **4** | `pr/e2e-coverage` | Playwright coverage for return/override, isolation, enquiry validation, risky sanction | `apps/web/e2e/**` | E2E on mobile Bangla journey | Pilot | In review |
| **5** | `pr/security-headers` | Static security headers + report-only CSP; header E2E | `apps/web/next.config.ts`, `apps/web/src/app/csp-report/route.ts`, `apps/web/e2e/headers.spec.ts`, docs | Header smoke + Playwright request | Pilot | In review |
| **6** | `pr/csp-strict` | Nonce middleware, inline-style removal, enforced CSP | `apps/web/src/middleware.ts`, components, `globals.css`, tests | CSP report-only → enforce; Lighthouse | Pilot/100 | Deferred |
| **7** | `pr/cookie-session` | `HttpOnly` session cookie, CSRF/origin check, server-side auth | API auth, web session/middleware, tests | Login/logout/expiry/CSRF | Pilot | Deferred |
| **8** | `pr/login-throttle` | Login rate limit/lockout and model-call quota | `auth.controller.ts`, guard, tests | 20 bad logins → 429; suggestion quota | Pilot | Deferred |

PRs 6–8 are deliberately not in the first release. They change the auth/rendering model
and need their own review window. Shipping them together with the baseline would make the
rollback ambiguous.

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

The first release to `main` is PRs 1–5. It is a **demo/pilot-with-fake-data** release:
P0s around cookie session, login throttling, and strict CSP remain open and are listed in
the release gate. The release note must say that plainly.
