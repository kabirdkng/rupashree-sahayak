# Lighthouse evidence

**Date:** 2026-11-30
**Build:** production `next build` + `next start`
**Viewport:** mobile 390×844, simulated throttling
**Lighthouse:** 13.6.0
**CSP:** enforced nonce policy
**API:** disposable `rupashree_pilot_test`, `AI_ENABLED=false`

## Results

| Page | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| `/login` | **100** | **100** | **100** | **100** | 0.8 s | 0 ms | 0.00 |
| `/` (receiver logged in) | **100** | **100** | **100** | **100** | 1.0 s | 0 ms | 0.042 |

The overview was measured with an authenticated Chrome profile: sign in through the real
form, then run Lighthouse with `--port=9222 --disable-storage-reset` against the existing
browser. This exercises the cookie session, the `/api` proxy, the nonce CSP, and the
server-rendered shell.

## Notes

- The first `/login` run scored Best Practices 96 because `/favicon.ico` returned 404. The
  layout now declares `icons: { icon: '/icon.svg' }`; the rerun is 100.
- The overview has a small CLS from the async list replacing the loading state. It is under
  the 0.1 field budget and does not reduce the lab score. A server-rendered list would
  remove it; that is a performance follow-up, not a pilot blocker.
- Lighthouse 13 lists several non-scoring diagnostics (`legacy-javascript`,
  `network-dependency-tree`, `render-blocking`, `bf-cache`) as insight failures. The scored
  categories are all 100.
- The CSP report for the test endpoint uses a synthetic `http://localhost:3000` document
  URI; it is not a real page violation.
- Lab numbers are not field numbers. Re-run on the pilot host and add RUM before calling
  the p75 field numbers green.

## Reproduce

```bash
# production build
pnpm --filter @rupashree/shared build
NEXT_PUBLIC_API_URL=http://localhost:4300 pnpm --filter @rupashree/web build
pnpm --filter @rupashree/api build

# API on a disposable DB and web on free ports
NODE_ENV=test PORT=4300 WEB_ORIGIN=http://localhost:3300 AI_ENABLED=false \
  DATABASE_URL=... DATABASE_ADMIN_URL=... node apps/api/dist/main.js
NEXT_PUBLIC_API_URL=http://localhost:4300 pnpm --filter @rupashree/web exec next start --port 3300

# unauthenticated
npx lighthouse http://localhost:3300/login \
  --form-factor=mobile --throttling-method=simulate --screenEmulation.mobile \
  --output=json --output-path=/tmp/lh-login.json

# authenticated overview: use Chrome remote debugging + the real login form, then
npx lighthouse http://localhost:3300/ --port=9222 --disable-storage-reset \
  --form-factor=mobile --throttling-method=simulate --screenEmulation.mobile \
  --output=json --output-path=/tmp/lh-overview.json
```
