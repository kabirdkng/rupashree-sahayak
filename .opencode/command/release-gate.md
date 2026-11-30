---
description: Walk the release gate for the current change
---

Use `docs/release/REVIEW_AND_RELEASE_GATE.md` as the checklist.

1. Determine the release class: demo, pilot, or production. Do not promote a class.
2. List open P0/P1 findings that the change touches or leaves open.
3. Run the automated gate: `pnpm run doctor`, `pnpm verify`, and `pnpm build` (+ `pnpm test:e2e`
   when UI changed). Do not run `pnpm test` against a shared database.
4. Check the security/privacy rows for this change: CSP and headers, session storage, rate
   limiting, `Cache-Control: no-store`, RLS, append-only history, redaction.
5. Check accessibility and the Bangla copy on the affected screens.
6. Produce a go / conditional / no-go verdict with evidence. Any open P0 is a no-go.

Output a table: gate area, verdict, evidence (command output or file:line), owner, and the
fix required before the next class.
