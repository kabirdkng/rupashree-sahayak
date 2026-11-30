# Reviewer guide and release gate

This is the document a reviewer opens before reading the diff, and the document the
release owner signs before deploy. It is deliberately stricter than a take-home demo:
the app handles eligibility data and a statutory deadline, so "it worked when I clicked
it" is not a gate.

---

## 0. How to use this document

1. Pick the **release class** (section 1). The gate is different for a demo, a pilot, and
   a production release.
2. Assign the **reviewer roles** (section 2). One person can hold more than one role in a
   small team, but every row must have a name.
3. Walk the **review checklist** (section 3). For each area, read the named files and
   answer the question. "Looks fine" is not evidence.
4. Run the **automated gate** (section 4) and attach the output to the release ticket.
5. Run the **manual gate** (section 5) on a disposable environment.
6. Complete the **security/privacy gate** (section 6), the **performance gate**
   (section 7), and the **operations gate** (section 8).
7. Sign the **go/no-go table** (section 10). If any P0 is open, the answer is no-go.

**Severity used in this pack**

| Severity | Meaning | Release effect |
|---|---|---|
| **P0** | Security, data loss, cross-block exposure, broken core journey, build/deploy failure | Blocks every release class, including demo, unless the demo is explicitly labelled and the risk is accepted in writing |
| **P1** | Important correctness, privacy, performance, or operability gap with a workaround | Blocks pilot/production; may ship to demo with a dated mitigation |
| **P2** | Advisory, polish, docs, scalability, or a known limitation | Can ship with a note; track it |

---

## 1. Release classes

| Class | Data | Who can reach it | Required gates |
|---|---|---|---|
| **Demo** | Seeded, fictional, Haringhata/Chakdaha | Reviewers, interviewers | Automated + manual happy path + known-limitations note |
| **Pilot** | Fictional or carefully redacted; one block | Named staff, private URL | All gates except real-data DPIA |
| **Production** | Real applicant data | Authorised block staff | All gates + DPIA + retention + access review + incident process + backup restore drill |

The README currently describes a demo. `DEPLOY.md` says "Do not point this at real
applicant data." Treat any pilot or production claim as a new project, not a config
change.

---

## 2. Reviewer roles and what each one owns

| Role | Owns | Must be able to answer |
|---|---|---|
| **Domain reviewer** (Rupashree / block process) | Eligibility rules, 30–60 day window, 5-day payment rule, Bangla copy, return/reject letters | "Would a receiving clerk, Extension Officer, and BDO recognise this as their process?" |
| **Application reviewer** (frontend) | Bangla-first UX, mobile 390×844, loading/error states, offline outbox, accessibility | "Can a worker use this in sunlight, on a low-end phone, with patchy signal?" |
| **API reviewer** (backend) | State machine, transactions, idempotency, validation, error mapping | "Can two people act at once without corrupting the file?" |
| **Data / security reviewer** | RLS, grants, append-only history, JWT, CORS, redaction, CSP, secrets | "Can one block or one role see or change something it should not?" |
| **Performance reviewer** | LCP, CLS, TBT, bundle, font, caching, Lighthouse | "Is the first meaningful paint fast on a throttled mobile connection?" |
| **Ops reviewer** | Env validation, migrations, seed safety, backup, health, logs, rollback | "Can we deploy, detect a failure, and go back without losing the record?" |
| **QA lead** | Test plan execution, evidence, defect triage | "Which rows of the edge-case checklist were run, and what failed?" |

---

## 3. Review checklist

Use the IDs below in review comments and in the release ticket. Each row names the files
to read, not just the behaviour to hope for.

### 3.1 Domain and workflow correctness

| ID | Check | Read | Pass condition |
|---|---|---|---|
| D-01 | State machine matches the README diagram. | `packages/shared/src/states.ts`, `states.test.ts` | Every allowed pair and role is enumerated; every other pair is rejected by test. |
| D-02 | The 30–60 day window is inclusive and based on receipt date. | `eligibility.ts`, `dates.ts`, `eligibility.test.ts` | Day 30 and day 60 pass; day 29 and day 61 fail. |
| D-03 | Bride 18 / groom 21 is checked on the marriage date, not today. | `dates.ts:32-39`, `eligibility.test.ts:42-49` | Birthday itself counts as the new age. |
| D-04 | Income limit is ₹1,50,000, and "close to limit" is a warning, not a hard fail. | `eligibility.ts:74-90` | ₹1,50,000 passes; ₹1,50,001 fails; ₹1,40,000–₹1,50,000 warns. |
| D-05 | Payment deadline is marriage minus 5 days. | `dates.ts:48-59` | `paymentDeadline('2027-01-20') === '2027-01-15'`. |
| D-06 | Returned files stay returned; a fresh submission gets a new number. | `states.ts`, `applications.service.ts:129-176` | No transition out of `RETURNED_TO_APPLICANT`; create makes a new row. |
| D-07 | A return needs at least one reason; a rejection needs a reason or letter. | `workflow.service.ts:99-118` | API returns 400 with Bangla copy when missing. |
| D-08 | Accepting a hard-failing file requires an explicit override and a note of at least 3 characters. | `workflow.service.ts:96-98` | Without it, 400; with it, 200 and the note is in history. |
| D-09 | Sanctioning a risky file requires a note. | `workflow.service.ts:119-125` | Hard failure or `recommend === false` blocks a silent sanction. |
| D-10 | The BDO can send back to enquiry; the enquiry officer can resubmit. | `states.ts:46-51`, `workflow.service.ts:183-236` | Round trip leaves an event for each step. |
| D-11 | Payment is marked, not moved. | `states.ts:52-63` | `SEND_FOR_PAYMENT` and `MARK_PAID` only change state/events. No bank call exists. |
| D-12 | Bangla copy is plain, not Sanskritised office prose. | `packages/shared/src/copy.ts` | Domain reviewer reads the return slip and rejection letter aloud without stumbling. |

### 3.2 API, transactions, and concurrency

| ID | Check | Read | Pass condition |
|---|---|---|---|
| A-01 | Every decision runs in one transaction with the event insert. | `db/db.service.ts:32-49`, `workflow.service.ts` | A failed insert rolls back the state change. |
| A-02 | Optimistic locking uses `version`. | `workflow.service.ts:78-79, 132-136` | Stale version returns 409, never overwrites. |
| A-03 | Row is locked before state read. | `workflow.service.ts:239-249` | `FOR UPDATE OF a` present. |
| A-04 | Enquiry submission is idempotent. | `workflow.service.ts:189-218` | Same `clientIdempotencyKey` does not create a second report. |
| A-05 | Assignment only accepts an `ENQUIRY_OFFICER` in the same block. | `workflow.service.ts:158-164` | Wrong role is 400; other block is invisible under RLS. |
| A-06 | Error responses are Bangla and do not leak SQL. | `http-exception.filter.ts` | 400/401/403/404/409 have `messageBn`; unknown errors are generic. |
| A-07 | Zod schemas are the boundary. | `workflow.service.ts:22-66`, `applications.service.ts:18-37`, `suggestions.controller.ts:8-13` | Unknown fields are ignored, bad shapes are 400. |
| A-08 | The application number is unique under concurrent creates. | `applications.service.ts:137-146` | Advisory lock per block+FY; 8 concurrent creates get 8 numbers. |
| A-09 | The application number survives 3-digit rollover. | `applications.service.ts`, `receipts.ts` | **Fixed:** numeric `MAX(substring(...))`; 999→1000 covered by shared tests. |
| A-10 | Date input is a real calendar date. | `applications.service.ts`, `dates.ts` | **Fixed:** `isRealISODate` + zod refinement; invalid date returns 400 (`validation.e2e.ts`). |
| A-11 | No endpoint can change state except the decision/assign/enquiry endpoints. | `applications.controller.ts` | A suggestion call leaves `state` unchanged. |
| A-12 | AI outcome marking cannot move the file. | `workflow.service.ts:263-282` | `AI_OUTCOME` event only; state unchanged. |

### 3.3 Authentication, authorisation, and tenant isolation

| ID | Check | Read | Pass condition |
|---|---|---|---|
| S-01 | Every route is guarded except login and health. | `app.module.ts:32`, `auth.guard.ts`, `auth/public.ts` | `APP_GUARD` is global; `@Public()` only on login/health. |
| S-02 | JWT signature and required claims are checked. | `auth.service.ts:40-55`, `auth.guard.ts` | Cookie and bearer tokens both go through `verify()`; missing `id`/`role`/`blockId` throws. |
| S-03 | JWT lifetime is deliberate. | `auth.service.ts:36` | 12h; documented; refresh/revocation is a known gap. |
| S-04 | Login failures are generic. | `auth.service.ts:21-25` | Same Bangla message for unknown user and wrong password. |
| S-05 | Login is rate-limited. | `auth.controller.ts`, `login-throttle.service.ts` | **Fixed:** fixed window keyed by normalized username + client IP; 5 failures per 15 minutes lock for 15 minutes (429, Bangla copy, `Retry-After`). In-memory, so limits are per API instance; move counters to Redis/Postgres for multi-instance. |
| S-06 | Token is not in `localStorage`. | `session.ts`, `session-cookie.ts` | **Fixed in PR 7:** the JWT is set as an `HttpOnly` cookie, `Secure` in production, `SameSite=Lax`; the browser stores only the display user. |
| S-07 | RLS is enforced for every request. | `db.service.ts:32-49`, `001_init.sql:157-220` | `set_config` per transaction; app role is not owner/superuser. |
| S-08 | RLS cannot silently be off. | `db.service.ts`, `runtime-config.ts` | **Fixed:** boot assertion rejects same role, superuser, or `BYPASSRLS`; test passes. |
| S-09 | Enquiry officer only sees assigned files. | `001_init.sql:178-186`; `workflow.e2e.ts:82-88` | List and detail both 404/empty for unassigned. |
| S-10 | Block isolation is real. | `001_init.sql:166-176`; `workflow.e2e.ts:66-80` | Haringhata cannot see Chakdaha. |
| S-11 | Role checks happen in service, not only UI. | `applications.service.ts:130`, `workflow.service.ts:80-82` | Direct API call with wrong role is 403. |
| S-12 | CORS allow-list is exact. | `main.ts`, `runtime-config.ts` | **Fixed:** `parseOrigins` trims, dedupes, drops blanks. |
| S-13 | Health endpoint does not leak internals. | `health.controller.ts` | **Fixed for production:** returns `{ ok: true }`; local keeps diagnostics. |
| S-14 | No secrets in the repo. | `.env.example`, git history | Only sample values; `JWT_SECRET` placeholder is rejected in production. |
| S-15 | Production refuses sample secrets. | `runtime-config.ts` | `NODE_ENV=production` + short/sample secret exits. |

### 3.4 Privacy and model guardrails

| ID | Check | Read | Pass condition |
|---|---|---|---|
| P-01 | Secrets are removed before prompt construction. | `guards.ts:41-73`, `prompts.ts:42-53` | `bank_last4`, `ifsc`, `phone`, `aadhaar`, `epic`, `account` keys dropped; text scrubbed. |
| P-02 | Long digit runs are redacted, including Bangla/Devanagari/full-width. | `guards.ts:362-389`, `guards.test.ts:112-167` | Every case in the test matrix leaves `[বাদ]`. |
| P-03 | Allowed exceptions are narrow. | `guards.ts:132-197` | Dates, Indian amounts ≤9 digits, years, pins, times, financial years, app number only. |
| P-04 | A last-check prevents accidental send. | `guards.ts:397-406`, `llm.ts:9-11` | `assertNoSecrets` runs immediately before the HTTP call. |
| P-05 | Model output is schema-checked. | `schemas.ts` | Non-JSON / wrong shape falls back. |
| P-06 | Model text must be Bengali. | `guards.ts:11-27` | Devanagari, English sentences, empty, over-length fail. |
| P-07 | Enquiry evidence must quote the notes. | `schemas.ts:28-67` | Invented quote → `NOT_SURE`; all invented → blank checklist. |
| P-08 | Model failure never blocks the workflow. | `suggestions.service.ts:253-330` | Timeout/error → `FALLBACK` + authored copy. |
| P-09 | Suggestion cannot change state. | `suggestions.service.ts`, `workflow.e2e.ts:256-282` | State before/after is identical. |
| P-10 | Stale suggestion is not current. | `suggestions.service.ts:184-193` | Hash includes prompt/rules versions and redacted input. |
| P-11 | Model calls are rate-limited / budgeted. | `suggestions/quota.ts`, `suggestions.service.ts` | **Yes for per-user daily volume**: 50/day default, Asia/Kolkata day, 429 with Bangla copy (R-08). A per-kind token ceiling still needs pilot p95. |
| P-12 | No real Aadhaar/EPIC/account number is stored. | `applications.service.ts:18-37` | Only `bank_last4`; no full account/Aadhaar column. |
| P-13 | Logs do not contain prompt payloads or PII. | `suggestions.service.ts:271`, `http-exception.filter.ts:20` | Only error messages; verify no `console.log(payload)`. |
| P-14 | Retention/deletion is defined. | — | **Not implemented.** Required before real data. |

### 3.5 Data integrity and audit

| ID | Check | Read | Pass condition |
|---|---|---|---|
| H-01 | Events are append-only for the app role. | `001_init.sql:155`, `events.ts` | Only `SELECT, INSERT`; no `UPDATE`/`DELETE` grant. |
| H-02 | Events are append-only for the owner too. | `001_init.sql:142-149` | Trigger raises on `UPDATE`/`DELETE`; owner can `TRUNCATE`. |
| H-03 | Enquiry reports and decisions are insert-only. | `002_append_only_records.sql` | `REVOKE UPDATE, DELETE`; trigger blocks. |
| H-04 | History shows actor, time, from/to, note, letter. | `applications.service.ts:216-241`, `history.tsx` | Every event has actor or explicit `সহায়ক` for AI. |
| H-05 | AI drafts are labelled as drafts. | `history.tsx:51`, `suggestions.service.ts:229` | `AI_SUGGESTION` banner says it is not a decision. |
| H-06 | Seed is destructive and documented. | `seed.ts`, `README.md:215` | Warning is explicit; CI uses a dedicated DB. |
| H-07 | Migrations are idempotent. | `migrate.ts:44-65` | `schema_migrations` skips applied files. |
| H-08 | RLS grants are correct after migration. | `001_init.sql:151-155` | App role has only the listed privileges. |
| H-09 | Application number is immutable in practice. | `applications.service.ts` | No update path; only create assigns it. |
| H-10 | `updated_at` is maintained. | `001_init.sql:118-126` | Trigger on update. |

### 3.6 Frontend, Bangla, and accessibility

| ID | Check | Read | Pass condition |
|---|---|---|---|
| U-01 | Bangla-first labels and statuses. | `labels.ts`, all components | Bangla primary; English small type where the paper form uses it. |
| U-02 | Bangla numerals for dates, days, amounts; Latin for identifiers. | `format.ts`, `overview.tsx` | App no, IFSC, last4, phone stay Latin. |
| U-03 | Buttons meet the 48px target. | `globals.css` | `.btn` 52px; filters 48px; **topbar nav is 44px** — fix for strict a11y. |
| U-04 | Body text is 18px with high contrast. | `globals.css:21-27` | Near-black on warm paper; no low-contrast grey body text. |
| U-05 | Three-choice enquiry row is usable on 390px. | `enquiry-form.tsx:161-165` | Three buttons fit; no horizontal scroll. |
| U-06 | Errors are visible and announced. | components | Errors render; **not `role="alert"`** — add `aria-live`. |
| U-07 | Loading states do not dead-end. | `gate.tsx`, `overview.tsx` | "খুলছে…" then data; no infinite blank. |
| U-08 | Tabs are real tabs. | `overview.tsx:44-50` | **Currently `tablist` without `tab`/`aria-selected`** — fix. |
| U-09 | Forms have labels. | all forms | Every input is wrapped in a `<label>`; password has `autoComplete`. |
| U-10 | Keyboard-only journey works. | manual | Login → list → case → scrutiny → assign → enquiry → sanction → history. |
| U-11 | Offline queue is explained. | `enquiry-form.tsx:125`, `shell.tsx` | User sees "this phone" message; same-user retry. |
| U-12 | Double submit is prevented. | components | `busy` disables the button; idempotency key protects retry. |
| U-13 | No horizontal scroll at 320px. | manual | All screens fit; tables/lists wrap. |
| U-14 | Date inputs are understandable. | `new-application.tsx` | Native date input plus Bangla hint; verify on Android Chrome. |
| U-15 | Demo screenshots still match. | `docs/screenshots` | Overview, enquiry, sanction, history match the current UI or are regenerated. |

### 3.7 Operations and deployment

| ID | Check | Read | Pass condition |
|---|---|---|---|
| O-01 | Env validation is fail-fast. | `runtime-config.ts` | Production exits on short/sample JWT or missing `APP_DB_PASSWORD`. |
| O-02 | API and web envs are documented. | `.env.example`, `DEPLOY.md` | Every variable used in code appears in docs. |
| O-03 | `NEXT_PUBLIC_API_URL` is build-time. | `next.config.ts`, `DEPLOY.md:82-94` | Deploy docs say rebuilding is required. |
| O-04 | Migrations run before API. | `docker-compose.yml:53`, `Dockerfile` | Compose command runs migrate then main. |
| O-05 | Seed is not run on every boot. | `DEPLOY.md:78,109` | Explicit "once" instruction. |
| O-06 | Health check exists. | `health.controller.ts` | `GET /health` is liveness only: `{ok}`; outside production it also reports `ai`/`jobs` for debugging. |
| O-07 | Readiness vs liveness is separated. | `health.controller.ts`, `ops.e2e.ts` | **Fixed in PR C:** `/ready` runs `SELECT 1` on the app pool; 200 `{ready:true}` / 503 `{ready:false}`; no role, host, or error text. |
| O-08 | Graceful shutdown. | `main.ts`, `db/db.service.ts`, `suggestions/suggestions.service.ts` | **Fixed in PR C:** `app.enableShutdownHooks()`; `DbService.onModuleDestroy` ends both pools; the suggestions worker and queue close. |
| O-09 | Structured logs and request IDs. | `http/request-log.middleware.ts`, `app.module.ts` | **Fixed in PR C:** `x-request-id` accepted or generated, echoed on the response; one JSON line per request with timestamp, id, method, path without query, status, duration. No body, cookie, authorization, or applicant data; `/health` and `/ready` are skipped. |
| O-10 | Backup and restore are tested. | `docs/release/OPS_RUNBOOK.md` | **Runbook in PR C:** `pg_dump`/`pg_restore`, exact row-count diff, RLS/`migrate` checks, and a scratch-database drill. A performed restore on the host is still required before pilot. |
| O-11 | Rollback is possible. | `docs/release/OPS_RUNBOOK.md` | **Runbook in PR C:** deploy by digest, keep the previous digest, migrations are forward-only, take a snapshot before migrate, never re-seed to fix. |
| O-12 | Live URL is real. | `README.md:7` | **Still `[LIVE_URL]`** (R-09). |
| O-13 | Docker image is minimal. | `Dockerfile` | API image includes dev dependencies; consider `pnpm deploy --prod`. |
| O-14 | pnpm 10 build-script policy is explicit. | `pnpm-workspace.yaml:5-9` | `onlyBuiltDependencies` lists only `@nestjs/core`, `esbuild`, `msgpackr-extract`; no ignored-build warning on install. |
| O-15 | CI covers lint, typecheck, test, build, e2e. | `.github/workflows/ci.yml` | All present; DB/Redis services present. |
| O-16 | Production build resolves the font without a network surprise. | `apps/web/src/app/layout.tsx`, `next.config.ts` | `pnpm build` passes from a clean `apps/web/.next`; `next/font` uses the variable font or a checked-in local font, not a brittle Google URL. |

### 3.8 Engineering standards (from `AGENTS.md`)

| ID | Check | Read | Pass condition |
|---|---|---|---|
| E-01 | Server Components are the default; `'use client'` is only for state, effects, browser APIs, or handlers. | `apps/web/src/app`, `components` | New routes do not start as client pages unless justified. |
| E-02 | Select for the component, not the table. | `applications.service.ts`, `detail.ts` | Lists do not ship the full detail payload; detail pages ship only what they render. |
| E-03 | Contract data is blocking. | `overview.tsx`, `case-screen.tsx` | Eligibility, deadline, amount, and state render in the initial payload. |
| E-04 | Cache only identity-free fragments. | `api.ts`, server fetches | No per-user role/block/cookie data in a shared cache. |
| E-05 | Authorize at the boundary and again in the handler. | `auth.guard.ts`, services | Route guard plus role/block/assignment check in the service. |
| E-06 | Zod at every edge; real dates. | `applications.service.ts`, `workflow.service.ts` | Invalid calendar dates are 400, not Postgres 500. |
| E-07 | Writes are transactional and idempotent. | `db.service.ts`, `workflow.service.ts` | Retried enquiry replays verify the payload, not only the key. |
| E-08 | Small, single-purpose files. | repo | No new god-service; explicit names. |
| E-09 | Loading, empty, error, offline for every async screen. | components | All four states exist and are testable. |
| E-10 | Mobile-first and accessible. | `globals.css`, components | 390×844, real labels, announced errors, keyboard reachable, visible focus, contrast. |
| E-11 | Performance is a release gate. | `docs/release/LCP_CSP_100_LIGHTHOUSE.md` | LCP/CLS/TBT budgets met or an accepted risk is signed. |
| E-12 | Security headers are required for pilot. | `next.config.ts`, `middleware.ts` | CSP, frame-ancestors, nosniff, Referrer-Policy, no-store. |
| E-13 | No hidden coupling. | `packages/shared` | Domain rules are imported, not forked into a component or controller. |

### 3.9 Documentation accuracy

| ID | Check | Read | Pass condition |
|---|---|---|---|
| DOC-01 | README describes the four draft kinds correctly. | `README.md:21` | It currently says "three writing tasks" and then lists four (return slip, enquiry checklist, case summary, rejection letter). Fix the count. |
| DOC-02 | README's 48px button claim is true. | `README.md:139`, `globals.css:41-51` | `.btn` is 52px and filters are 48px, but topbar nav links are 44px. Either raise them or narrow the claim. |
| DOC-03 | Live URL is real. | `README.md:7`, `DEPLOY.md:115` | No `[LIVE_URL]` remains. |
| DOC-04 | Deploy steps match the harness. | `README.md:167-203`, `docs/LOCAL_HARNESS.md` | `pnpm run doctor`, `pnpm db:up`, ports, and destructive warnings match. |
| DOC-05 | Test warnings are accurate. | `README.md:207-217`, `LOCAL_HARNESS.md:88-96` | `pnpm test` reseeds; E2E needs a build; screenshots only with `SAVE_SCREENSHOTS=1`. |
| DOC-06 | Screenshots match the UI. | `docs/screenshots` | Regenerate after visible copy/layout changes. |

---

## 4. Automated gate

Run from the repository root. Use a disposable database for anything that seeds.

```bash
# 1. Environment doctor (does not mutate data)
pnpm run doctor

# 2. Safe checks (no database writes)
pnpm install --frozen-lockfile
pnpm --filter @rupashree/shared build
pnpm lint
pnpm typecheck
pnpm build

# 3. Full checks (DESTRUCTIVE: wipes and reseeds the configured database)
# Only on a disposable DB. Never against a demo you want to keep.
pnpm db:migrate
pnpm db:seed
pnpm test
pnpm --filter @rupashree/web exec playwright install --with-deps chromium
pnpm test:e2e

# Shortcuts
pnpm verify        # lint + typecheck + test (DESTRUCTIVE: test reseeds)
pnpm verify:full   # verify + build + Playwright
```

Or use the release wrapper, which refuses destructive work without an explicit opt-in:

```bash
./scripts/release-gate.sh safe
ALLOW_DESTRUCTIVE_DB=1 ./scripts/release-gate.sh full
```

### Automated pass criteria

| Gate | Command | Pass |
|---|---|---|
| Environment | `pnpm run doctor` | Env, ports, Postgres, Redis, migrations, RLS report clean (or explicitly skipped) |
| Format/lint | `pnpm lint` | Exit 0, no warnings that hide errors |
| Types | `pnpm typecheck` | Exit 0 for shared, API, web |
| Unit/integration | `pnpm test` | Exit 0 on disposable DB |
| Build | `pnpm build` | Exit 0; no missing env at build time |
| E2E | `pnpm test:e2e` | Exit 0; both specs pass |
| Full local | `pnpm verify:full` | Exit 0 on disposable DB |
| CI | `.github/workflows/ci.yml` | Green on the release commit |
| Headers | `curl -sI $WEB_URL/login` | CSP and baseline headers present (after fix) |
| Health | `curl -s $API_URL/health` | `ok: true`; expected `ai`/`jobs` mode |
| Migration | fresh DB + `pnpm db:migrate` | Exit 0; re-run is a no-op |
| Seed | fresh DB + `pnpm db:seed` | Exit 0; seed is repeatable |

**Evidence to attach:** CI run URL, command output, commit SHA, database name (not
credentials), and the date/time in Asia/Kolkata.

---

## 5. Manual functional gate

Run on a disposable environment with the three seeded users. Use a 390×844 viewport and
Bangla locale.

### 5.1 Happy path (must pass for every release class)

- [ ] Login as `receiver`; see the sorted list, Bangla numerals, Latin application number.
- [ ] Open a `RECEIVED` file; run scrutiny; accept a clean file.
- [ ] Assign it to `enquiry`; confirm state `ENQUIRY`.
- [ ] Logout; login as `enquiry`; only assigned files are visible.
- [ ] Fill all eight enquiry points, five witnesses, GP secretary; recommend yes; submit.
- [ ] Confirm `AWAITING_SANCTION`; log out; login as `bdo`.
- [ ] See the case summary, flags, answers, witnesses; sanction.
- [ ] Send for payment; mark paid.
- [ ] Open history; every actor, time, transition, letter, and AI draft is present.
- [ ] Confirm no state moved because of an AI suggestion.
- [ ] Confirm the return slip and rejection letter render in Bangla and can be edited.

### 5.2 Exception paths (must pass for pilot)

- [ ] Return a file with a missing income certificate; letter is authored, editable, and
      stored on history.
- [ ] Try to accept the same file without an override note; get a Bangla 400.
- [ ] Accept with an override note; note appears on history.
- [ ] Try to submit an enquiry with a "not sure"; rejected.
- [ ] Try to recommend yes with a "no" answer; rejected.
- [ ] Submit with four witnesses; rejected. With six; rejected.
- [ ] Try to sanction a `recommend: false` file without a note; rejected.
- [ ] Send back to enquiry; resubmit; sanction.
- [ ] Reject with a reason; letter is stored; state is terminal.
- [ ] Open a second tab, change state in one, act in the other; second gets 409.
- [ ] Log in as `chakdaha`; Haringhata files are invisible.
- [ ] Log in as `enquiry`; unassigned file detail is 404.
- [ ] Expire/tamper the session cookie; app redirects to login, queued enquiry survives.
- [ ] Turn the network off during enquiry submit; outbox keeps it; restore; it sends once.
- [ ] Submit the same idempotency key twice; one report only.

### 5.3 Model-off and model-on

- [ ] With `AI_ENABLED=false`: every draft button shows authored Bangla; workflow works.
- [ ] With an invalid key: same fallback; no stuck spinner.
- [ ] With a working key: a draft appears, is marked as a draft, and is editable.
- [ ] With a model that returns English/Devanagari: guard rejects; fallback shown.
- [ ] With a model that invents an enquiry quote: point becomes "not sure".
- [ ] With Redis down: jobs run inline; health says `inline`; screen still works.
- [ ] With Redis up: job queues and the UI polls; no duplicate suggestion.

---

## 6. Security and privacy gate

| ID | Check | Evidence |
|---|---|---|
| SEC-01 | CSP is present and enforced (not only report-only). | `curl -sI` shows `Content-Security-Policy`; no `unsafe-inline`/`unsafe-eval` in production. |
| SEC-02 | HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors` set. | Header dump attached. |
| SEC-03 | Login rate-limited and lockout/backoff documented. | Load test: 20 bad logins → 429/backoff. |
| SEC-04 | Token not readable by JavaScript. | Cookie is `HttpOnly; Secure; SameSite=Lax/Strict`. |
| SEC-05 | RLS boot assertion. | API refuses to start if `current_user` is owner/superuser or `rolbypassrls`. |
| SEC-06 | Block isolation test passes. | `pnpm test` block isolation case. |
| SEC-07 | Role escalation tests pass. | Direct API calls with wrong role return 403. |
| SEC-08 | No PII in logs. | Grep logs for applicant names, phone, bank, IFSC; none. |
| SEC-09 | No PII in model payload. | `ai_suggestions.input_redacted` contains no bank/IFSC/phone/Aadhaar/EPIC. |
| SEC-10 | No secrets in client bundle. | `grep -R "LLM_API_KEY\|JWT_SECRET\|DATABASE" .next/static` returns nothing. |
| SEC-11 | CORS only allows the configured origins. | `curl -H "Origin: https://evil.example"` has no allow-origin. |
| SEC-12 | Request body limits and timeouts. | Oversized JSON returns 413/400, not a crash. |
| SEC-13 | Dependency audit reviewed. | `pnpm audit` output triaged; no critical unfixed. |
| SEC-14 | Backup contains encrypted data at rest. | Hosting provider evidence. |
| SEC-15 | Real-data prerequisites. | DPIA, retention, deletion, access review, incident contact — or explicit "demo only". |

---

## 7. Performance gate

The full plan is in [LCP_CSP_100_LIGHTHOUSE.md](LCP_CSP_100_LIGHTHOUSE.md). The gate is:

| Metric | Target (mobile, simulated 4G) | Blocking? |
|---|---|---|
| Lighthouse Performance | 100 | Pilot |
| Lighthouse Accessibility | 100 | Pilot |
| Lighthouse Best Practices | 100 | Pilot |
| Lighthouse SEO | 100 | Pilot |
| LCP | ≤ 1.2 s lab; ≤ 2.5 s field p75 | Pilot |
| CLS | 0.00 lab; ≤ 0.1 field p75 | Pilot |
| TBT | ≤ 50 ms lab | Pilot |
| INP | ≤ 200 ms field p75 | Production |
| JS transferred (first load) | ≤ 120 KB gzip for login; ≤ 180 KB for overview | Pilot |
| Font transferred | ≤ 120 KB for the Bangla variable font (current build: ~105 KB Bengali + ~13 KB Latin) | Pilot |
| TTFB (India) | ≤ 200 ms p75 | Pilot |

Run three times, take the median, cold cache, no extensions, mobile preset. Attach the
HTML report and the JSON. Do not tune to a single lucky run.

---

## 8. Operations gate

| ID | Check | Evidence |
|---|---|---|
| OPS-01 | Production env has a real `JWT_SECRET` (≥32 chars, not a sample). | Secret manager entry, not a screenshot of the value. |
| OPS-02 | `DATABASE_URL` uses `rupashree_app`, not the owner. | `SELECT current_user, rolbypassrls` output. |
| OPS-03 | `DATABASE_ADMIN_URL` is only on migration/seed/job runner. | Deploy config review. |
| OPS-04 | `WEB_ORIGIN` matches the real web origin, including scheme. | Browser network tab: CORS succeeds. |
| OPS-05 | `NEXT_PUBLIC_API_URL` baked at build time. | Built HTML/JS contains the real API host. |
| OPS-06 | Migrations applied to a staging copy first. | Staging run log. |
| OPS-07 | Seed run once, not on boot. | Deploy history. |
| OPS-08 | Backup taken before release; restore tested. | `docs/release/OPS_RUNBOOK.md` backup/restore steps; restore log with the row-count diff. A runbook without a performed drill is not evidence. |
| OPS-09 | Health/readiness monitored; alert route exists. | `/health` (liveness) and `/ready` (DB check) in the monitor; thresholds in `docs/release/OPS_RUNBOOK.md` wired to the on-call route. |
| OPS-10 | Rollback image/tag exists. | Previous image digest in the release ticket; forward-only migration and snapshot rule in `docs/release/OPS_RUNBOOK.md`. |
| OPS-11 | No real data in the demo. | Data audit: names are seed names; no Aadhaar/EPIC/full account. |
| OPS-12 | TLS and HSTS. | `curl -I https://...` and SSL Labs. |
| OPS-13 | Rate limits at the edge (optional but recommended). | WAF/edge config. |
| OPS-14 | Logs retained and access-controlled. | Log platform config. |
| OPS-15 | Incident contact and escalation known. | On-call rota or named person. |

---

## 9. Go/no-go decision matrix

| Situation | Decision |
|---|---|
| Any P0 open | **No-go** |
| More than 2 P1 open for pilot | **No-go** |
| P1 open with a written, dated mitigation and owner | **Conditional go** |
| Lighthouse < 90 on the release URL | **No-go for pilot** |
| Block isolation test failing | **No-go** |
| RLS running as owner | **No-go** |
| No backup restore evidence | **No-go for pilot** |
| Demo only, fake data, P0s documented on the page | **Go for demo** |
| Real applicant data requested | **No-go** until DPIA/retention/access review/incident process exist |

---

## 10. Sign-off

Copy this table into the release ticket. A row is not signed until the evidence link is
present.

| Role | Name | Decision (Go / Conditional / No-go) | Evidence link | Date (IST) |
|---|---|---|---|---|
| Domain reviewer |  |  |  |  |
| Application reviewer |  |  |  |  |
| API reviewer |  |  |  |  |
| Data/security reviewer |  |  |  |  |
| Performance reviewer |  |  |  |  |
| Ops reviewer |  |  |  |  |
| QA lead |  |  |  |  |
| Release owner |  |  |  |  |

---

## 11. Rollback plan

Write this before deploy, not after.

1. **Keep the previous image digest.** Deploy by digest, not `latest`.
2. **Migrations are forward-only in this repo.** Before applying, take a snapshot. If a
   migration is bad, restore the snapshot; do not hand-edit production tables.
3. **Seed is not part of rollback.** Never re-seed to "fix" production; it deletes the
   record.
4. **Feature flag the risky parts.** `AI_ENABLED=false` is a safe rollback for model
   issues. `REDIS_URL` unset is a safe rollback to inline jobs.
5. **Rollback triggers:** 5xx rate > 1% for 5 minutes, login failure > 20% for 5 minutes,
   block isolation alert, append-only trigger firing unexpectedly, or a P0 security
   report.
6. **Post-rollback:** preserve logs, write an incident note, and add a regression test
   before re-deploying.

---

## 12. Post-release watch (first 24 hours / 7 days)

| Signal | Where | Threshold |
|---|---|---|
| API 5xx rate | Logs/monitor | > 1% for 5 min |
| Login failures | Logs | > 20% for 5 min |
| p95 latency `/applications` | APM | > 1 s |
| Model fallback rate | `ai_suggestions.guard_result` | Sudden jump to `FALLBACK` |
| Suggestion edit rate | `ai_suggestions.outcome` | A draft kind mostly `EDITED`/`IGNORED` |
| Stuck `PENDING` suggestions | `ai_suggestions` | Older than 5 min |
| DB connections | Postgres | Near pool max |
| Redis errors | Worker logs | Repeated reconnect |
| CSP violations | Report endpoint | New blocked origin/script |
| Outbox drops | Client logs (if added) | Any unexpected drop |

---

## 13. Known accepted risks for the demo

These are acceptable **only** because the data is fictional and the URL is private. They
must be re-reviewed for a pilot.

- Public seeded passwords in the README.
- 12-hour JWT in an `HttpOnly` cookie; there is no refresh or server-side revocation yet.
- Login throttling is in-memory and per API instance; no MFA.
- CSP is enforced with a per-request nonce; a prerendered page would serve nonce-less
  scripts, so the root layout is `force-dynamic`.
- The list API accepts `limit`/`offset`; UI load-more and a 5,000-row load test are open.
- No backup/restore drill has been run on a hosted copy; the runbook and row-count check
  exist in `docs/release/OPS_RUNBOOK.md`.
- No retention/deletion policy.
- No grievance flow; reversed rejections cannot be counted.
- No real IFMS integration; payment is a state marker.
- No SMS/photo/voice; observations are typed text.

---

## 14. Copy-paste release checklist

```markdown
## Release: <version> / <commit>

### Gate class
- [ ] Demo
- [ ] Pilot
- [ ] Production

### Automated
- [ ] pnpm install --frozen-lockfile
- [ ] pnpm --filter @rupashree/shared build
- [ ] pnpm lint
- [ ] pnpm typecheck
- [ ] pnpm build
- [ ] pnpm db:migrate (disposable DB)
- [ ] pnpm db:seed (disposable DB)
- [ ] pnpm test (disposable DB)
- [ ] pnpm test:e2e (disposable DB + build)
- [ ] CI green on this commit

### Manual
- [ ] Happy path (receiver → enquiry → BDO → payment)
- [ ] Return / override / reject / send-back
- [ ] Block isolation
- [ ] Enquiry officer assignment isolation
- [ ] Expired token + outbox
- [ ] Double submit / idempotency
- [ ] Model off / model on / bad model
- [ ] Redis down / Redis up
- [ ] 390×844 and 320px
- [ ] Keyboard-only journey

### Security
- [ ] CSP enforced
- [ ] Security headers present
- [ ] Login rate limit
- [ ] Token in HttpOnly cookie
- [ ] RLS boot assertion
- [ ] No PII in logs
- [ ] No PII in model payload
- [ ] No secrets in client bundle
- [ ] CORS allow-list
- [ ] Dependency audit triaged

### Performance
- [ ] Lighthouse mobile 100/100/100/100
- [ ] LCP ≤ 1.2 s lab
- [ ] CLS 0.00
- [ ] TBT ≤ 50 ms
- [ ] JS/font budgets
- [ ] Report attached

### Operations
- [ ] Real JWT secret
- [ ] App DB role is not owner
- [ ] WEB_ORIGIN correct
- [ ] NEXT_PUBLIC_API_URL baked
- [ ] Migrations on staging
- [ ] Backup + restore tested
- [ ] Monitoring + alert route
- [ ] Rollback digest
- [ ] Live URL replaces [LIVE_URL]
- [ ] No real data

### Sign-off
- [ ] Domain
- [ ] Frontend
- [ ] API
- [ ] Security/data
- [ ] Performance
- [ ] Ops
- [ ] QA
- [ ] Release owner
```
