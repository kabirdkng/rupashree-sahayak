---
description: Run the local verification gate and summarize failures
---

Run the repository verification gate from the project root:

1. `pnpm lint`
2. `pnpm typecheck`
3. `pnpm test`
4. If web UI, Next config, or build inputs changed, also run `pnpm build` and `pnpm test:e2e`.
5. Run `pnpm format:check` if the change touched files outside the existing formatted set.

Notes:
- `pnpm test` wipes and reseeds the database configured in `.env`. Confirm it is the local
  Docker database before running; never point it at shared data.
- If Postgres/Redis are down, run `pnpm run doctor` first, then `pnpm db:up`.

Report:
- each command and its result
- the first actionable error with file and line
- whether the change is safe to commit
- anything skipped, and why
