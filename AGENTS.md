# AGENTS.md — রূপশ্রী সহায়ক

A Bangla-first workflow tool for the block-level staff who process **Rupashree Prakalpa**
applications in rural West Bengal: receiving clerk, Extension Officer (field enquiry), and
BDO (sanction). The repo is a take-home demo; the README is the product source of truth.

## Non-negotiables

1. **Demo data only.** Seed rows are fictional. Do not add real applicant names, phone
   numbers, account numbers, Aadhaar, EPIC, or addresses. If real data is ever proposed,
   stop and route it through `docs/release/REVIEW_AND_RELEASE_GATE.md` (production class).
2. **The model suggests; the worker decides.** No model output may change a file state.
   State changes go through the decision endpoints and require a signed-in person with the
   right role.
3. **Bangla first.** Worker-facing copy is Bengali (U+0980–U+09FF). Dates, day counts, and
   rupee amounts use Bangla numerals. The application number stays in Latin digits.
   Hand-written Bangla is the fallback for every model call.
4. **History is append-only.** `application_events`, `enquiry_reports`, and `decisions`
   are insert-only. Never add UPDATE/DELETE paths for them.
5. **RLS is not optional.** The API connects as `rupashree_app`; migrations/seed use the
   owner. `DATABASE_ADMIN_URL` must point at an owner, `DATABASE_URL` at the restricted
   role. Do not make the app fall back to the owner URL.
6. **No full identifiers leave the process.** Reuse `guards.ts` redaction before any model
   call. Do not weaken its tests to make a prompt fit.
7. **Secrets stay in env.** No keys, tokens, passwords, or live dumps in source, fixtures,
   logs, or commit history. `NEXT_PUBLIC_*` is public by definition; never put a secret there.
8. **Facts only.** Do not invent scheme rules, metrics, stack claims, or user quotes. Cite
   the guidelines or the README when a domain claim matters.

## Stack and layout

| Path | What it is |
|---|---|
| `apps/web` | Next.js 15 App Router, React 19, TypeScript. UI, PWA manifest, Playwright. |
| `apps/api` | NestJS 10, `pg`, zod, JWT, optional BullMQ/Redis, OpenAI-compatible client. |
| `packages/shared` | State machine, eligibility, dates, labels, formatting, zod schemas, guards. |
| `apps/api/src/sql` | Migrations and RLS/grants. Owner-only operations live here. |
| `docs/release` | Review gate, edge cases, Lighthouse/CSP plan, handoff. |
| `scripts` | Local harness: env doctor, dev runner, hooks, pre-commit. |

## Commands

```bash
pnpm install
cp .env.example .env          # then fill in passwords
pnpm run doctor               # env, ports, Postgres, Redis, migrations, RLS
pnpm dev                      # starts Docker infra if needed, then web + api + shared
pnpm verify                   # lint + typecheck + tests
pnpm verify:full              # verify + production build + Playwright
pnpm format                   # Prettier over code/config
pnpm db:migrate               # build shared, then migrate
pnpm db:seed                  # DESTRUCTIVE: wipes and reseeds the demo block
pnpm db:reset                 # DESTRUCTIVE: down -v, migrate, seed
pnpm test                     # shared rules + API workflow; wipes the configured DB
pnpm test:e2e                 # needs a production build
```

Flags for `pnpm dev`: `--no-docker`, `--migrate`, `--no-web`, `--no-api`.

Ports come from `.env`: `WEB_PORT` (or `WEB_ORIGIN`), `API_PORT`/`PORT`,
`POSTGRES_PORT`, `REDIS_PORT`.

## Engineering standards

Derived from the chainweb-solutions web-engineering practice and its published posts
(`content/blog/` in that repo). The rule-to-post map is in
[`docs/ENGINEERING_SOURCES.md`](docs/ENGINEERING_SOURCES.md).

- **Server Components by default.** Add `'use client'` only for state, effects, browser
  APIs, or event handlers. Keep client leaves small.
- **Select for the component, not the table.** Do not ship unused rows or fields in the
  RSC/flight payload. List pages get a narrow selector; detail pages get what they render.
- **Contract data is blocking.** Eligibility, deadline, amount, and state must render in
  the initial payload. Explanations and suggestions may stream or lazy-load.
- **Cache only identity-free fragments.** Never cache cookies, headers, per-user roles, or
  block-scoped rows in a shared cache.
- **Authorize at the boundary, again in the handler.** Every API route and form action
  re-checks session, role, and block. Client state is never evidence of authorization.
- **Validate with zod at every edge.** Date fields must be real calendar dates, not regex
  shapes. Reject early with 400; do not leak Postgres errors.
- **All writes are transactional and idempotent.** Use a client idempotency key for
  retried submissions; replay must verify the payload, not just the key.
- **Small, single-purpose files.** One concern per module; explicit names over
  abbreviations; comments only for non-obvious logic or domain rules.
- **Loading, empty, error, offline.** Every async screen needs all four. Field flows must
  survive a dropped connection and a re-login.
- **Mobile-first, accessible.** Design at 390×844, then scale. Real labels, announced
  errors, keyboard reachability, visible focus, contrast in sunlight. No `div` buttons.
- **Performance is a release gate.** Protect LCP, avoid layout shift, keep fonts local or
  proven, and treat regressions as bugs (`docs/release/LCP_CSP_100_LIGHTHOUSE.md`).
- **Security headers are required for pilot.** CSP, `frame-ancestors`, `nosniff`,
  `Referrer-Policy`, and `Cache-Control: no-store` on personalized API responses are open
  P0s in the release gate; do not add features on top of a failing gate.
- **No hidden coupling.** Shared domain rules live in `packages/shared`; API and web
  import them. Do not fork the state machine or eligibility logic into a component.

## AI integration rules

The call-site inventory, article mapping, gaps, and ownership are in
[`docs/AI_LLM_FEATURES.md`](docs/AI_LLM_FEATURES.md). Read it before changing a prompt,
guard, model setting, or suggestion endpoint.

- Prompt and rule versions are stored with each suggestion; changing either invalidates
  old suggestions on read.
- Every call returns JSON validated by zod. A parse failure is a discard, not a retry loop.
- Enquiry points marked Yes/No must quote a span present in the notes; otherwise they drop
  to "not sure". If every quote fails, discard the suggestion.
- The Bangla script guard runs on generated text. Do not relax it to pass a test.
- Redact before the call, and run the same guard once more before the text is shown.
- Model off, error, timeout, or guard failure must fall back without blocking the workflow.
- Add per-user/per-block budget or throttling before exposing suggestions to a pilot.
- Model output is a draft in the timeline. Never write it directly to a decision field.
- One model attempt per suggestion. A JSON/guard failure falls back; it does not retry.
  Do not add generic retries around `completeJson`.
- Before a pilot: record token usage and the model name, trace facts/model/guard spans,
  and set a per-kind budget. The gaps are listed in `docs/AI_LLM_FEATURES.md`.

## Data and migrations

- Migrations are ordered SQL files in `apps/api/src/sql`; additive and re-runnable where
  possible. Never edit a migration that has shipped.
- `db:seed` and `test` reset the configured database. Warn before running them against
  anything shared.
- Keep the RLS policies, grants, and append-only triggers in the migration that creates
  the table. A table without its policy is a bug.
- Health checks must not reveal secrets or internal topology to anonymous callers.

## Git, review, and release

- Work on a branch; keep commits scoped and messages factual.
- Before finishing: `pnpm verify` (and `pnpm verify:full` when UI or build config changed).
- Review against `docs/release/REVIEW_AND_RELEASE_GATE.md`. Pick the release class:
  demo, pilot, or production. Any open P0 is a no-go.
- Reviewer output groups findings as **blocking / advisory / nitpick**, each with a file
  and line reference, and required fixes before merge.
- Pre-commit formats and lints staged files; pre-push runs typecheck. Hooks can be
  bypassed with `--no-verify`, but CI still runs the full gate.

## Local harness notes

- `pnpm run doctor` is the first command to run when something is off. It does not mutate
  data.
- `pnpm dev` only starts Postgres/Redis containers; it never migrates or seeds implicitly
  (`--migrate` opts in). Seeding is always explicit.
- If host ports are taken, set `POSTGRES_PORT`, `REDIS_PORT`, `WEB_PORT`, and update the
  URLs in `.env` to match. `docker-compose.override.yml` is local-only and not committed.
- The web app loads the root `.env` through `apps/web/next.config.ts`. `NEXT_PUBLIC_API_URL`
  is baked in at build time; changing it requires a rebuild for production, not for dev.
