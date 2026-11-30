# Copilot instructions

Read [`AGENTS.md`](../AGENTS.md) first. It is the source of truth for product scope,
security rules, engineering standards, commands, and the local harness.

Short version:

- Bangla-first worker copy; Bangla numerals for dates, counts, and rupees; Latin application
  numbers.
- The model suggests; a signed-in person with the right role decides. Never write model
  output into a decision field.
- Demo data only. No full account numbers, Aadhaar, EPIC, phone numbers, or secrets anywhere.
- History is append-only; RLS stays on; the app role is never the database owner.
- Validate with zod at the edge, authorize inside the handler, make writes transactional and
  idempotent, and keep the RSC payload narrow.
- Add loading, empty, error, and offline states. Design at 390×844, then scale.
- Run `pnpm verify` before finishing (`pnpm verify:full` for UI/build changes).
- Review against [`docs/release/REVIEW_AND_RELEASE_GATE.md`](../docs/release/REVIEW_AND_RELEASE_GATE.md).

Engineering sources and the rule-to-post mapping: [`docs/ENGINEERING_SOURCES.md`](../docs/ENGINEERING_SOURCES.md).
Local setup: [`docs/LOCAL_HARNESS.md`](../docs/LOCAL_HARNESS.md).
