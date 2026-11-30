# Local harness

One place for the local engineering loop: environment checks, a dev runner, git hooks,
formatting, and the same commands CI runs. The product and domain rules live in
[`AGENTS.md`](../AGENTS.md); the release gate lives in
[`docs/release/REVIEW_AND_RELEASE_GATE.md`](release/REVIEW_AND_RELEASE_GATE.md).

## First run

```bash
pnpm install
cp .env.example .env        # fill in POSTGRES_PASSWORD, APP_DB_PASSWORD, JWT_SECRET
pnpm run doctor                 # read-only: env, ports, DB, Redis, migrations, RLS
pnpm db:up
pnpm db:migrate
pnpm db:seed                # demo data only; wipes the configured database
pnpm dev
```

`pnpm dev` starts Postgres and Redis through Docker if they are not already reachable,
builds `@rupashree/shared` once, then runs the shared watcher, the API, and the web app.
It never migrates or seeds on its own. If Postgres still refuses, it stops with the URL
it tried and the fix.

Open:

- web: `http://localhost:${WEB_PORT}` (default 3000)
- api: `http://localhost:${API_PORT}/health` (default 4000)

## Daily loop

```bash
pnpm run doctor          # when something is off
pnpm dev             # the stack
pnpm verify          # lint + typecheck + tests
pnpm verify:full     # verify + build + Playwright (UI changes)
```

Useful flags: `pnpm dev -- --migrate` applies pending migrations, `--no-docker` refuses to
start containers, `--no-web` / `--no-api` run one side only.

## Commands

| Command | What it does |
|---|---|
| `pnpm run doctor` | Read-only environment report. Exit 1 on a failure. |
| `pnpm dev` | Dev runner with port handling and graceful shutdown. |
| `pnpm dev:raw` | The old parallel command, no checks. |
| `pnpm verify` | Lint, typecheck, tests. The pre-merge gate. |
| `pnpm verify:full` | Adds production build and E2E. |
| `pnpm format` | Prettier over code and config. |
| `pnpm format:check` | Check only; not yet enforced in CI. |
| `pnpm db:up` / `pnpm db:down` | Start/stop Postgres and Redis. |
| `pnpm db:reset` | **Destructive.** Drop volume, migrate, seed. |
| `pnpm test` / `pnpm test:e2e` | See the warnings below. |
| `pnpm hooks:install` | Point git at `.githooks`. Also runs on `pnpm install`. |

## Ports

Ports come from `.env`:

- `WEB_PORT` (falls back to the port in `WEB_ORIGIN`, then 3000)
- `API_PORT` (falls back to `PORT`, then 4000)
- `POSTGRES_PORT`, `REDIS_PORT` for Docker Compose

If a default port is taken, set the variable and update the matching URLs
(`WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`, `DATABASE_*`, `REDIS_URL`). `pnpm run doctor` reports
mismatches. `docker-compose.override.yml` in this checkout is a local-only workaround and
is not tracked; the base compose file reads the same port variables.

## Git hooks

`pnpm install` sets `core.hooksPath=.githooks`.

- **pre-commit** formats staged files with Prettier, then runs ESLint `--fix` on staged
  JS/TS, and re-stages them.
- **pre-push** runs `pnpm typecheck` across the workspace.

Hooks are a convenience, not the gate. CI still runs the full suite. Bypass once with
`git commit --no-verify` / `git push --no-verify`, then run `pnpm verify` yourself.

## CI parity

`.github/workflows/ci.yml` uses Node from `.nvmrc` (22), pnpm 10.33.4, a Postgres 16 and
Redis 7 service, and runs: install, shared build, migrate, seed, lint, typecheck, test,
build, Playwright install, E2E.

## Warnings

- `pnpm test` and `pnpm db:seed` **wipe** the database in `.env`. Only run them against
  the local Docker database.
- Redis is optional. Without it, AI jobs run inline in the API process.
- Without `LLM_API_KEY`, every screen still works on authored Bangla copy.
- The tree predates Prettier. `pnpm format:check` currently reports legacy files, so it is
  not enforced in CI yet. New and staged files are formatted by the hook. Run `pnpm format`
  once as a dedicated, reviewable commit if the team wants a clean baseline.

## Troubleshooting

| Symptom | Check |
|---|---|
| `ECONNREFUSED` on the DB | `pnpm run doctor`, then `pnpm db:up`; confirm `POSTGRES_PORT` matches `DATABASE_URL`. |
| `EADDRINUSE` | Change `WEB_PORT`/`API_PORT`, or stop the other process. |
| RLS appears to do nothing | `pnpm run doctor` fails when app and admin URLs share a user. |
| `pnpm test` destroyed local work | It reseeds by design. Use a separate local database for experiments. |
| Hooks not running | `pnpm hooks:install`; confirm `git config core.hooksPath`. |
| Web shows the API at the wrong URL | `NEXT_PUBLIC_API_URL` is baked at build time for production; restart `pnpm dev` locally. |
