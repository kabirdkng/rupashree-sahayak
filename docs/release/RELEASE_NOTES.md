# Release notes — first release to `main`

**Commit:** `main` after the pilot-readiness merges
**Date:** 2026-11-30
**Release class:** demo / pilot-with-fake-data. **Not** production with real applicant data.

## What shipped

| PR | Change | Why it matters |
|---|---|---|
| 1 | Local harness, release pack, PR template, build fix | The build is reproducible, the gate is runnable, and reviewers have one place to look. |
| 2 | Real calendar-date validation + numeric receipt serial | Invalid dates return 400; receipts no longer collide at 1,000/year. Four-digit receipt numbers also pass redaction. |
| 3 | RLS boot assertion, `no-store`, CORS trim, production health | The API refuses to start with an owner/superuser/BYPASSRLS app pool, and personalised responses are not cacheable. |
| 4 | Static security headers + report-only CSP | HSTS, nosniff, referrer, permissions, COOP/CORP, frame protection, and CSP violation reporting. |
| 5 | Expanded Playwright coverage | Return/override, block and assignment isolation, enquiry validation, and risky sanction. |
| 6 | Enforced nonce CSP + a11y | No `unsafe-inline`/`unsafe-eval`; nonce-tagged scripts; labelled filters, alerts, 48px targets. |
| 7 | HttpOnly cookie session + same-origin `/api` proxy | The browser no longer stores the JWT; cookies stay same-site and the UI calls `/api` on the web origin. |
| 8 | Login throttle/lockout | 5 failures per 15 minutes locks for 15 minutes with a Bangla 429 and `Retry-After`. |
| 9 | Ops readiness | `/ready`, graceful shutdown, request IDs, structured request logs, ops runbook. |
| 10 | AI usage/quota | Per-user daily suggestion limit; model, usage, and span timings stored. |
| 11 | Pagination guard | Optional `limit`/`offset` on the application list. |

## Verification

Run on the merged commit:

```bash
pnpm run doctor   # pass
pnpm lint         # pass
pnpm typecheck    # pass
pnpm build        # pass (clean apps/web/.next)
pnpm test         # 102 shared + 10 web + 57 API tests pass
pnpm test:e2e     # 9 Playwright tests pass
```

- Tests and E2E used the disposable `rupashree_pilot_test` database.
- Playwright ran on a production build at 390×844, Bangla locale, with `AI_ENABLED=false`.
- The `next/font` production build failure is fixed by the variable Noto Sans Bengali font.
- The web first-load JS is 105–140 KB; the Bangla variable font is ~105 KB plus Latin ranges.
- Lighthouse mobile: `/login` and authenticated `/` are **100/100/100/100**; LCP 0.8–1.0 s,
  TBT 0 ms, CLS 0–0.042. See `LIGHTHOUSE.md`.

## Known open items

These are deliberately **not** in this release:

| Item | Severity | Next step |
|---|---|---|
| `[LIVE_URL]` placeholder | P1 | Deploy, then replace in README |
| Backup drill, host alerts | P1 | Run on the pilot host; runbook is in `OPS_RUNBOOK.md` |
| No UI pagination/load test | P2 | API limit/offset is in; add load-more before scale |

## CI status

GitHub Actions was removed because every run — including a temporary one-line `echo ok`
workflow — returned `startup_failure` at 0 seconds, before a job was created. That is a
repository/account-level Actions problem, not a code failure.

CI moved to Vercel:

- Project `rupashree-sahayak`, Root Directory `apps/web`, Node 22, region `bom1`.
- `pnpm vercel-build` runs lint, typecheck, shared/web unit tests, and the production build.
- Preview deployments are the PR check; a preview build reached `Ready` with 102 shared +
  7 web tests and the Next build. The merged branch has 10 web tests.
- Vercel creates one SSO-protected initial production deployment; future `main` pushes are
  disabled until the API is hosted and `NEXT_PUBLIC_API_URL` is a real HTTPS origin.
- API tests and Playwright still run locally against a disposable database.

See `docs/release/VERCEL_CI.md`.

## Rollback

- Revert the merge commits or deploy the previous image digest.
- No database migration was added in PRs 1–8, so rollback has no schema step.
- Test DB only: drop `rupashree_pilot_test`; it is disposable.
- If the API health shape causes a probe issue, the production endpoint is now `{ ok: true }`;
  update the probe if it expected `ai`/`jobs`.

## Next release

PR 6 in `docs/release/PR_PLAN.md`: strict CSP. It is implemented on `pr/strict-csp`
(enforced nonce, inline styles removed) and needs its own review window and
rollback. Model quota, ops readiness, pagination, and live deployment follow in
`docs/release/REMAINING_PLAN.md`.
