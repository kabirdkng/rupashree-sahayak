# LLM features — inventory, sources, and rules

The app uses a model in four places, all "draft text, never decide". This document maps
each call site to the Chainweb Solutions AI posts, records what is already aligned, and
lists the gaps to close before a pilot. Product rules stay in [`AGENTS.md`](../AGENTS.md);
this file is the AI engineering reference.

## 1. What the model is asked to do

| Kind | Input (redacted) | Output contract | Guard | Fallback |
|---|---|---|---|---|
| `RETURN_SLIP` | Failed reason IDs as Bangla sentences | `{ paragraphs: string[] }` | Bangla script, length, no digits/identifiers | Authored Bangla slip |
| `ENQUIRY_STRUCTURE` | Officer notes + the fixed checklist | `{ points: [{ point, value, quote, noteBn }] }` | Every YES/NO must quote a span in the notes; otherwise `NOT_SURE`; all-quote failure discards | Blank checklist |
| `CASE_SUMMARY` | Applicant, GP/village, income, days left, witnesses, recommendation, rule flags | `{ summaryBn: string }` | Bangla script, no invented flags, no identifiers | Authored Bangla summary |
| `REJECTION_LETTER` | Applicant, application no, block, officer's reason | `{ letterBn: string }` | Bangla script, reason kept, no invented facts | Authored Bangla letter |

Pipeline (`apps/api/src/suggestions/`):

1. `assertVisible` + RLS check; facts are read as admin, but visibility is a user query.
2. `buildSuggestion` redacts (`redactForModel`), records `PROMPT_VERSION` and `RULES_VERSION`,
   and picks the authored fallback.
3. `input_hash` (SHA-256 of the redacted payload) deduplicates. Existing suggestions are
   re-checked against prompt/rules versions on read.
4. Job runs through BullMQ when Redis is present, otherwise in-process; the HTTP request
   returns `queued` and the UI polls by hash. With the model off, the authored fallback is
   written inline and returned `ready` immediately.
5. `completeJson` calls an OpenAI-compatible endpoint with `temperature: 0.2`, JSON mode,
   a 20 s timeout, and one plain-mode retry only if the provider rejects JSON mode with 400.
   It returns `{ value, model, usage, mode, durationMs }`; the API key is never returned or
   stored.
6. Guards run before storage. Failure stores the authored fallback (a blank checklist for
   `ENQUIRY_STRUCTURE`) and records the reason.
7. Storage records `model`, `usage`, and `timings`
   (`facts_ms`, `model_ms`, `guard_ms`, `total_ms`). A fallback row keeps `model` null.
   `requested_by` records the signed-in person. The `AI_SUGGESTION` event carries `model`
   and `mode`, never a prompt or an identifier.
8. `enqueue` checks a per-user daily quota before inserting a new (non-deduplicated) row.
   The count covers the Asia/Kolkata calendar day; `SUGGESTION_DAILY_LIMIT` defaults to 50.
   Over the limit returns 429 with Bangla copy. A deduplicated replay costs nothing.
9. The suggestion is written as `AI_SUGGESTION` with `fromState === toState`. Only the
   decision endpoints can move a file. `ACCEPTED / EDITED / IGNORED` is recorded separately.

## 2. Source articles and what we adopt

These are the AI/LLM posts in `chainweb-solutions/content/blog/`, mapped to this app. The
local file is authoritative; the published slug usually matches the filename at
`www.chainweb.in/blog/<slug>`.

| Article | Practice in the article | Decision here |
|---|---|---|
| `agent-tool-contracts-that-survive-model-swaps.mdx` | JSON Schema contract in front of every call; strict validation for writes; ≥95% contract compliance before a model swap | **Adopted.** Outputs are schema-shaped and guarded; add a model-swap fixture set and require 95% first-pass guard compliance. |
| `agent-handoffs-when-the-model-must-stop.mdx` | Stop after two failures on the same step; hash normalized parameters + error category; deterministic, not model-judged | **Adopted in spirit.** A guard/schema failure falls back immediately instead of retrying. Keep one model attempt per suggestion. |
| `ai-token-budgets-per-workflow.mdx` | Budget per workflow, not per call; 50k cap, 80% warning; retry bucket 15% | **Partly adopted.** Usage is stored per suggestion; the per-kind ceiling needs pilot p95. JSON→plain mode is still one attempt and its `mode` is recorded. |
| `request-budgets-for-synchronous-agent-calls.mdx` | Do not put an agent on the click path; 800 ms p95 / 1.5 s p99; one tool, no retries; fallback >20% means remove the model | **Mostly aligned.** The model is off the click path (queued or fire-and-forget) and the fallback is immediate. Measure fallback rate and time-to-fallback. |
| `eval-sets-that-survive-model-changes.mdx` | Behaviour assertions, not exact strings; pinned judge; 90% threshold; add incident cases | **Gap.** Guard unit tests are strong, but there is no fixed input set that checks model behaviour across prompt/model changes. |
| `production-agent-eval-gates-that-catch-drift.mdx` | Fixed 200-case set, 4% fail blocks promotion; failed cases stay in the set | **Adapted gap.** Build a small (20–50 case) fixed set for the four kinds; block prompt/model changes below 90% behaviour pass. |
| `human-review-gates-for-agent-write-actions.mdx` | Review money/schema/unknown-entity writes; serialize state; watch approval fatigue | **Adopted.** No model write path exists. Suggestions are drafts; decisions require a person and role. Keep it that way. |
| `real-world-ai-deployment-failures.mdx` | Validate known entity patterns before inference; monitor low-confidence share; name owners | **Partly.** Redaction and guards validate input. Add guard-result/fallback monitoring and an owner for the fallback copy. |
| `ai-ops-implementation-challenges.mdx` | Continuous evaluation, ownership across data/monitoring/fallback | **Gap.** Assign owners: Bangla copy (domain), guards/fallback (API), model/key/cost (ops). |
| `context-engineering-system-design-not-prompting.mdx` | Version and own procedural context; environment parity; explicit compression | **Partly.** Prompt/rules versions exist and are stored. System prompts live inline with no change note or named owner. |
| `migrating-off-a-shared-llm-vendor-key.mdx` | One key/project per surface; `workflow` attribute; fail boot on duplicate credentials | **Not needed yet** (one surface). Add `workflow` to usage logs now so spend can be split later. |
| `llm-token-spend-chargeback.mdx`, `finops-for-ai-token-spend-playbook.mdx` | Charge the workflow, not the model; caps before reports; right-size models | **Partly adopted.** `ai_suggestions.usage` records tokens per suggestion; chargeback reports are not built. |
| `fix-retrieval-before-you-quantize-the-model.mdx` | Trace retrieval / model / post-process separately; fix the long span first | **Adapted gap.** Trace `facts_ms`, `model_ms`, `guard_ms`. Do not change `LLM_MODEL` for speed until the facts query is measured. |
| `production-rag-systems-that-stay-useful.mdx` | Trust comes from honest behaviour; citations; phase rollout | **Adopted.** `NOT_SURE` and the authored fallback are the honesty path. The enquiry quote is the citation. |
| `ai-model-interpretability-challenges.mdx` | Prefer explainable rules for high-stakes decisions; explanations need owners | **Adopted.** Flags and eligibility are rule output; the model only writes sentences. Never let the model invent a flag. |
| `pragmatic-ai-model-deployment-strategies.mdx` | Version and roll back models; monitor drift; document ownership | **Adopted.** The provider model and call mode are stored with each suggestion, so a bad model is traceable from the row. |
| `ml-iot-blockchain-prediction-models-in-production.mdx`, `designing-scalable-ai-pipelines-for-legacy-systems.mdx`, `production-rag-systems-that-stay-useful.mdx` (retrieval internals) | Sensor/IoT and RAG retrieval architecture | **Not applicable.** No sensors, embeddings, or retrieval index in this app. |

## 3. Rules for this repo

**AI-01 — Contract before code.** Every kind has a fixed output shape, validated before the
write. A parse or guard failure is a discard and fallback, not a retry loop.

**AI-02 — One model attempt per suggestion.** The JSON-mode → plain-mode retry is only for a
provider 400. Do not add generic retries around `completeJson`. Queue retries exist for
infrastructure errors; model errors already resolve to `FALLBACK`.

**AI-03 — Human gate stays absolute.** No code path from `ai_suggestions` to a state change.
The model may draft a letter, summary, slip, or checklist. A person decides.

**AI-04 — Evidence is a citation.** An enquiry YES/NO without an exact quote from the notes
becomes `NOT_SURE`. If no quote survives, the whole suggestion is discarded. Do not weaken
`guardEnquiryStructure` to improve the pass rate.

**AI-05 — Redact before, guard after.** `redactForModel` before the call; `assertNoSecrets`
again on the assembled prompt; script/length/identifier guards on the way out. Full account
numbers, Aadhaar, EPIC, and phone numbers never enter a prompt.

**AI-06 — Bangla is a contract.** Worker-facing generated text must be Bengali. The authored
fallback is the quality floor; do not ship model copy that reads worse than it.

**AI-07 — Measure before you tune.** Record `facts_ms`, `model_ms`, `guard_ms`, and total.
If latency is the problem, fix the long span. Do not swap or shrink the model without a
green eval set.

**AI-08 — Budget the workflow.** Before pilot, capture `usage` tokens per suggestion and set
a per-kind ceiling from measured p95 plus headroom. Keep a retry share (target ≤15%) inside
that ceiling. A suggestion that exceeds the ceiling falls back.

**AI-09 — Watch the fallback rate.** A fallback rate above 20% on a kind means the model does
not belong on that route yet. A guard-failure share above 12% for two consecutive days
should trigger a review (the source posts use those thresholds for drift).

**AI-10 — Fixed eval set.** Keep 20–50 fixtures covering all four kinds, the three roles, and
the known failure modes (Devanagari, English sentence, quote not in notes, identifier in
text, truncated JSON). Run on every prompt or model change; below 90% behaviour pass blocks
the change. Contract compliance for a model swap must be ≥95% on the first attempt.

**AI-11 — Version and own the prompt.** `PROMPT_VERSION` and `RULES_VERSION` bump together
with the copy that changed. A version bump invalidates stored suggestions on read, which is
intended. Name an owner for procedural context (system prompts), semantic context (the facts
payload), and fallback copy.

**AI-12 — Store the model identity.** Persist the model name (and provider base) with the
suggestion so a regression can be traced and rolled back. Never store the key.

**AI-13 — Tag the workflow.** Log `kind` and `workflow=rupashree.suggestion.<kind>` with
latency and token usage. One surface uses one key today; the tag is what makes a later key
split or chargeback possible.

**AI-14 — Fail open to authored copy, not to silence.** Model off, key absent, timeout,
Redis down, guard failure, or provider error all produce usable Bangla and a recorded
`guard_result`. The worker never waits on the model.

## 4. Gaps in the current implementation

Status after PR B (`pr/ai-usage-quota`): AI-G1, AI-G3, AI-G4, and the per-user half of
AI-G6 are closed. The fixed eval set (AI-G2), queue retry classification (AI-G10), and the
prompt changelog (AI-G7) remain open before a prompt or model swap.

Ordered by what matters before a pilot. IDs are suggestions for the release gate.

| ID | Gap | Evidence | Source article | Fix |
|---|---|---|---|---|
| AI-G1 | No token usage or cost recorded | **Closed.** `llm.ts` returns the provider `usage`; `ai_suggestions.usage` stores it | token budgets, FinOps | Remaining: derive a per-kind token ceiling from pilot p95 and enforce it |
| AI-G2 | No fixed behaviour eval set | `guards.test.ts` tests guards, not model outputs | eval sets, eval gates | Add `tests/ai/` fixtures + a runner on prompt/model change |
| AI-G3 | Model name not stored | **Closed.** `ai_suggestions.model` stores the provider-reported model; null on fallback | pragmatic deployment | — |
| AI-G4 | No span timing | **Closed.** `ai_suggestions.timings` stores `facts_ms`, `model_ms`, `guard_ms`, `total_ms` | retrieval-before-quantize | Use the spans to pick the budget; alert on drift |
| AI-G5 | Guard-failure rate not monitored | `guard_result` is stored but not aggregated | AI ops, real-world failures | Add to metrics; alert on drift |
| AI-G6 | No per-user/block quota | **Closed for per-user.** `enqueue` counts the user's suggestions for the Asia/Kolkata day; 429 with Bangla copy; `SUGGESTION_DAILY_LIMIT` default 50 | request budgets, release gate R-08 | Per-block cap remains optional |
| AI-G7 | Prompt copy has no owner/change note | inline strings in `prompts.ts`; one version constant | context engineering | Add a short changelog beside the constants |
| AI-G8 | JSON→plain mode can double calls | **Partly closed.** The 400 retry is still the single attempt; `mode` is now stored so json/plain usage is visible | token budgets | Keep the retry bounded; watch plain-mode share in `usage` |
| AI-G9 | Personalized suggestion responses lack `no-store` | controllers return plain objects | release gate R-07 | Header interceptor |
| AI-G10 | Queue retries can re-run the model | `attempts: 3` in `suggestions.service.ts`; a DB failure after the call retries the whole job | agent handoffs (two-failure stop) | Cap at 2 attempts and classify the failure before retrying |

## 5. Checklist for a new LLM feature

- [ ] Is this language-only work? Mechanical rules stay in `packages/shared`.
- [ ] What is the exact output contract, and which guard validates it?
- [ ] What is the authored Bangla fallback when the model is off or fails?
- [ ] What is redacted, and what is re-checked before display?
- [ ] Can a model output change state, money, eligibility, or a decision? If yes, stop.
- [ ] What is the per-suggestion budget: calls, tokens, timeout, retry share?
- [ ] Is the prompt version bumped with a change note, and is an owner named?
- [ ] Is the model name and workflow tag recorded with the result?
- [ ] What are the latency spans, and which one is the budget?
- [ ] What fixtures cover the new failure mode, and what is the pass threshold?
- [ ] What happens when Redis is down, the key is absent, or the guard fails?
- [ ] Does the UI show loading, queued, ready, and fallback states in Bangla?

## 6. Ownership

| Context layer | Owner | What they own |
|---|---|---|
| Procedural | Domain + application | System prompts, tone, Bangla quality, prompt version notes |
| Semantic | Application | The facts payload sent to the model; redaction and field selection |
| Episodic | Application | Dedup hash, prompt/rules version checks, stored suggestion lifecycle |
| Operations | Ops | Key, model, budget, fallback rate, guard-result drift, eval gate |

One person can hold more than one row in a small team; the point is that each row has a
name before a pilot.

## 7. Full AI post list in chainweb-solutions

Relevant: `agent-handoffs-when-the-model-must-stop`, `agent-tool-contracts-that-survive-model-swaps`,
`ai-model-interpretability-challenges`, `ai-ops-implementation-challenges`,
`ai-token-budgets-per-workflow`, `context-engineering-system-design-not-prompting`,
`context-layers-for-multi-agent-handoffs`, `eval-sets-that-survive-model-changes`,
`finops-for-ai-token-spend-playbook`, `fix-retrieval-before-you-quantize-the-model`,
`human-review-gates-for-agent-write-actions`, `llm-token-spend-chargeback`,
`migrating-off-a-shared-llm-vendor-key`, `pragmatic-ai-model-deployment-strategies`,
`production-agent-eval-gates-that-catch-drift`, `production-rag-systems-that-stay-useful`,
`real-world-ai-deployment-failures`, `request-budgets-for-synchronous-agent-calls`.

Read for context but not adopted here: `designing-scalable-ai-pipelines-for-legacy-systems`,
`ml-iot-blockchain-prediction-models-in-production`, `context-layers-for-multi-agent-handoffs`
(no multi-agent handoff yet), and the retrieval internals of `production-rag-systems-that-stay-useful`.
