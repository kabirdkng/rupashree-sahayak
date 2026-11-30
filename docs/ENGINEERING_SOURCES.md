# Engineering standards — sources

The rules in [`AGENTS.md`](../AGENTS.md) are adapted from the chainweb-solutions web
practice and its published posts. This file records which post produced which rule, so a
future reviewer can check the reasoning instead of guessing. LLM-specific mapping is in
[`AI_LLM_FEATURES.md`](AI_LLM_FEATURES.md).

| Source post (chainweb-solutions `content/blog`) | Rule taken into this repo |
|---|---|
| `building-scalable-nextjs-platforms.mdx` | Performance is continuous, not a launch milestone. One owner per page, metadata in normal delivery, protect above-the-fold weight, reuse page structures. |
| `nextjs-route-handlers-versus-server-actions.mdx` | Mutations share one domain function. Validate and authorize at each surface, then delegate; pass an idempotency key. |
| `nextjs-server-actions-auth-boundaries.mdx` | Every action is a public endpoint. Session, role, and block checks live inside the handler. Client state is not authorization. |
| `react-server-components-security-checklist-2026.mdx` | Validate all input, taint untrusted values, keep secrets out of component scope, update dependencies, and treat actions as CSRF-relevant. |
| `rsc-data-access-without-client-secret-leaks.mdx` | Server-only data access stays in server modules; never pass restricted fields across the client boundary. |
| `rsc-payload-budgets-for-app-router-pages.mdx` | Select for the component, not the table. Do not serialize rows the page never renders. |
| `rsc-streaming-tradeoffs-revenue-pages.mdx` | Contract data — eligibility, deadline, amount, state — is blocking. Explanations may stream; the contract may not. |
| `nextjs-cache-components-what-actually-ships.mdx` | Cache only fragments with no cookies, headers, or identity. User-specific data in a shared cache is a broadcast channel. |
| `nextjs-ppr-authenticated-dashboards.mdx` | A static shell must contain no per-user entitlements; resolve them in a dynamic hole every request. |
| `web-app-security-trade-offs.mdx` | Split rate limits between anonymous and authenticated callers; budget CSP work; avoid over-broad session timeouts; monitor policy gaps. |
| `web-application-performance-tradeoffs-in-2026.mdx` | Choose cache layers deliberately; measure the metric the user feels; change one variable at a time. |
| `web-app-architecture-trade-offs.mdx` | Stay monolith-first; split only for independent scaling or ownership; keep REST contracts stable. |
| `web-app-scalability-trade-offs.mdx` | Measure p95 under a realistic read/write mix; move slow work to background processing before adding services. |
| `human-review-gates-for-agent-write-actions.mdx` | The model suggests; a person approves every state-changing write. |
| `agent-tool-contracts-that-survive-model-swaps.mdx` | Typed, schema-validated tool contracts; the fallback path does not depend on a vendor. |
| `eval-sets-that-survive-model-changes.mdx` | Keep a fixed eval set for prompts and guards; compare after a model or prompt change. |
| `ai-token-budgets-per-workflow.mdx`, `request-budgets-for-synchronous-agent-calls.mdx` | Per-workflow and per-request budgets; degrade to authored copy instead of unbounded retries. |
| `migrating-off-a-shared-llm-vendor-key.mdx` | Keys live in env and can move without touching prompts or worker code. |

## How the rules were adapted

- The source posts are Next.js/React-server oriented. This repo has a separate NestJS API,
  so "authorize in the action" becomes "authorize in the controller/service and set the RLS
  context per transaction."
- Payload budgets apply to the Next.js web app only; the NestJS API still returns narrow
  DTOs and sets `Cache-Control: no-store` on personalized responses.
- The AI posts assume a tool-calling agent. Here the model only drafts Bangla text, so the
  contract is zod JSON plus the script/evidence guards, and the review gate is the decision
  endpoint.

These are engineering references, not scheme authorities. Rupashree rules still come from
the scheme guidelines and the README.
