---
description: Review an LLM, prompt, or guard change against the AI rules
---

Read `docs/AI_LLM_FEATURES.md` first. It lists the four call sites, the article-derived
rules, and the known gaps.

Review the change for:

1. **Contract** — is the output shape fixed and validated by a guard before storage?
2. **Fallback** — does model-off, timeout, bad JSON, and guard failure all produce usable
   authored Bangla?
3. **Human gate** — is there any path from a suggestion to a state change? There must not be.
4. **Redaction** — does the prompt payload still exclude full identifiers, and is the guard
   run again on output?
5. **Evidence** — for `ENQUIRY_STRUCTURE`, does every YES/NO quote a span from the notes, and
   does an all-quote failure discard the suggestion?
6. **Attempts** — no generic retry loop around `completeJson`; one model attempt per
   suggestion, with the JSON→plain mode 400 case counted as that attempt.
7. **Budget and observability** — are token usage, model name, workflow tag, and
   facts/model/guard spans recorded or explicitly deferred?
8. **Versions** — are `PROMPT_VERSION` / `RULES_VERSION` bumped when prompt or rules copy
   changes, and are old suggestions invalidated on read?
9. **Eval** — is there a fixture for the new failure mode, and does the fixed set still pass
   at the agreed threshold?
10. **Tests** — `pnpm --filter @rupashree/shared test` and `pnpm typecheck` pass; guard tests
    were not loosened.

Output: blocking / advisory / nitpick, each with a file and line, and the exact fix. If the
change touches a known gap (AI-G1 … AI-G9), say which one and whether it moves closer or
further from closing it.
