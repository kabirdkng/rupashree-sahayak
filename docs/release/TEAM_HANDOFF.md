# Team handoff — রূপশ্রী সহায়ক

A one-document handoff for the whole team: what this is, how it fits together, who owns
what, how to run it, how to demo it, and where to change it without breaking the
non-negotiables.

If you read only one section, read **0. The rules** and **4. Run it locally**.

---

## 0. The rules (do not negotiate these in a PR)

1. **Demo data only.** Seed rows are fictional. No real applicant names, phone numbers,
   account numbers, Aadhaar, EPIC, or addresses. If real data is proposed, stop and use the
   production class in `docs/release/REVIEW_AND_RELEASE_GATE.md`.
2. **The model suggests; the worker decides.** No model output may change a file state.
   State changes go through decision endpoints and require a signed-in person with the
   right role.
3. **Bangla first.** Worker-facing copy is Bengali (U+0980–U+09FF). Dates, day counts, and
   rupee amounts use Bangla numerals. The application number stays in Latin digits.
   Hand-written Bangla is the fallback for every model call.
4. **History is append-only.** `application_events`, `enquiry_reports`, and `decisions`
   are insert-only. Never add UPDATE/DELETE paths for them.
5. **RLS is not optional.** The API connects as `rupashree_app`; migrations/seed use the
   owner. `DATABASE_ADMIN_URL` must point at an owner, `DATABASE_URL` at the restricted
   role. Do not make the app fall back to the owner URL.
6. **No full identifiers leave the process.** Reuse `packages/shared/src/guards.ts`
   redaction before any model call. Do not weaken its tests to make a prompt fit.
7. **Secrets stay in env.** No keys, tokens, passwords, or live dumps in source, fixtures,
   logs, or commit history. `NEXT_PUBLIC_*` is public by definition; never put a secret
   there.
8. **Facts only.** Do not invent scheme rules, metrics, stack claims, or user quotes. Cite
   the guidelines or the README when a domain claim matters.

---

## 1. What the product is

**রূপশ্রী সহায়ক** is the worker's side of the Rupashree Prakalpa process in a West Bengal
block. It is not the official portal and it does not move money. It helps three people:

| Person | Real-world job | What the app gives them |
|---|---|---|
| **Receiving officer** (BDO office clerk) | Receives the application, checks documents, accepts or returns it | A scrutiny screen with the eligibility rules, a Bangla return slip, and a queue sorted by the real payment deadline. |
| **Extension Officer / Enquiry Officer** | Joint home visit with the GP Executive Assistant/Secretary; five witnesses; enquiry report | A mobile enquiry form in the shape of the paper report, with a local draft and an offline outbox. |
| **BDO / Sanctioning Officer** | Sanctions clean files, rejects ineligible ones, sends for payment | One screen with the summary, rule-computed flags, enquiry answers, witnesses, and an editable rejection letter. |

**The clock:** the application must arrive 30–60 days before the marriage, and the money
must go at least 5 days before it. The home screen sorts by days left to the payment
deadline, not by arrival date. That is the product's main claim.

**What it does not do:** municipal/corporation flows, real IFMS payment, photo/OCR, SMS,
grievances, voice notes. Payment is a state marker (`SENT_FOR_PAYMENT` → `PAID`), not a
bank transfer.

---

## 2. Architecture in one page

```text
┌──────────────────────────────┐
│ Browser (mobile-first, Bangla)│
│  Next.js App Router           │
│  - server components by default│
│  - small client leaves        │
│  - localStorage session today │
│  - IndexedDB draft + outbox   │
└──────────────┬───────────────┘
               │ HTTPS / JSON
               ▼
┌──────────────────────────────┐        ┌──────────────────────┐
│ NestJS API (:4000)           │───────▶│ Postgres 16          │
│  - global AuthGuard          │        │  rupashree_app (RLS) │
│  - zod at the boundary       │        │  owner for migrate/  │
│  - transactions + events     │        │  seed/jobs           │
│  - workflow service          │        └──────────────────────┘
└───────┬──────────────┬───────┘
        │ optional     │ optional
        ▼              ▼
┌──────────────┐  ┌──────────────────────┐
│ Redis/BullMQ │  │ OpenAI-compatible LLM│
│ retries      │  │ drafts only, guarded │
└──────────────┘  └──────────────────────┘
```

**Why three packages:**

| Path | Responsibility |
|---|---|
| `packages/shared` | State machine, eligibility, dates, formatting, labels, copy, zod schemas, redaction/guards. Imported by both API and web, so the rules do not fork. |
| `apps/api` | HTTP boundary, auth, RLS session config, workflow transactions, AI jobs, metrics, migrations/seed. |
| `apps/web` | Next.js UI, Bangla copy rendering, offline draft/outbox, PWA manifest. |

**Data model (simplified):**

```text
blocks ─┬─ gram_panchayats
        └─ users
applications ─┬─ enquiry_reports  (insert-only)
              ├─ decisions        (insert-only)
              ├─ application_events (insert-only)
              └─ ai_suggestions
```

`applications` holds the current state, `version` (optimistic lock), documents JSON,
enquiry draft, bank last4, and IFSC. The event log is the history. `ai_suggestions` stores
the redacted input, hash, prompt/rules versions, guard result, and outcome. There is no
path from that table to a state change.

**State machine:**

```text
RECEIVED ──ACCEPT──▶ ACCEPTED ──ASSIGN──▶ ENQUIRY ──SUBMIT_ENQUIRY──▶ AWAITING_SANCTION
   │                                        ▲                              │
   └──RETURN──▶ RETURNED_TO_APPLICANT       └──────RETURN_TO_ENQUIRY───────┤
                                                                           ├──SANCTION──▶ SANCTIONED ──SEND_FOR_PAYMENT──▶ SENT_FOR_PAYMENT ──MARK_PAID──▶ PAID
                                                                           └──REJECT────▶ REJECTED
```

All allowed pairs and roles are in `packages/shared/src/states.ts`. If a change is not in
that table, it is not allowed.

---

## 3. Who owns what

Fill in names. One person can hold several roles in a small team, but every area needs an
owner before handoff.

| Area | Owner | Backup | First place to look |
|---|---|---|---|
| Domain rules / Bangla copy |  |  | `packages/shared/src/eligibility.ts`, `copy.ts`, `labels.ts` |
| State machine / workflow |  |  | `states.ts`, `apps/api/src/applications/workflow.service.ts` |
| Frontend / UX / accessibility |  |  | `apps/web/src/components`, `globals.css` |
| API / auth / validation |  |  | `apps/api/src/auth`, `http-exception.filter.ts` |
| Database / RLS / migrations |  |  | `apps/api/src/sql`, `db.service.ts`, `migrate.ts` |
| AI prompts / guardrails |  |  | `apps/api/src/suggestions`, `packages/shared/src/guards.ts`, `schemas.ts` |
| Offline / outbox |  |  | `apps/web/src/lib/offline.ts`, `outbox-policy.ts`, `components/shell.tsx` |
| Performance / CSP |  |  | `apps/web/next.config.ts`, `app/layout.tsx`, `docs/release/LCP_CSP_100_LIGHTHOUSE.md` |
| Deploy / ops |  |  | `DEPLOY.md`, `Dockerfile`, `docker-compose.yml`, `.env.example` |
| QA / release gate |  |  | `docs/release/EDGE_CASE_TEST_CHECKLIST.md`, `REVIEW_AND_RELEASE_GATE.md` |

**Decision rights:**

- Domain rule change: domain owner + shared package reviewer.
- State/role change: API owner + DB owner + tests.
- Prompt/guard change: AI owner + security reviewer; bump prompt/rules version.
- Production deploy: release owner only, with the sign-off table complete.
- Real data: stop. No one can approve this in a PR.

---

## 4. Run it locally

### 4.1 Prerequisites

- Node 20 or newer (CI and Docker use 22).
- pnpm 10.
- Docker (for Postgres 16 and Redis 7). Redis is optional.
- Ports: web 3000, API 4000, Postgres 5432, Redis 6379. Override in `.env` if taken.

### 4.2 First run

```bash
git clone https://github.com/kabirdkng/rupashree-sahayak.git
cd rupashree-sahayak
pnpm install
cp .env.example .env
# fill POSTGRES_PASSWORD, APP_DB_PASSWORD, JWT_SECRET (32+ random chars)
pnpm run doctor          # read-only: env, ports, Postgres, Redis, migrations, RLS
pnpm db:up               # start Postgres + Redis (if not already running)
pnpm db:migrate
pnpm db:seed             # DESTRUCTIVE: wipes and reseeds the demo block
pnpm dev                 # starts Docker infra if needed, then shared + API + web
```

`pnpm dev` does **not** migrate or seed implicitly. Use `pnpm dev -- --migrate` to opt in
to migration. Seeding is always explicit. The full harness is in
[`docs/LOCAL_HARNESS.md`](../LOCAL_HARNESS.md).

Useful flags:

```bash
pnpm dev -- --no-docker   # you already have Postgres/Redis
pnpm dev -- --migrate     # run migrations first
pnpm dev -- --no-web      # API only
pnpm dev -- --no-api      # web only
```

### 4.3 URLs

| Service | URL |
|---|---|
| Web | `http://localhost:3000` |
| API | `http://localhost:4000` |
| Health | `http://localhost:4000/health` |
| Postgres | `localhost:5432` |
| Redis | `localhost:6379` |

### 4.4 Test accounts

| Role | Username | Password |
|---|---|---|
| Receiving officer | `receiver` | `Receive#2026` |
| Enquiry officer | `enquiry` | `Enquiry#2026` |
| BDO | `bdo` | `Sanction#2026` |
| Chakdaha receiver (isolation test) | `chakdaha` | `Chakdaha#2026` |

The passwords are public on purpose for the demo. Rotate before any pilot.

### 4.5 Environment variables

| Variable | Required | Notes |
|---|---|---|
| `POSTGRES_PASSWORD` | Docker | Superuser password; Compose refuses to start without it. |
| `APP_DB_PASSWORD` | Production | Password for `rupashree_app`; migrate creates/updates the login. |
| `DATABASE_URL` | Yes | Must use `rupashree_app`, not the owner. |
| `DATABASE_ADMIN_URL` | Yes | Owner; migrations, seed, and AI job runner. |
| `JWT_SECRET` | Yes | 32+ chars; production rejects sample values. |
| `WEB_ORIGIN` | Yes | Web origin; comma-separated allow-list. |
| `NEXT_PUBLIC_API_URL` | Yes | Baked at web build time. |
| `REDIS_URL` | No | Unset → AI jobs run inline. |
| `LLM_BASE_URL` | No | Defaults to OpenAI-compatible endpoint. |
| `LLM_API_KEY` | No | Empty → authored Bangla fallback. |
| `LLM_MODEL` | No | Defaults to `gpt-4o-mini`. |
| `AI_ENABLED` | No | `false` forces fallback even with a key. |
| `PORT` / `API_PORT` | No | API port, default 4000. |
| `WEB_PORT` | No | Web port, default 3000. |
| `POSTGRES_PORT` / `REDIS_PORT` | No | Host ports for Compose. |

`NEXT_PUBLIC_API_URL` is read at **build** time. Change it → rebuild the web app.

---

## 5. Commands you will actually use

| Command | What it does | Safe? |
|---|---|---|
| `pnpm run doctor` | Checks env, ports, Postgres, Redis, migrations, RLS. Read-only. | Yes |
| `pnpm dev` | Starts infra if needed, then shared watch + API + web. | Yes |
| `pnpm verify` | `lint` + `typecheck` + `test`. **Test reseeds the DB.** | No |
| `pnpm verify:full` | `verify` + production build + Playwright. | No |
| `pnpm build` | Builds all packages. | Yes |
| `pnpm lint` | ESLint. | Yes |
| `pnpm typecheck` | TypeScript across all packages. | Yes |
| `pnpm test` | Shared rules + API workflow. **Wipes/reseeds.** | No |
| `pnpm test:e2e` | Playwright; needs a production build. | Uses DB |
| `pnpm db:migrate` | Applies SQL migrations; safe to re-run. | Yes |
| `pnpm db:up` / `pnpm db:down` | Starts/stops Postgres + Redis containers. | Yes |
| `pnpm db:seed` | **Wipes and reseeds** the demo block. | No |
| `pnpm db:reset` | `down -v`, up, migrate, seed. **Destroys volume.** | No |
| `pnpm format` | Prettier write. | Yes |
| `pnpm hooks:install` | Installs pre-commit/pre-push hooks. | Yes |
| `./scripts/release-gate.sh safe` | Install, doctor, lint, typecheck, build. | Yes |
| `ALLOW_DESTRUCTIVE_DB=1 ./scripts/release-gate.sh full` | Adds migrate, seed, tests, e2e. | No |

**Before you finish:** `pnpm verify`; add `pnpm verify:full` when UI/build config changed.
CI runs the full sequence regardless.

---

## 6. Testing map

| Layer | File | What it protects |
|---|---|---|
| State machine | `packages/shared/src/states.test.ts` | Every allowed/forbidden transition and role. |
| Eligibility/dates | `packages/shared/src/eligibility.test.ts` | Window, age, income, residence, bank, documents, formatting. |
| Guards/redaction | `packages/shared/src/guards.test.ts` | Bangla script, evidence, schema, redaction matrix. |
| Outbox policy | `apps/web/src/lib/outbox-policy.test.ts` | 401 keep, 5xx retry, 4xx drop, ownership. |
| Runtime config | `apps/api/test/runtime-config.test.ts` | Production secret checks. |
| API workflow | `apps/api/test/workflow.e2e.ts` | Login, isolation, return/accept/sanction/reject, assignment, idempotency, append-only, numbering, AI fallback/redaction. |
| UI journey | `apps/web/e2e/journey.spec.ts` | Mobile Bangla journey, Latin app number, screenshots. |
| UI outbox | `apps/web/e2e/outbox.spec.ts` | Expired login keeps and resends. |

The full edge-case matrix is `docs/release/EDGE_CASE_TEST_CHECKLIST.md`. Use it for a
release candidate; the automated suite is not the whole plan.

**Test data warning:** `pnpm test` calls `migrate()` and `seed()`. It wipes the configured
database. Never run it against a demo you want to keep.

### 6.1 Engineering standards in one table

| Standard | What it means here |
|---|---|
| Server Components by default | Add `'use client'` only for state, effects, browser APIs, or handlers. Keep client leaves small. |
| Select for the component | Lists ship a narrow shape; detail pages ship only what they render. |
| Contract data is blocking | Eligibility, deadline, amount, and state render in the initial payload. Explanations may stream. |
| Cache only identity-free fragments | Never cache cookies, headers, roles, or block-scoped rows in a shared cache. |
| Authorize at the boundary and in the handler | Global guard plus a role/block/assignment check in the service. |
| Zod at every edge | Real calendar dates, not regex shapes. Reject early with 400. |
| Writes are transactional and idempotent | One transaction with the event; replay verifies the payload, not just the key. |
| Loading, empty, error, offline | Every async screen has all four. Field flows survive a dropped connection and re-login. |
| Mobile-first and accessible | 390×844 then 320px; real labels, announced errors, keyboard reach, visible focus, sunlight contrast. |
| Performance is a gate | LCP/CLS/TBT budgets and CSP are release criteria, not cleanup. |
| No hidden coupling | Domain rules live in `packages/shared`; do not fork the state machine or eligibility. |

---

## 7. Deploying

Read `DEPLOY.md` before doing this. The short version:

### 7.1 Topology

- **Postgres 16** — Neon or any managed Postgres. Create `rupashree_app` with
  `NOSUPERUSER NOBYPASSRLS`.
- **API** — Render/Railway/Fly, or the root `Dockerfile`. Needs `DATABASE_URL` (app role),
  `DATABASE_ADMIN_URL` (owner), `JWT_SECRET`, `APP_DB_PASSWORD`, `WEB_ORIGIN`, optional
  Redis/LLM.
- **Web** — Vercel, or `apps/web/Dockerfile`. Needs `NEXT_PUBLIC_API_URL` at build time.
- **Redis** — optional. Without it, AI jobs run inline.
- **LLM** — optional. Without a key, authored Bangla.

### 7.2 Order

1. Create the database and the restricted login.
2. Set `DATABASE_ADMIN_URL` and `DATABASE_URL`.
3. `pnpm db:migrate` (owner).
4. `pnpm db:seed` **once** (owner). Do not seed on every boot.
5. Deploy API; check `/health`.
6. Deploy web with `NEXT_PUBLIC_API_URL` set before build.
7. Log in as the three users and run the happy path.
8. Replace `[LIVE_URL]` in `README.md` with the real URL.

### 7.3 Production must fail closed

- `JWT_SECRET` < 32 chars or a sample value → API exits.
- `APP_DB_PASSWORD` missing → API exits.
- `DATABASE_URL` must not be the owner. **This is a release gate item; the current code
  only warns via documentation, not at boot.** Add the assertion before pilot.
- `WEB_ORIGIN` must match the web origin exactly, including scheme.
- Do not point this at real applicant data.

### 7.4 Rollback

- Deploy by image digest, keep the previous digest.
- Migrations are forward-only; snapshot before applying.
- Never re-seed to "fix" production.
- `AI_ENABLED=false` is the safe rollback for model issues.
- Unset `REDIS_URL` is the safe rollback to inline jobs.
- Full rollback plan: `docs/release/REVIEW_AND_RELEASE_GATE.md` §11.

---

## 8. Demo script (5 minutes)

Use a clean seeded database. Speak in outcomes, not architecture.

1. **Open `/login`.** "Three roles, three logins. This is the receiving clerk, the
   Extension Officer, and the BDO."
2. **Login as `receiver`.** "The list is sorted by the real deadline: marriage minus five
   days. Not by arrival. Red is seven days or less. The application number stays in Latin
   digits because it is copied into the official portal."
3. **Open a `RECEIVED` file.** "The eligibility rules and documents are on one screen.
   Accept or return. A return needs a reason; the slip is in plain Bangla."
4. **Click the draft button.** "With no key, this is the hand-written fallback. With a
   key, the model drafts it and the clerk edits it. The model never decides."
5. **Accept, assign to the enquiry officer.**
6. **Logout; login as `enquiry`.** "This officer only sees files assigned to them. The
   form is the paper enquiry report: eight points, five witnesses, the GP secretary."
7. **Fill a few points; click draft.** "The model can only mark a point if it can quote a
   sentence from the officer's notes. Otherwise it stays 'not sure'. The officer still
   taps yes/no."
8. **Submit.** "The draft is saved on the phone; a failed submit waits in an outbox with an
   idempotency key. A retry does not create a second report."
9. **Logout; login as `bdo`.** "One screen: summary, flags computed by rules, answers,
   witnesses. Sanction, reject, or send back. Sanctioning a risky file needs a note."
10. **Sanction; open history.** "Every step, who, when, note, letter, and AI draft. The
    log is append-only. A model draft is marked as a draft and cannot move the file."
11. **Close on the metrics page.** "The primary measure is the share of paid cases where
    the money went at least five days before the marriage. That is the scheme's own rule."

If asked what is missing: real IFMS payment, SMS, photo/OCR, grievance handling, municipal
flows, and field validation with actual block staff.

---

## 9. Where to change what

### Add or change a document type

1. `packages/shared/src/labels.ts` → `DOCUMENT_ITEMS`.
2. `packages/shared/src/copy.ts` → `RETURN_SENTENCES` if it can be a return reason.
3. `packages/shared/src/eligibility.ts` loops over `DOCUMENT_ITEMS`; no change needed.
4. Add a test in `eligibility.test.ts`.
5. Seed data: `apps/api/src/db/seed.ts` uses the list; no change unless a seed case needs it.
6. Re-run `pnpm db:seed` on a disposable DB.

### Add or change an enquiry point

1. `packages/shared/src/labels.ts` → `ENQUIRY_POINTS`.
2. `apps/api/src/suggestions/prompts.ts` → the prompt and the JSON example.
3. `packages/shared/src/copy.ts` → `blankEnquiryPoints()` derives from the list.
4. `apps/api/src/applications/workflow.service.ts` → `enquirySchema` derives from the list.
5. Tests: `workflow.e2e.ts` submits every point; update fixtures.
6. Bump `PROMPT_VERSION` and/or `RULES_VERSION` in `copy.ts` so old suggestions are not
   treated as current.
7. No DB migration: answers are JSON.

### Change the income limit or a rule

1. `packages/shared/src/dates.ts` → `INCOME_LIMIT` (or the relevant constant).
2. `packages/shared/src/eligibility.ts` → the rule and Bangla message.
3. `eligibility.test.ts` → boundary tests.
4. Bump `RULES_VERSION` in `copy.ts`.
5. Check the domain source. Do not guess a scheme rule.

### Add a state or action

This is a cross-cutting change. Do not start in the UI.

1. `states.ts`: `APP_STATES`, `DECISION_ACTIONS`, `TRANSITIONS`, `TERMINAL_STATES`.
2. `001_init.sql`: the `applications.state` CHECK constraint (new migration; do not edit a
   shipped migration).
3. `states.test.ts`: every allowed/forbidden pair.
4. `workflow.service.ts`: validation and side effects.
5. `labels.ts`: Bangla/English state label, action label.
6. `present.ts` / `eligibility.ts`: waiting reason, flags.
7. UI: `case-screen.tsx`, `overview.tsx`, filters.
8. Metrics: `metrics.service.ts` spans/backlog.
9. Seed: `STEPS`/`NEXT_STATE` if seed cases use it.
10. Migration + tests + manual journey.

### Change a prompt

1. `apps/api/src/suggestions/prompts.ts`.
2. Bump `PROMPT_VERSION` in `copy.ts`.
3. Guard tests: schema, Bangla, evidence, length.
4. Redaction tests: no bank/IFSC/phone/Aadhaar/EPIC in the payload.
5. Run with `AI_ENABLED=false` and with a key; check both paths.
6. Update `ai_suggestions` expectations in `workflow.e2e.ts` if the output shape changes.

### Add an application field

1. New SQL migration (additive).
2. `createApplicationSchema` in `applications.service.ts`.
3. `AppRow`/`personFromRow`/`buildDetail` in `present.ts`/`detail.ts`.
4. `apps/web/src/lib/types.ts`.
5. `new-application.tsx` and the relevant screen.
6. Seed data.
7. RLS/grants only if it is a new table.
8. Tests: create, detail, rules (if eligibility), redaction (if sensitive).

### Add an API route

1. Controller + service in the right module.
2. Global `AuthGuard` covers it; add `@Public()` only if it truly is public.
3. Zod schema at the boundary.
4. Authorize again in the handler (role, block, assignment).
5. Transaction for writes; event insert for history.
6. Bangla error via `http.ts` / filter.
7. Tests for 200, 400, 401, 403, 404, 409.
8. Add `Cache-Control: no-store` for personalised responses.

### Add a page

1. Server component by default in `apps/web/src/app`.
2. Add `'use client'` only for state/effects/browser APIs/event handlers.
3. Fetch on the server; do not add a first-paint `useEffect` fetch.
4. Loading, empty, error, offline states.
5. Mobile 390×844, then 320px.
6. Bangla labels + Latin identifiers.
7. Add to the e2e journey if it is on the critical path.

### Change Bangla copy

1. `packages/shared/src/copy.ts` or `labels.ts`.
2. Keep plain Nadia speech, not Sanskritised office prose.
3. Re-run the guard tests (the copy is also the fallback).
4. Regenerate screenshots if the visible copy changed:
   `SAVE_SCREENSHOTS=1 pnpm test:e2e`.

---

## 10. First 48 hours by role

### Domain owner

- Read README §1–§6 and the scheme guidelines link.
- Log in as all three roles; run one file end to end.
- Read every Bangla string in `copy.ts` and `labels.ts` aloud.
- List anything a real clerk/EO/BDO would not recognise.
- Check the 30–60 day and 5-day rules against the guidelines; do not rely on memory.

### Frontend owner

- Run `pnpm run doctor`, `pnpm db:seed`, `pnpm dev`.
- Walk the 390×844 journey; note every loading/empty/error state.
- Read `docs/release/LCP_CSP_100_LIGHTHOUSE.md`.
- Run Lighthouse on `/login` and `/` (production build).
- Identify client components that can become server components.
- Check 320px, keyboard-only, 200% zoom, and screen-reader labels.

### API owner

- Read `states.ts`, `workflow.service.ts`, `db.service.ts`, `001_init.sql`.
- Run the workflow e2e; read the assertions, not just the green check.
- Test a stale version, wrong role, cross-block, and idempotency replay.
- Check the 1,000-receipt rollover and invalid-date findings in the release gate.
- Add the RLS boot assertion before any pilot.

### Data/security owner

- Verify `DATABASE_URL` is `rupashree_app` and `rolbypassrls = false`.
- Run the block isolation and enquiry assignment tests.
- Inspect `ai_suggestions.input_redacted` for bank/IFSC/phone/Aadhaar/EPIC.
- Read `guards.ts`; try to break the redaction with a new format.
- Review CSP/headers plan; run the report-only week.
- Check no secrets in `.next/static`, logs, or git history.

### Ops owner

- Run a fresh migrate + seed on a disposable DB.
- Deploy to staging; check `/health`, login, one full journey.
- Take a backup; restore it; compare row counts.
- Write the rollback digest and the alert route.
- Confirm `NEXT_PUBLIC_API_URL` is baked correctly.
- Replace `[LIVE_URL]` and regenerate screenshots.

### QA lead

- Open `docs/release/EDGE_CASE_TEST_CHECKLIST.md`.
- Mark which P0 rows are automatable now; schedule the rest.
- Run the happy path, return/override/reject, isolation, offline, and model-off paths.
- Record evidence in the release ticket.
- Do not sign until every P0 has a result.

---

## 11. Risks and open items

| Risk | Impact | Mitigation | Owner |
|---|---|---|---|
| CSP/security headers missing | XSS token theft; best-practices fail | Implement `LCP_CSP_100_LIGHTHOUSE.md`; report-only → enforce | Frontend/security |
| JWT in `localStorage` | Token theft if XSS | HttpOnly cookie migration | API/frontend |
| No login rate limit | Brute force with public seed passwords | Throttler + lockout; rotate passwords | API/ops |
| RLS can silently be off | Cross-block data exposure | Boot assertion on `current_user`/`rolbypassrls` | API/DB |
| 1,000-receipt serial rollover | Create 500 at high volume | Numeric serial or wider format + test | API |
| Invalid calendar dates | 500 instead of 400 | Real date validation in zod/date helper | API |
| No `no-store` on API | Cached applicant data | Header interceptor + test | API |
| No model quota | Cost abuse | Per-user/block throttle/budget | API |
| No pagination | Slow list/history/metrics at scale | Load test; add cursor pagination | API/frontend |
| No structured logs/alerts | Slow incident response | Request IDs, JSON logs, 5xx alert | Ops |
| No backup/restore drill | Data loss | Snapshot + restore test before pilot | Ops |
| README `[LIVE_URL]` placeholder | Demo link broken | Replace after deploy | Ops |
| `pnpm` version warning | Build scripts may not run on fresh install | `onlyBuiltDependencies` moved to workspace (done) | Tooling |
| Seed passwords public | Unauthorised demo access | Rotate for pilot; keep demo private | Ops |
| No real-data policy | Legal/privacy exposure | Demo only; DPIA before real data | Product |

The full severity list and gate criteria are in
`docs/release/REVIEW_AND_RELEASE_GATE.md`.

---

## 12. Glossary

| Bangla / term | Meaning |
|---|---|
| রূপশ্রী প্রকল্প | Rupashree Prakalpa, the state marriage grant scheme. |
| বিডিও (BDO) | Block Development Officer; sanctioning officer. |
| গ্রাম পঞ্চায়েত (GP) | Gram Panchayat; the village-level unit. |
| এনকোয়ারি | Field enquiry/home visit and report. |
| প্রাথমিক যাচাই | Primary scrutiny at receipt. |
| সুপারিশ | Recommendation (yes/no) from the enquiry officer. |
| নামঞ্জুর | Rejected. |
| ফেরত | Returned to applicant. |
| অনুমোদন | Sanction/approval. |
| পেমেন্টে পাঠানো | Sent for payment (state marker). |
| হিসাব | Metrics/accounts page. |
| খসড়া | Draft (model suggestion, never a decision). |
| সাক্ষী | Witness. |
| IFSC | Indian Financial System Code; bank branch identifier. |
| EPIC | Electoral Photo Identity Card (voter ID). |
| NEFT | National Electronic Funds Transfer. |

---

## 13. Handoff acceptance checklist

The handoff is complete when the receiving team can do all of these **without the
outgoing owner in the room**:

- [ ] `pnpm install`, `pnpm run doctor`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev` work
      from a clean checkout.
- [ ] All three seeded logins work; the Chakdaha isolation account works.
- [ ] One file goes receipt → scrutiny → assign → enquiry → sanction → payment.
- [ ] A return, an override, a rejection, and a send-back all work.
- [ ] The model-off path works with no key.
- [ ] The offline enquiry draft and outbox retry work.
- [ ] `pnpm verify` passes on a disposable DB.
- [ ] `pnpm verify:full` passes on a disposable DB.
- [ ] The release gate has named owners and a signed go/no-go table.
- [ ] The edge-case checklist has a scheduled owner.
- [ ] The Lighthouse/CSP plan has an owner and a baseline number.
- [ ] The deploy has a staging URL, a health check, a backup, and a rollback digest.
- [ ] `[LIVE_URL]` is replaced and screenshots match.
- [ ] Everyone knows the non-negotiables in section 0.
- [ ] Everyone knows this is demo data only until the production gate is signed.

---

## 14. Do-not list

- Do not run `pnpm test`, `pnpm db:seed`, or `pnpm db:reset` against a shared/demo DB.
- Do not point `DATABASE_URL` at the owner to "make it work".
- Do not add a model call to a decision path.
- Do not let model output write a state, a decision, or a letter without a human action.
- Do not weaken `guards.ts` tests to fit a prompt.
- Do not add real Aadhaar/EPIC/account/phone data to seed, fixtures, screenshots, or logs.
- Do not put a secret in `NEXT_PUBLIC_*`.
- Do not add UPDATE/DELETE to the append-only tables.
- Do not edit a migration that has shipped; add a new one.
- Do not ship with `[LIVE_URL]` or a sample `JWT_SECRET`.
- Do not call a Lighthouse 100 on `/login` a performance win for the app.
- Do not claim "production ready" without the production gate.
