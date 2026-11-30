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
| [lighthouserc.example.json](lighthouserc.example.json) | You are wiring Lighthouse CI. Copy it to the repo root as `lighthouserc.json`. |
| [lighthouse-login.example.cjs](lighthouse-login.example.cjs) | You need an authenticated Lighthouse run. |
| [release-gate.sh](../../scripts/release-gate.sh) | You want the safe checks run in one command. |
| [PR template](../../.github/pull_request_template.md) | You are opening a PR and want the reviewer to see the gate up front. |

`AGENTS.md` is the short form of the non-negotiables. This pack is the long form: use it
when a decision needs evidence, not just a rule.

## Readiness snapshot

Reviewed commit: `4a851d4` (`Cap the amount and pin exceptions, and redact longer spaced numbers.`).
The working tree also contained the local-harness changes (`AGENTS.md`, `docs/LOCAL_HARNESS.md`,
`scripts/`, pnpm/Prettier updates) when this pack was written; the findings below refer to
the app code, and the commands use the new harness where it exists.

Commands run during this review:

```bash
pnpm run doctor  # pass: 13 ok, 0 warnings, 0 failures (API already running on 4000; local .env uses non-default ports)
pnpm lint        # pass
pnpm typecheck   # pass (shared + API + web)
pnpm build       # pass after clearing a stale apps/web/.next; web first-load JS 105–139 KB
pnpm --filter @rupashree/shared test            # 89 pass
pnpm --filter @rupashree/web test                # 7 pass
pnpm --filter @rupashree/api exec vitest run test/runtime-config.test.ts  # 3 pass
```

The full API workflow test (`apps/api/test/workflow.e2e.ts`) and Playwright were **not**
run here, because the API test wipes and reseeds the configured database. CI is the
authoritative place for those runs.

The local Node was `v26.3.0`; CI pins Node 22 via `.nvmrc`. Use Node 22 for a
release-candidate run even though the engine allows 20+. If `pnpm build` reports a missing
`.next/types/.../page.ts`, remove `apps/web/.next` and rebuild; the release wrapper does
this for you.

### Verdict

| Target | Verdict | Why |
|---|---|---|
| **Demo / take-home review** | **Go, with caveats** | The workflow, role separation, append-only history, Bangla copy, and model-off fallback are coherent and testable. Lint, typecheck, and the production build pass. |
| **Public pilot with fake data** | **Conditional** | Fix the P0 items in the gate, especially CSP/security headers, login rate limiting, session storage, RLS boot assertion, and a backup/monitoring story. |
| **Production with real applicant data** | **No-go** | The app is explicitly a demo. It stores only the last four account digits, but it still handles names, addresses, phone numbers, and eligibility data. It needs a DPIA, retention policy, access review, incident process, and a real hosting/backup plan before real data. |

### Top findings from the code review

These are the issues that should drive the gate. The full checklist is in
[REVIEW_AND_RELEASE_GATE.md](REVIEW_AND_RELEASE_GATE.md).

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| R-01 | **P0** | No Content-Security-Policy or baseline security headers are set by the web app. | `apps/web/next.config.ts` has no `headers()`; there is no `middleware.ts`. |
| R-02 | **P0** | The JWT is stored in `localStorage` for 12 hours. Without CSP, one XSS or malicious dependency can exfiltrate a working token. | `apps/web/src/lib/session.ts`, `apps/api/src/auth/auth.service.ts` (`expiresIn: '12h'`). |
| R-03 | **P0** | Login has no rate limit, lockout, or backoff. The seeded passwords are public in the README. | `apps/api/src/auth/auth.controller.ts`; no throttler in `app.module.ts`. |
| R-04 | **P0** | RLS can silently be off: the API falls back to `DATABASE_ADMIN_URL || DATABASE_URL`, so pointing both at the owner makes every RLS claim false without a boot failure. | `apps/api/src/db/db.service.ts:20-22`. |
| R-05 | **P1** | The 3-digit receipt serial breaks at 1,000 receipts in a financial year: text sorting puts `999/2026-27` above `1000/2026-27`, so the next insert reuses `1000` and hits the unique constraint. | `apps/api/src/applications/applications.service.ts:140-146`. |
| R-06 | **P1** | Date fields are validated by regex only, not as real calendar dates. `2026-02-31` reaches Postgres and becomes a generic 500 instead of a 400. | `apps/api/src/applications/applications.service.ts:16`; `packages/shared/src/dates.ts:12-15`. |
| R-07 | **P1** | No `Cache-Control: no-store` on personalised API responses. A shared proxy or browser cache could retain applicant data. | Controllers return plain objects; no header interceptor. |
| R-08 | **P1** | No per-user limit or budget on model calls. Any signed-in user can drive repeated `POST /suggestions` calls. | `apps/api/src/suggestions/suggestions.controller.ts`; no throttle/quota. |
| R-09 | **P1** | The README still has `[LIVE_URL]`; DEPLOY.md says to replace it. A release cannot ship with the placeholder. | `README.md:7`, `DEPLOY.md:115`. |
| R-10 | **P2** | `GET /health` is public and reveals whether AI is in model/fallback and jobs are inline/redis. Low risk, but it is unnecessary fingerprinting. | `apps/api/src/health.controller.ts`. |
| R-11 | **P2** | CORS splits `WEB_ORIGIN` on commas without trimming, so `"https://a, https://b"` breaks the second origin. | `apps/api/src/main.ts:12`. |
| R-12 | **P2** | Enquiry idempotency replay acknowledges an existing key without checking the payload or the caller's assignment. It does not leak data, but it can report success for a different body. | `apps/api/src/applications/workflow.service.ts:190-197`. |
| R-13 | **P2** | Lists, history, and metrics have no pagination. Fine for a block demo; a load test is required before calling it scalable. | `applications.service.ts`, `metrics.service.ts`. |
| R-14 | **P2** | No graceful shutdown hooks, no readiness/liveness split, no structured request logs, no alerting. | `apps/api/src/main.ts`; only `console.error` in the exception filter. |
| R-15 | **P2** | The dashboard's `role="tablist"` has buttons but no `role="tab"`/`aria-selected`; errors and loading states are not announced. | `apps/web/src/components/overview.tsx`, `gate.tsx`. |

### Fixed during this review

| ID | Severity | Was | Fix | Evidence |
|---|---|---|---|---|
| R-00 | **P0** | The production web build failed in `next/font` with three static Noto Sans Bengali weights: `TypeError: Cannot read properties of null (reading '1')` in the Google loader. | Switched to `weight: 'variable'` in `apps/web/src/app/layout.tsx`. The build now completes, and one variable Bengali file replaces three weights. `pnpm --filter @rupashree/web build` passes. |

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
