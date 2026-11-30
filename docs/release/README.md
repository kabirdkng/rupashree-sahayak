# Release readiness pack — রূপশ্রী সহায়ক

This folder turns the README into a reviewable release decision. It is written for the
whole team: the domain reviewer, the code reviewer, QA, the person on deploy, and the
person who has to explain a "go" or "no-go" afterwards.

| Document | Use it when |
|---|---|
| [REVIEW_AND_RELEASE_GATE.md](REVIEW_AND_RELEASE_GATE.md) | You are reviewing a PR, cutting a release, or signing off go/no-go. |
| [EDGE_CASE_TEST_CHECKLIST.md](EDGE_CASE_TEST_CHECKLIST.md) | You are writing or executing the test plan, including the ugly cases. |
| [LCP_CSP_100_LIGHTHOUSE.md](LCP_CSP_100_LIGHTHOUSE.md) | You own frontend performance, security headers, or the Lighthouse 100 target. |
| [TEAM_HANDOFF.md](TEAM_HANDOFF.md) | You are joining the project, taking over a role, or running the demo. |
| [RELEASE_NOTES.md](RELEASE_NOTES.md) | You need the shipped scope, evidence, open items, and rollback for this release. |
| [VERCEL_CI.md](VERCEL_CI.md) | You need the Vercel build gate, project settings, or preview/production policy. |
| [REMAINING_PLAN.md](REMAINING_PLAN.md) | You are picking up the remaining P0/P1 work. |
| [PILOT_READINESS.md](PILOT_READINESS.md) | You are deciding whether the demo-data pilot can start. |
| [PILOT_DEPLOY.md](PILOT_DEPLOY.md) | You are deploying the API/web/DB for the pilot. |
| [LIGHTHOUSE.md](LIGHTHOUSE.md) | You need the measured Lighthouse evidence and reproduction steps. |
| [lighthouserc.example.json](lighthouserc.example.json) | You are wiring Lighthouse CI. Copy it to the repo root as `lighthouserc.json`. |
| [lighthouse-login.example.cjs](lighthouse-login.example.cjs) | You need an authenticated Lighthouse run. |
| [release-gate.sh](../../scripts/release-gate.sh) | You want the safe checks run in one command. |
| [PR template](../../.github/pull_request_template.md) | You are opening a PR and want the reviewer to see the gate up front. |

`AGENTS.md` is the short form of the non-negotiables. This pack is the long form: use it
when a decision needs evidence, not just a rule.

## Readiness snapshot

First release merged to `main`: `b499b64` (2026-11-30). The merged release contains the
local harness, release pack, build fix, date/receipt correctness, API hardening, security
headers, and expanded Playwright coverage.

Verification on the merged commit:

```bash
pnpm run doctor                 # pass (local ports; API already running)
pnpm lint                       # pass
pnpm typecheck                  # pass (shared + API + web)
pnpm build                      # pass; web first-load JS 105–140 KB
pnpm test                       # 102 shared + 7 web + 24 API tests pass on rupashree_test
pnpm test:e2e                   # 8 Playwright tests pass on a production build (ports 3300/4300)
```

The full tests and Playwright ran on the disposable `rupashree_test` database, not the
demo database. Playwright used a temporary config because ports 3000/4000 were occupied;
the committed config still targets 3000/4000 for CI. The temporary config was deleted.

The local Node was `v26.3.0`; CI pins Node 22 via `.nvmrc`. Use Node 22 for a
release-candidate run. If `pnpm build` reports a missing `.next/types/.../page.ts` or a
`/_not-found` invariant, remove `apps/web/.next` and rebuild; the release wrapper does this.

### Verdict

| Target | Verdict | Why |
|---|---|---|
| **Demo / take-home review** | **Go** | Workflow, role separation, append-only history, Bangla copy, and model-off fallback are coherent. Lint, typecheck, build, 169 unit/integration tests, and 9 Playwright tests pass. |
| **Public pilot with fake data** | **Code-ready; conditional on hosting** | Cookie session, login lockout, enforced CSP, AI quota/usage, readiness/logs, RLS, and Lighthouse 100 across the measured pages are done. The remaining blockers are the pilot host, secret rotation, backup drill, and field RUM. |
| **Production with real applicant data** | **No-go** | The app is a demo. It needs a DPIA, retention policy, access review, incident process, backup/restore drill, and the remaining P0s before real data. |

### First release changes

| ID | Severity | Change | Evidence |
|---|---|---|---|
| R-00 | **P0** | Variable Noto Sans Bengali fixes the `next/font` production build failure. | `apps/web/src/app/layout.tsx`; build passes. |
| R-04 | **P0** | API refuses to boot when the app pool is the owner, superuser, or `BYPASSRLS`. | `DbService.assertRlsBoundary`, `runtime-config.ts`; API test. |
| R-05 | **P1** | Receipt serial is numeric and grows past 999 without colliding. | Numeric `MAX(substring(...))`, shared receipt helpers; tests. |
| R-06 | **P1** | Real calendar-date validation; invalid dates return 400, not a Postgres 500. | `isRealISODate`, zod refinement, `validation.e2e.ts`. |
| R-07 | **P1** | API responses set `Cache-Control: no-store`, `Pragma`, and `Vary`. | `no-store.interceptor.ts`; hardening test covers 401 too. |
| R-02 | **P0** | Browser session moved to an `HttpOnly` cookie; localStorage keeps only the display user. | `session-cookie.ts`, `session.ts`, cookie E2E. |
| R-03 | **P0** | Login lockout added: 5 failures / 15 minutes, Bangla 429 with `Retry-After`. | `login-throttle.service.ts`; API test. |
| Proxy | **P1** | Browser calls `/api` on the web origin; Next proxies to the API so cookies are same-site. | `next.config.ts`, `api.ts`; Playwright journey. |
| R-10 | **P2** | Production `/health` returns only `{ ok: true }`; local keeps diagnostics. | `health.controller.ts`. |
| R-11 | **P2** | CORS origins are trimmed, deduped, and empty entries dropped. | `parseOrigins`, unit tests. |
| R-01 | **P0** | Static security headers + enforced, nonce-based CSP; inline styles moved to `globals.css`. | `middleware.ts`, `next.config.ts`, `globals.css`, `headers.spec.ts`. |
| AI | **P1** | Per-user daily suggestion quota; `model`, `usage`, and `timings` stored. | `003_ai_usage.sql`, `suggestions.service.ts`, quota tests. |
| Ops | **P1** | `/ready`, graceful shutdown, request IDs/structured logs, ops runbook. | `health.controller.ts`, `request-log.middleware.ts`, `OPS_RUNBOOK.md`. |
| Perf | **P1** | Lighthouse mobile 100/100/100/100 on `/login` and authenticated `/`; LCP 0.8–1.0 s. | `LIGHTHOUSE.md`. |

### Open findings

| ID | Severity | Finding |
|---|---|---|
| R-09 | **P1** | README still has `[LIVE_URL]`; no live deployment address. |
| R-12 | **P2** | Enquiry idempotency replay does not compare the payload. |
| R-13 | **P2** | List API accepts `limit`/`offset`; no UI load-more and no load test yet. |
| R-14 | **P2** | Readiness, graceful shutdown, and request logs are in; host-side alert wiring remains. |
| R-15 | **P2 partial** | Main screens use a labelled filter group, `role="alert"` error banners, and 48px topbar targets; a full a11y audit is still open. |

### What is genuinely strong

- **The state machine is small and tested.** Every allowed and forbidden transition is
  enumerated in `packages/shared/src/states.test.ts`.
- **History is append-only in depth.** The app role has `SELECT, INSERT` only on
  `application_events`; a trigger rejects `UPDATE`/`DELETE` even for the owner.
- **The model cannot move a file.** Suggestions are stored in `ai_suggestions`; the
  decision endpoints are the only path to a state change.
- **Redaction is unusually thorough.** `guards.test.ts` covers Bangla, Devanagari,
  full-width, Arabic-Indic, zero-width, spaced, dashed, and EPIC forms.
- **The model-off path is first-class.** With no key, every screen still works on
  authored Bangla copy.
- **RLS is real when the URLs are correct.** The API sets `app.user_id`, `app.block_id`,
  and `app.role` per transaction; enquiry officers only see assigned files.

### How to use this pack in a release

1. Read [REVIEW_AND_RELEASE_GATE.md](REVIEW_AND_RELEASE_GATE.md). Decide which gate
   applies: demo, pilot, or production.
2. Run the safe checks: `./scripts/release-gate.sh safe`.
3. On a disposable database only, run the full gate:
   `ALLOW_DESTRUCTIVE_DB=1 ./scripts/release-gate.sh full`.
4. Execute the relevant rows in
   [EDGE_CASE_TEST_CHECKLIST.md](EDGE_CASE_TEST_CHECKLIST.md). Record results in the
   release ticket.
5. Attach Lighthouse evidence from
   [LCP_CSP_100_LIGHTHOUSE.md](LCP_CSP_100_LIGHTHOUSE.md).
6. Use [TEAM_HANDOFF.md](TEAM_HANDOFF.md) for the demo and for onboarding.
7. Sign the go/no-go table. No verbal approvals.
