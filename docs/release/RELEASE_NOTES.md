# Release notes — first release to `main`

**Commit:** `68184ec` (merge of the baseline plus PRs 2–5)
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

## Verification

Run on the merged commit:

```bash
pnpm run doctor   # pass
pnpm lint         # pass
pnpm typecheck    # pass
pnpm build        # pass (clean apps/web/.next)
pnpm test         # 102 shared + 7 web + 24 API tests pass
pnpm test:e2e     # 8 Playwright tests pass
```

- Tests and E2E used the disposable `rupashree_test` database.
- Playwright ran on a production build at 390×844, Bangla locale, with `AI_ENABLED=false`.
- The `next/font` production build failure is fixed by the variable Noto Sans Bengali font.
- The web first-load JS is 105–140 KB; the Bangla variable font is ~105 KB plus Latin ranges.

## Known open items

These are deliberately **not** in this release:

| Item | Severity | Next step |
|---|---|---|
| JWT in `localStorage` | P0 for pilot | HttpOnly cookie + CSRF/origin check |
| No login throttling/lockout | P0 for pilot | Rate limit, backoff, rotate demo passwords |
| CSP is report-only | P0 for pilot | Nonce middleware, remove inline styles, enforce |
| No model-call quota | P1 | Per-user/block budget |
| `[LIVE_URL]` placeholder | P1 | Deploy, then replace in README |
| No backup/restore drill, logs, alerts | P1 | Ops runbook and monitoring |
| No pagination | P2 | Cursor pagination before scale |

## CI status

GitHub Actions was removed because every run — including a temporary one-line `echo ok`
workflow — returned `startup_failure` at 0 seconds, before a job was created. That is a
repository/account-level Actions problem, not a code failure.

CI moved to Vercel:

- Project `rupashree-sahayak`, Root Directory `apps/web`, Node 22, region `bom1`.
- `pnpm vercel-build` runs lint, typecheck, shared/web unit tests, and the production build.
- Preview deployments are the PR check; a preview build reached `Ready` with 102 shared +
  7 web tests and the Next build.
- Vercel creates one SSO-protected initial production deployment; future `main` pushes are
  disabled until the API is hosted and `NEXT_PUBLIC_API_URL` is a real HTTPS origin.
- API tests and Playwright still run locally against a disposable database.

See `docs/release/VERCEL_CI.md`.

## Rollback

- Revert the merge commits or deploy the previous image digest.
- No database migration was added in PRs 1–5, so rollback has no schema step.
- Test DB only: drop `rupashree_test`; it is disposable.
- If the API health shape causes a probe issue, the production endpoint is now `{ ok: true }`;
  update the probe if it expected `ai`/`jobs`.

## Next release

PRs 6–8 in `docs/release/PR_PLAN.md`: strict CSP, cookie session, login/model throttling.
Each needs its own review window and rollback.
