# রূপশ্রী সহায়ক

**A Bangla-first workflow tool for the block staff who process Rupashree Prakalpa applications in rural West Bengal.**

- **Live:** https://rupashree-sahayak.vercel.app
- **Repo:** https://github.com/kabirdkng/rupashree-sahayak
- **API health:** https://kompact.app/rupashree-api/health

| Role | Username | Password |
|---|---|---|
| Receiving officer | `receiver` | `Receive#2026` |
| Enquiry officer (Extension Officer) | `enquiry` | `Enquiry#2026` |
| Sanctioning officer (BDO) | `bdo` | `Sanction#2026` |

`chakdaha` / `Chakdaha#2026` is a receiving officer in another block. Use it to see the isolation.

![Pending applications, sorted by the payment deadline](docs/screenshots/overview.png)

## The five-minute demo

1. Sign in as `receiver`. Open **মৌসুমী বিশ্বাস**, untick a paper, tap **খসড়া চাই**, then accept or return the file.
2. Accept it and assign it to the enquiry officer.
3. Sign in as `enquiry`. Open **ছবি রানী**, write a few lines of field notes, tap **নোট থেকে খসড়া বানান**, confirm every answer yourself, add five witnesses, and submit.
4. Sign in as `bdo`. Open **ফাতেমা খাতুন** and sanction it. Then open **রেবা মজুমদার** to see a flagged file: sanctioning it needs a written note, or reject it or send it back.
5. Open **ইতিহাস** and **হিসাব**.

The queue is sorted by the payment deadline, not by arrival. The model drafts language. The worker decides.

## Why this service

Rupashree gives ₹25,000 to a woman from a family earning up to ₹1.5 lakh a year, for her first marriage, paid into her own bank account. I picked it because it has a deadline the staff can miss: the application must arrive 30–60 days before the marriage, and the money must reach her account at least five days before it. If the file slips, the family may take the high-interest loan the scheme exists to prevent.

That deadline is felt by three people:

- **The applicant and her family.** Late money means the loan is taken. A badly written return slip means another unpaid trip to the block office.
- **The Extension Officer.** They do the home visit, talk to neighbours, collect five signatures, and fit Rupashree on top of other block work.
- **The receiving clerk and the BDO.** The clerk scrutinises and accepts or returns. The BDO signs many files and needs to see which ones are clean and which are not.

The state already runs the Rupashree Online 2.0 portal. This is not a replacement. It is the worker's side of the job: what is urgent today, the field enquiry itself, and a clean, explained file for the person who decides.

Sources: [scheme guidelines](https://www.govtschemes.in/sites/default/files/2022-11/Rupashree%20Prakalpa%20Scheme%20Guidelines%20%28English%29.pdf) · [Uttar Dinajpur district page](https://uttardinajpur.gov.in/rupashree-prakalpa/) · [Enquiry & Sanction Form](https://bdokhargram.in/uploads/forms/26062511144693.pdf)

## The workflow

```
RECEIVED → ACCEPTED → ENQUIRY → AWAITING_SANCTION → SANCTIONED → SENT_FOR_PAYMENT → PAID
    └→ RETURNED_TO_APPLICANT                    ├→ REJECTED
                                                └→ ENQUIRY (send back)
```

**1. Scrutiny.** The receiving officer sees the document checklist and the eligibility rules on one screen. Accept, or return with a reason. A file with no failed rule can still be returned for withdrawal, duplication, or another reason. If a hard rule fails, accepting needs a written explanation.

**2. Field enquiry.** The Extension Officer gets a mobile form shaped like the enquiry report: eight Yes / No / Not sure points, five witnesses, the GP secretary, notes, and a recommendation. “Not sure” cannot be submitted. A recommendation of yes with a No answer is refused. The draft survives a bad connection and a re-login, and a failed submit stays in an outbox with an idempotency key. Notes can be typed or dictated with the phone's Bangla speech recognition; it falls back cleanly when unavailable.

**3. Sanction.** The BDO sees a short summary, the rule-generated flags, the enquiry answers, and the witnesses. Sanction, reject with a Bangla letter, or send back to enquiry. Sanctioning a file the enquiry did not recommend, or one that fails a hard rule, needs a written note.

**4. Payment.** Money moves in IFMS, outside this tool. The BDO or receiving officer marks “sent for payment” and then “paid”, so deadline tracking still works.

Every action needs a signed-in person with the right role. The enquiry officer only sees assigned files; other blocks are invisible. The history is append-only: who did what, when, from which step to which, with notes, letters, and draft outcomes.

## Where AI helps

| Step | What it drafts | Why it helps |
|---|---|---|
| Scrutiny | The Bangla return slip | This is where a family loses a second trip. |
| Enquiry | Notes → the checklist | The slow part is turning a visit into a structured report. |
| Sanction | A short case summary and the rejection letter | The BDO signs many files and needs the risky ones on top. |

The model only writes language. Age, income, the 30–60 day window, the five witnesses, and the payment deadline are plain functions — cheap, testable, and easy to explain.

**Guardrails**

- Every call is JSON checked with zod. A parse failure is discarded, not retried.
- Generated text must be Bengali (U+0980–U+09FF), with a short allow-list for terms like IFSC and BDO.
- An enquiry point marked Yes or No must quote a span that is actually in the officer's notes. Otherwise it drops to “not sure”; if every quote fails, the suggestion is discarded.
- If the model is off, slow, or fails a guard, the authored Bangla copy appears instead. The workflow never waits on the model.
- Full account numbers, Aadhaar, EPIC, phone, and voter numbers are redacted before the prompt. Names and village names are sent so the Bangla reads naturally.
- Suggestions live in `ai_suggestions`. There is no path from that table to an application state.

![Enquiry report with the AI checklist](docs/screenshots/enquiry.png)

## How I would measure it

The event log already measures the work. The **হিসাব** page shows, for the signed-in block:

- **Primary:** the share of paid cases where the money went at least five days before the marriage. That is the scheme's own rule and the thing the family feels.
- Median days for receipt → enquiry, enquiry → report, report → decision, sanction → payment.
- How many files sit at each step, and the age of the oldest.
- Return reasons and how often the BDO sends a file back.
- How many drafts the model produced, how many fell back, and how many the worker kept, edited, or ignored.

For a baseline I would take a month of the Rupashree Register and compare one block before and after. The plain parts should carry most of the gain: sorting by the real deadline, a form that refuses an incomplete enquiry, and a return slip written for the family. Those work with the model switched off.

## Bangla and field use

- Labels, errors, and generated text are in Bangla; fixed register words sit underneath in small type.
- Dates, day counts, and rupees use `bn-IN` numerals: ২৫,০০০ টাকা, ১২ দিন বাকি. Application numbers, IFSC, and phone numbers stay in Latin digits.
- Designed at 390×844. Body text 18px, buttons at least 48px, three large Yes / No / Not sure buttons, high contrast for sunlight.
- The enquiry form keeps a draft on the phone and retries a failed submit. It is not a full offline app; the page must have been opened once.

## Technical decisions

- **TypeScript, pnpm workspace.** `apps/web`, `apps/api`, `packages/shared`. The state machine, eligibility rules, Bangla copy, and zod guards live once in `packages/shared`.
- **NestJS + Postgres.** Decision writes happen in one transaction with the event. The API connects as `rupashree_app`; RLS hides other blocks and unassigned files.
- **Next.js App Router.** Server-rendered shell, small client leaves for the enquiry form and local draft.
- **Append-only history.** `application_events`, `enquiry_reports`, and `decisions` have no UPDATE/DELETE grant for the app role, and a trigger blocks them for everyone.
- **Redis and BullMQ, optional.** Model jobs retry in a worker when Redis is present; otherwise they run inside the API process.
- **One OpenAI-compatible client.** `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Empty key or `AI_ENABLED=false` means authored Bangla.

The live demo runs the Next.js app on Vercel, the API container from the root `Dockerfile` on a DigitalOcean droplet, and Postgres on Neon. `apps/web/vercel.json` is the web build gate.

## Run it locally

Node 20+, pnpm 9+, and Docker (Postgres 16 and Redis 7; Redis is optional).

```bash
git clone https://github.com/kabirdkng/rupashree-sahayak.git
cd rupashree-sahayak
pnpm install
cp .env.example .env
pnpm run doctor      # checks env, ports, Postgres, migrations, RLS
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

The web app is on port 3000 and the API on 4000 by default. Set `JWT_SECRET`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, and the two database URLs in `.env`; the example file lists every value. `pnpm run doctor` is read-only and tells you what is missing. `pnpm dev` starts the containers if needed, but never migrates or seeds on its own.

Production requires `JWT_SECRET` of 32+ characters, `APP_DB_PASSWORD`, and one or more HTTPS `WEB_ORIGIN` values.

```bash
pnpm verify      # lint + typecheck + 104 shared tests + 59 API tests
pnpm test:e2e    # production build + mobile Bangla journey
```

All seed data is fictional. The demo stores only the last four digits of a bank account, and those digits are not sent to the model.

## What I would do next

- Spend a day with an Extension Officer at Haringhata and check the caseload, the paper-versus-phone habits, and the signal.
- Push accepted and sanctioned files into the official Rupashree system instead of re-keying.
- Add SMS on return or rejection, using the same Bangla slip, and a grievance flag so reversed rejections are counted.
