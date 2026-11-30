# রূপশ্রী সহায়ক (Rupashree Sahayak)

A Bangla-first workflow tool for the block-level staff who process **Rupashree Prakalpa** applications in rural West Bengal: the receiving clerk at the BDO office, the Extension Officer who does the field enquiry, and the BDO who sanctions.

Built by Kabir Hossain for the Kenpath Technologies take-home (Full Stack AI Engineer).

- **Live app:** https://rupashree-sahayak.vercel.app
- **Repo:** https://github.com/kabirdkng/rupashree-sahayak
- **Live API health:** https://kompact.app/rupashree-api/health (the browser calls it through the web origin's `/api` proxy)
- **Test logins** (seeded, fake data only, Haringhata block):

  | Role | Username | Password |
  |---|---|---|
  | Receiving officer (BDO office) | `receiver` | `Receive#2026` |
  | Enquiry officer (Extension Officer) | `enquiry` | `Enquiry#2026` |
  | Sanctioning officer (BDO) | `bdo` | `Sanction#2026` |

  A fourth user, `chakdaha` / `Chakdaha#2026`, is a receiving officer in Chakdaha block. That account exists so the isolation test has something to bump into. It is not one of the three working logins.

- **Screenshots:** [overview](docs/screenshots/overview.png) · [enquiry, with the suggestion](docs/screenshots/enquiry.png) · [BDO decision](docs/screenshots/sanction.png) · [history](docs/screenshots/history.png)

### The five-minute test path

1. Sign in as `receiver`. The home screen is the pending queue, sorted by the payment deadline (marriage date minus five days). Open **মৌসুমী বিশ্বাস**.
2. Untick one document so a hard check fails. Tap **খসড়া চাই** to draft the Bangla return slip, edit it, then **আবেদন গ্রহণ করুন** (with a written reason) or **ফেরত দিন**.
3. On an accepted file, choose the enquiry officer and tap **এনকোয়ারিতে পাঠান**.
4. Sign out and sign in as `enquiry`. Open **ছবি রানী**, type a few lines of field notes, tap **নোট থেকে খসড়া বানান**, confirm every Yes/No yourself, fill five witnesses, and submit.
5. Sign in as `bdo`. Open **ফাতেমা খাতুন**, ask for a shorter summary, and **অনুমোদন করুন**. Then open **রেবা মজুমদার** to see a flagged file: sanctioning it needs a written note, or **নামঞ্জুর করুন** / **এনকোয়ারিতে ফেরত** use the same controls. The flags are rule output, not model output.
6. Open **ইতিহাস** on the file and **হিসাব** in the header: append-only timeline, on-time payment rate, step medians, backlog, and AI keep/edit/ignore counts.

The AI buttons use the hosted model key. If the model is off, times out, or fails a guard, the authored Bangla copy appears instead and the same buttons still work.

### How this maps to the assignment

| What was asked | Where it is answered |
|---|---|
| A service I know, and how it runs on the ground | §1 and §2: Rupashree Prakalpa, sourced from the scheme guidelines and the Enquiry & Sanction Form |
| An overview of pending work, attention first | §3: the queue is sorted by the real payment deadline, not arrival date |
| Move each application through at least three steps | §3: scrutiny → field enquiry → sanction → payment; nine states with explicit transitions |
| AI help at each step, worker decides | §4: return slip, enquiry checklist, case summary and rejection letter |
| Approve, reject or return, final call with the worker | §3: decision endpoints, role checks, and no write path from `ai_suggestions` to a state |
| A clear history | §3: append-only timeline with notes, letters, and draft outcomes |
| How impact would be measured | §5: on-time payment share first, plus step medians, backlog, returns, and draft keep/edit/ignore |
| Design in the local language | §6: Bangla-first, Bangla numerals, mobile at 390×844, 48px targets |
| Main technical decisions | §7 |
| How to run it locally | §8 and [DEPLOY.md](DEPLOY.md) |

**What is in this version, and what is not.** A worker can see the queue, move a file through scrutiny, field enquiry, and sanction, and read the history. The four writing tasks (return slip, enquiry checklist, case summary and rejection letter) ask a model when a key is set, and show hand-written Bangla when it is not. The app is usable with no key at all. There is a small metrics page. There is no voice note, no photo upload, no SMS, and no payment into a bank. The enquiry form keeps a draft on the phone and will retry a submit that failed because the network dropped. It is not a full offline app: the page has to have been opened once. Deploy notes are in [DEPLOY.md](DEPLOY.md).

## 1. The problem I picked, and who it affects

I live in Haringhata, Nadia district. Rupashree is the state scheme most families around here know by name: a one-time grant of **₹25,000** to a woman from a family earning up to ₹1.5 lakh a year, for her first marriage, paid straight into her own bank account ([Uttar Dinajpur district page](https://uttardinajpur.gov.in/rupashree-prakalpa/); [scheme guidelines](https://www.govtschemes.in/sites/default/files/2022-11/Rupashree%20Prakalpa%20Scheme%20Guidelines%20%28English%29.pdf)). The point of the scheme is to stop poor families from borrowing at very high interest to pay for a wedding.

I picked it over Krishak Bandhu or caste certificates for one reason: **it has a hard deadline that the staff can miss.**

- The application has to be submitted **not less than 30 and not more than 60 days** before the marriage date.
- The money has to be transferred **at least five days before** that date.

So every application has a clock on it. In that window the block has to receive and scrutinise it, send an officer to the village, get the report back, sanction it, and pay it. If anything slips, the family may end up taking the loan anyway, which is exactly what the scheme exists to prevent.

**Who it affects:**

- **The applicant and her family.** Late money means the loan gets taken. A badly written return slip means another trip to the block office, often unpaid daily-wage time.
- **The Extension Officer (my main user).** In rural areas, the guidelines make the BDO's Extension Officer the Enquiry Officer. They visit the home together with the Gram Panchayat Executive Assistant or Secretary, talk to neighbours, and collect signatures from five people. Rupashree enquiries sit on top of their other block work.
- **The receiving clerk and the BDO.** The clerk does primary scrutiny and accept or return. The BDO signs off on many cases at once and needs to see quickly which ones are clean and which are not.

**What already exists, honestly:** the state runs the Rupashree Online 2.0 portal, and data entry for applicants is now done through an official mobile app ([portal login page](https://wbrupashree.gov.in/admin/Login/)). I am not trying to replace that. This is the worker's side of the job: what is urgent today, the field enquiry itself, and a clean, explained file for the person who decides. In a real rollout it would push into the official system rather than sit next to it. I have not seen the inside of the official portal, so I do not know how much of this it already does. That is the first thing I would ask a block official.

## 2. How it works on the ground (sourced)

This comes from the scheme's operational guidelines (section 2.1) and the Enquiry & Sanction Form that block offices use.

| # | Real step | Who | What happens | Source |
|---|---|---|---|---|
| 1 | Receipt and primary scrutiny | Receiving officer, BDO office | Gives an application number (running serial / financial year; at least three digits) in the Rupashree Register. Checks that every field is filled and every document is signed and attached. Marks it **Accepted** (acknowledgement slip) or **Returned** (reasons written on the slip, papers handed back). | Guidelines 2.1.2 |
| 2 | Field enquiry | Extension Officer + GP Executive Assistant/Secretary (rural) | Joint home visit. They ask about the proposed marriage and talk to neighbours, collecting signatures from five people who support or disprove the claim. They fill the Enquiry Report: unmarried, first marriage, 18+, income ≤ ₹1.5 lakh, resident of WB, marriage on or about the stated date, plus electoral-roll details, then a "Recommended for sanction: Yes/No". | Guidelines 2.1.3; [Enquiry & Sanction Form (BDO Khargram)](https://bdokhargram.in/uploads/forms/26062511144693.pdf) |
| 3 | Sanction or rejection | BDO (sanctioning officer) | Sanctions every successfully verified application. Rejects any with a negative report or that is ineligible. A rejected applicant must be informed. | Guidelines 2.1.4 |
| 4 | Payment | Drawing & Disbursing Officer | Transfers the grant through IFMS, subject to funds, at least 5 days before the marriage. | Guidelines 2.1.5 |

The eligibility rules I check against are from the guidelines (1.3). She is 18 or older, unmarried, and this is her first marriage. She was born in West Bengal, or has lived here for 5 years, or her parents are permanent residents. Family income is at most ₹1.5 lakh a year. The groom is 21 or older. The bank account is in her sole name, and the IFSC is in the correct 11-character format. The app does not check NEFT participation.

**Assumptions, so nobody mistakes them for facts:**

- The electoral-roll question comes from the enquiry form posted on one block's site (Khargram, Murshidabad). I am assuming the same version is in use statewide. I left the "sub-judice at a Tribunal" line off the checklist, because I have only seen it on that one form.
- I am assuming connectivity in the field is patchy, so enquiries are often written up on paper and typed in later. I have not measured this.
- I do not know the typical per-officer caseload. The seed data is made up and labelled as such. The gram panchayat names (হরিণঘাটা-১, বিরোহী-১, কাস্তোডাঙ্গা-১, নগরউখড়া-১) are real panchayats in the block. The women are not.
- Payment (step 4) happens in IFMS, outside this tool. The BDO or the receiving officer can mark "sent for payment" and then "paid", so the deadline tracking still works. Nothing here moves money.

## 3. What the app does

### A "what needs attention first" list

The home screen is a Bangla list sorted by **days left before the payment deadline** (marriage date minus 5 days), not by the day the file arrived. Open files come first. Each card shows the applicant, the gram panchayat and village, the current step, how many days are left (red at 7 or under, amber at 14 or under), why it is sitting there ("এনকোয়ারি রিপোর্ট বাকি", "সাক্ষী ৫ জনের কম", and so on), and how long it has been on this step.

Filters: my work, open files, overdue, returned, and one gram panchayat. The ordering is plain date arithmetic. **No model is involved.** A sort key that a worker cannot explain is worse than useless. Dates, day counts, and rupee amounts use Bangla numerals. The application number stays in Latin digits, because that number is copied into the official portal.

### The workflow

```
 RECEIVED ──scrutiny──▶ ACCEPTED ──assign──▶ ENQUIRY ──report──▶ AWAITING_SANCTION ──▶ SANCTIONED ──▶ SENT_FOR_PAYMENT ──▶ PAID
     │                                         │                       │
     └──▶ RETURNED_TO_APPLICANT                 └──▶ (recommend No)     ├──▶ REJECTED
          (reasons on the slip)                                         └──▶ ENQUIRY again (BDO asks for a re-check)
```

1. **Scrutiny (receiving officer).** The checklist and the eligibility rules are on one screen. The officer chooses **Accept** or **Return**. A return needs at least one reason, and the slip is edited before it is issued. If a hard rule fails (age, income, the 30–60 day window, a missing paper), Accept asks the officer to write why they are taking it anyway. The system will not take it quietly. A file with no failed rule can still be returned: the clerk picks withdrawn, duplicate, or another reason, and edits the slip.
2. **Field enquiry (Extension Officer).** A mobile form in the shape of the enquiry report: each point is Yes / No / Not sure, five witnesses, what the officer saw and heard, the GP secretary's name, and Recommend yes or no. The notes box has a **মাইক দিয়ে বলুন** button: Chrome/Android's Bangla speech recognition appends the officer's spoken words to the note, with a permission/unsupported fallback and no audio stored by the app. "Not sure" cannot be submitted. Recommending yes while any answer is No is refused. The draft is saved on the device as they type, and a failed submit sits in an outbox with a client idempotency key, so a retry on a bad connection does not create a second report.
3. **Sanction (BDO).** One screen: a short summary, the flags, the enquiry answers, and the witnesses. The BDO chooses **Sanction**, **Reject** (a reason, and a Bangla letter they can edit), or **Send back to enquiry** (what to re-check). Sanctioning a file that the enquiry did not recommend, or that fails a hard rule, needs a written note.

A returned file stays returned. The guidelines treat a fresh submission as a new receipt, so the clerk registers it again and it gets a new number.

Every action needs a signed-in person with the right role. Nothing moves a file by itself. The enquiry officer only sees files assigned to them. The clerk and the BDO see the whole block.

### History

A timeline in Bangla: who did what, when, from which step to which, with their note and any letter. Model drafts show up on the same timeline, marked as drafts, including whether the worker kept, edited, or ignored them. `application_events` has no UPDATE or DELETE grant for the app login, and a trigger rejects those statements for every role, including the table owner. The owner can still TRUNCATE the table, which is how the seed starts over. Enquiry reports and decisions are insert-only in the same way.

## 4. Where a model helps, and why only there

Rule of the app: **the model suggests, the worker decides.** Anything mechanical is a function, not a model call: age from the date of birth, the 30–60 day window, income at or under ₹1.5 lakh, five witnesses, days to the deadline. Those are cheap, testable, and easy to explain. The model is only used where the input is messy language.

| Step | What it drafts | Why that helps | What the worker sees |
|---|---|---|---|
| Scrutiny | The Bangla return slip, from the failed checks. | This is where a family loses a second trip. Clerks write in a hurry, and official shorthand is hard to read. | An editable box. The hand-written slip is one tap away, and it is what shows when there is no model. |
| Enquiry | Turns the officer's notes into the checklist. Each Yes or No has to quote a span that is actually in the notes. A point with no quote stays "not sure". | Notes to a structured report is the slow part, and it is where a contradiction gets missed. | The officer still taps Yes or No. Nothing is submitted on the model's say-so. |
| Sanction | A short case summary, plus the rejection letter. | The BDO signs many files. A short honest summary puts the risky ones on top. | The flags are computed by the rules, not by the model. The summary is a read-only draft you can ask to regenerate; the rejection letter is editable. The full file stays on the screen. |

The flags (income close to the ceiling, fewer than five witnesses, a No in the enquiry, the payment deadline) are always the rule output. I do not ask the model to invent flags. It only drafts sentences.

### Guardrails

1. **Schema.** Every call is asked for JSON and checked with zod. If it does not parse, it is thrown away.
2. **Script.** Text for people has to be Bengali (U+0980–U+09FF), apart from digits, punctuation, the danda, and a short allow-list (`IFSC`, `NEFT`, `BDO`, `GP`, `EPIC`, `MICR`). Devanagari and an English sentence fail the check. There is a length cap.
3. **Evidence.** An enquiry point the model marks Yes or No must quote a span that is in the notes, after whitespace is folded. If the quote is not there, that point drops to "not sure". If every quote fails, the whole suggestion is discarded.
4. **Hand-written fallback.** If the model is off, errors, times out, or trips a guard, the worker gets the authored Bangla (return reasons, rejection letter, case summary) or a blank checklist. The workflow never waits on the model. With no API key, this is the path every time.
5. **Re-check on read.** A suggestion is stored with a hash of the redacted input and the prompt and rules versions. If the file or the rules changed, the old suggestion is not treated as current.
6. **No automatic decisions.** State changes go through the decision endpoints, which require a person and a role. Suggestions live in `ai_suggestions`. There is no path from that table to a new state. The tests check that a suggestion leaves the file where it was.
7. **No full identifiers in the prompt.** Names, village names, and the officer's notes are sent to the model; a full account number, Aadhaar, EPIC, phone number, or voter number is not. Every Unicode decimal digit is turned into an ASCII digit, and zero-width characters (U+200B, U+200C, U+200D, U+FEFF) are removed. A number is the longest run of digits joined by anything that is not a letter, including spaces, punctuation, brackets, danda, and line breaks (`\n`, `\r\n`, U+2028). A label in front (`UID`, `VID`, `Mob`, `Tel`, `Acc`, `SBI`) does not hide the digits. A run of 8 or more digits is removed, except when the whole run is a real date (`dd-mm-yyyy`, `dd/mm/yyyy`, `dd.mm.yyyy`, or `yyyy-mm-dd`), two of those dates separated by a space, or this app's application number `001/2026-27` (Bangla digits count: `০০১/২০২৬-২৭`). If the run splits cleanly on `, `, ` / `, a single space, or `(`, each piece is kept when it is one of those dates, an Indian-grouped amount of at most 9 digits (`25,000`, `1,20,000`, and the same in Bangla digits), a year from 1900 to 2100, a financial year such as `2025-26`, a 6-digit pin, or a time such as `10:30`. A pin sitting next to another pin, a year, or a time is removed. The other pieces are removed. A 10-to-18-digit run whose only separators are spaces is always removed, and so is a comma grouping that is not an Indian amount, such as `1234,5678,9012`. Separately, a voter number is three Latin letters, with spaces or line breaks allowed between the letters and the digits, then seven digits, in any case (`wbx1234567`, `W B X 1234567`, `WBX` then a line break then `1234567`). The same function is the last check before anything is sent. Swapping letters for digits (`O` for `0`, `l` for `1`) is not attempted; that is a known limit. An identity number deliberately written as dates, amounts, pin codes, or years can get through; that is a known limit. The demo does not store a full account number, an Aadhaar, or an EPIC.

Set `AI_ENABLED=false`, or leave `LLM_API_KEY` empty, and every one of these screens still works.

## 5. How I would measure impact

The numbers come from the event log, so the tool measures itself from the first day. The হিসাব page shows them for the signed-in block. For a baseline I would ask the block for a month of the Rupashree Register (receipt, enquiry, sanction, and disbursement dates, Appendix II of the guidelines) and compare one block before and after.

**Primary:** the share of paid cases where the money went **at least 5 days before the marriage**. That is the scheme's own rule, and it is the thing the family actually feels.

**Also on the page:**

- Median days for receipt → enquiry, enquiry → report, report → decision, sanction → sent for payment.
- How many files sit at each step, and how old the oldest is.
- Return reasons at scrutiny.
- How often the BDO sends a file back to enquiry.
- For the drafts that carry an outcome (return slip, enquiry checklist, rejection letter): how many the model produced, how many fell back to the hand-written copy, and how many the worker kept, edited, or ignored. A high edit rate on one kind of draft means that prompt is wrong.

**Not on the page yet, and I would want it:** rejections later reversed on a grievance. That number must not go up. There is no grievance flow in this version, so I cannot count it.

**Why I think the plain parts matter more than the model.** Sorting by the real deadline puts the urgent files on top. The enquiry form will not submit with fewer than five witnesses or with a "not sure" left open. A return slip in ordinary Bangla is easier for a family to act on than a one-word reason code. If the model is switched off, those three still work. The model is there to make notes-into-a-report faster, and every tick it suggests can be checked against a sentence the officer actually wrote.

## 6. Bangla

- Labels, statuses, errors, and generated text are in Bangla. Where the paper form uses a fixed English word, it sits underneath in small type (অনুমোদন / Sanction) so it matches the register.
- The slips are written for the family, in the kind of Bangla people speak in Nadia, not Sanskritised office prose.
- Dates, days left, and amounts use `Intl` with `bn-IN`, so they come out as ২৫,০০০ টাকা and ১২ দিন বাকি. Times are 24-hour, also in Bangla digits, so the history does not say "PM".
- Application numbers, IFSC, the last four digits of an account, and phone numbers stay in Latin digits. They get copied into the portal and the bank, and mixing scripts there causes mistakes.
- Noto Sans Bengali, 18px body, buttons at least 48px tall. The enquiry answers are three big buttons on a row. Text is near-black on a warm paper background, meant to be readable in sun.

## 7. Technical decisions

| Decision | Why |
|---|---|
| TypeScript, pnpm workspace (`apps/api`, `apps/web`, `packages/shared`) | One language. The state machine, the eligibility rules, the Bangla copy, and the zod guards are in `packages/shared`, and both the API and the UI import them. |
| NestJS | Role checks, one module per area, and the decision writes happen in a single transaction with the event. |
| Next.js (App Router) | The enquiry form is a client page with a local draft. The shell is installable enough to add a manifest; I did not pretend it works with the radio off. |
| Postgres, with row-level security | The API connects as `rupashree_app` and sets `app.user_id`, `app.block_id`, and `app.role` for the transaction. Extension officers only see files assigned to them. Other blocks are invisible, not merely filtered in a controller. Migrations, seed, and the job runner use the table owner, who bypasses RLS. If those two URLs are the same person, the isolation is not real, and the README of a deployment should not claim it is. |
| Explicit transitions, append-only `application_events` | Allowed moves are one table in `packages/shared`, with a test for every allowed pair and every forbidden one. History is the log. |
| Redis and BullMQ, but optional | Model calls are slow and they fail. When `REDIS_URL` connects, a worker retries with backoff. When Redis is missing or down, the same job runs in the API process. The screen does not wait on a model call. With the fallbacks, the answer is ready in that same request. |
| One OpenAI-compatible client | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Empty key or `AI_ENABLED=false` means the authored copy. |
| Rules for eligibility and deadlines | Testable and free. The model only writes language. |

Out of scope, on purpose: municipal and corporation flows, the real IFMS payment, photo or OCR upload, SMS, grievance handling, and voice notes. The observations field is typed text.

### Data

```
blocks, gram_panchayats, users
applications          state, version, documents, enquiry_draft, bank_last4, ifsc
enquiry_reports       answers, witnesses, recommend, client_idempotency_key UNIQUE, insert-only
decisions             action, reasons, letter, decided_by NOT NULL, insert-only
application_events    insert-only (owner can still TRUNCATE)
ai_suggestions        input hash, redacted input, prompt version, guard result, outcome
```

## 8. Run it locally

Node 20 or newer, pnpm 9 or newer, and Docker (Postgres 16 and Redis 7). Redis is optional.

```bash
git clone https://github.com/kabirdkng/rupashree-sahayak.git
cd rupashree-sahayak
pnpm install
cp .env.example .env
pnpm run doctor          # checks env, ports, Postgres, Redis, migrations, RLS
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`pnpm run doctor` is read-only and tells you exactly what is missing before you start. `pnpm dev` starts Postgres and Redis if they are not running, builds `@rupashree/shared` once, then runs the shared watcher, the API, and the web app. It does not migrate or seed on its own. Ports come from `.env` (`WEB_PORT`, `API_PORT`, `POSTGRES_PORT`, `REDIS_PORT`).

The API is on port 4000 and the web app on port 3000 by default. `pnpm db:migrate` and `pnpm db:seed` build `@rupashree/shared` first, so a clean checkout does not need a separate build before them.

If you do not want Docker, create a Postgres 16 database and a superuser yourself. Put that password in `POSTGRES_PASSWORD` and in `DATABASE_ADMIN_URL`. Pick a different password for `APP_DB_PASSWORD` and use it in `DATABASE_URL`. Migrate creates the `rupashree_app` login with `APP_DB_PASSWORD` when that variable is set. It does not invent a password, and it does not change an existing login when the variable is absent. Skip `REDIS_URL` if you have no Redis.

`.env`:

```
POSTGRES_PORT=5432
REDIS_PORT=6379
POSTGRES_PASSWORD=<password for the postgres superuser>
APP_DB_PASSWORD=<password for rupashree_app>
DATABASE_URL=postgres://rupashree_app:<app password>@localhost:5432/rupashree
DATABASE_ADMIN_URL=postgres://rupashree:<postgres password>@localhost:5432/rupashree
REDIS_URL=redis://localhost:6379
JWT_SECRET=<at least 32 random characters>
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
AI_ENABLED=true
WEB_PORT=3000
API_PORT=4000
WEB_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:4000
```

If a default host port is taken, change `POSTGRES_PORT`/`REDIS_PORT` and update the two database URLs, or change `WEB_PORT`/`API_PORT` and the matching URLs. `pnpm run doctor` reports mismatches before you start.

`NEXT_PUBLIC_API_URL` is read when the web app is built. For `pnpm dev`, the Next config loads the root `.env`.

In production the API exits on startup unless `JWT_SECRET` is at least 32 characters and is not a sample (`change-me`, `change-me-to-a-long-random-string`, or `put-a-long-random-string-here`). Production also requires `APP_DB_PASSWORD` and one or more exact HTTPS `WEB_ORIGIN` values; HTTP origins and `*` are refused. Docker Compose reads `POSTGRES_PASSWORD` and `APP_DB_PASSWORD` from the environment and does not fill them in. The local Compose file sets `NODE_ENV=development` so the localhost HTTP origin remains valid.

Tests:

```bash
pnpm verify        # lint + typecheck + tests
pnpm test          # rules, guards, and the API workflow
pnpm build         # required before the UI test
pnpm test:e2e      # one mobile, Bangla pass through the UI
```

`pnpm verify:full` adds the production build and the UI test. `pnpm run doctor` first if a command cannot reach the database.

`pnpm test` needs the database from the steps above. It wipes that database and loads the seed again, then adds its own files, so do not run it against a database you want to keep. It covers the state machine (every allowed and forbidden transition, including the wrong role), eligibility and the deadline rules, the Bangla script guard and the evidence check (including Devanagari, an English sentence, and a quote that is not in the notes), and an API pass through return, reject, and sanction, plus block isolation, the append-only history, and a suggestion that does not contain the bank number and does not change the state.

The UI test logs in as all three people, on a 390×844 viewport, and takes a file from receipt to sanction. It also checks that an application number on the page is still in Latin digits. It does not overwrite `docs/screenshots` unless you set `SAVE_SCREENSHOTS=1`. A second UI test checks that an expired login keeps a queued enquiry and sends it after the same person signs in again.

All seed data is fictional. No real applicant data is used.

## 9. What I would do next

- Sit with an Extension Officer at Haringhata block for a day and check the assumptions: caseload, paper versus phone, and whether the signal is actually as bad as I think.
- Push accepted and sanctioned files into the official Rupashree system instead of re-keying.
- The municipality and corporation enquiry paths.
- SMS to the applicant on return or rejection, using the same Bangla slip.
- A photo of each document, with field extraction as another "suggest, then confirm" step.
- A grievance flag, so a reversed rejection shows up in the metrics.

## Sources

- Rupashree Prakalpa Scheme Guidelines (English), Department of Women & Child Development and Social Welfare, Government of West Bengal: https://www.govtschemes.in/sites/default/files/2022-11/Rupashree%20Prakalpa%20Scheme%20Guidelines%20%28English%29.pdf
- Uttar Dinajpur district, Rupashree Prakalpa: https://uttardinajpur.gov.in/rupashree-prakalpa/
- Rupashree Online 2.0 login page: https://wbrupashree.gov.in/admin/Login/
- Rupashree FAQ: https://wbrupashree.gov.in/admin/searchapplicant_public/User_manual/faq_eng
- Enquiry & Sanction Form as posted by BDO Khargram: https://bdokhargram.in/uploads/forms/26062511144693.pdf
