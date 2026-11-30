# Summary

<!-- What changed, and why. Link the issue or the user problem. -->

## Release class

- [ ] Demo
- [ ] Pilot
- [ ] Production (requires the full production gate; real data is a stop-and-review item)

## Review focus

<!-- What should the reviewer look at first? Name the files and the risk. -->

- Domain / eligibility:
- Workflow / state machine:
- Auth / RLS / privacy:
- UI / Bangla / accessibility:
- Performance / CSP:
- Ops / migrations:

## Non-negotiables

- [ ] Demo data only; no real applicant identifiers.
- [ ] No model output changes a file state.
- [ ] Bangla-first copy; identifiers stay Latin.
- [ ] Append-only history is preserved.
- [ ] `DATABASE_URL` is the restricted role, not the owner.
- [ ] No full identifiers leave the process; redaction tests unchanged or stronger.
- [ ] No secrets in source, logs, fixtures, or `NEXT_PUBLIC_*`.

## Verification

- [ ] `pnpm run doctor`
- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test` (disposable DB only)
- [ ] `pnpm build`
- [ ] `pnpm test:e2e` (needs a build)
- [ ] `pnpm verify` / `pnpm verify:full` if applicable
- [ ] Edge cases added for the new boundary
- [ ] Screenshots regenerated if visible copy/layout changed

## Release gate

- [ ] Reviewed against `docs/release/REVIEW_AND_RELEASE_GATE.md`
- [ ] No open P0
- [ ] P1 items have an owner and a date
- [ ] Lighthouse/CSP evidence attached for UI changes
- [ ] Rollback path is known

## Evidence

<!-- CI run, test output, curl headers, Lighthouse report, screenshots. Do not paste secrets. -->

## Reviewer findings

### Blocking

<!-- file:line, required fix -->

### Advisory

<!-- file:line, suggested fix -->

### Nitpick

<!-- optional -->
