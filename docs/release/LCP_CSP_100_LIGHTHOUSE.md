# LCP, CSP, and the 100 Lighthouse target

This is the implementation plan for two things that are often treated as separate:

1. **A fast first paint** on a low-end Android phone on a rural connection.
2. **A strict Content-Security-Policy** that does not break Next.js.

They interact. A nonce-based CSP forces dynamic rendering; dynamic rendering can hurt
TTFB; TTFB is part of LCP. The plan below chooses the architecture that makes both
achievable, then gives the exact headers, code, and measurement setup.

---

## 1. What "100" means, and what it does not

Lighthouse mobile Performance is a weighted score:

| Audit | Weight |
|---|---|
| First Contentful Paint (FCP) | 10% |
| Speed Index (SI) | 10% |
| Largest Contentful Paint (LCP) | 25% |
| Total Blocking Time (TBT) | 30% |
| Cumulative Layout Shift (CLS) | 25% |

A 100 requires all five to be effectively perfect. In practice, for this app, aim for:

| Metric | Lab target | Field target (p75) |
|---|---|---|
| LCP | **≤ 1.2 s** | ≤ 2.5 s |
| FCP | ≤ 1.0 s | ≤ 1.8 s |
| TBT | **≤ 50 ms** | — |
| CLS | **0.00** | ≤ 0.1 |
| SI | ≤ 1.5 s | — |
| INP | — | ≤ 200 ms |
| TTFB (India) | ≤ 200 ms | ≤ 800 ms |

Lighthouse is a lab simulation, not a field measurement. A 100 on a fast laptop with
simulated throttling is necessary but not sufficient. Add real-user monitoring (RUM) or
at least a p75 field check from Kolkata/Nadia before claiming "fast".

**Important:** Lighthouse scores a page, not an app. Decide which URLs are in scope:

- `/login` — unauthenticated, public, the easiest 100.
- `/` (overview) — authenticated, data-driven, the real target.
- `/applications/:id` — authenticated, form-heavy, measure TBT/INP not LCP.
- `/metrics`, `/history` — authenticated, measure after the first two are green.

A 100 on `/login` alone is not a release gate. The overview is the page workers open
first every morning.

---

## 2. Why the current app cannot hit 100 yet

Read these files before changing anything:

| Symptom | Cause | File |
|---|---|---|
| First paint is "খুলছে…" | Every route is a client component behind `Gate`, which reads `localStorage` in `useEffect`. | `apps/web/src/app/page.tsx`, `components/gate.tsx` |
| Data fetch starts after hydration | `Overview` calls `/meta` and `/applications` in `useEffect`. | `components/overview.tsx:25-35` |
| Two sequential requests | `/meta` and `/applications` are independent but fetched separately; the list waits for JS. | `components/overview.tsx` |
| Font payload was 3 static weights | `Noto_Sans_Bengali` with `400`, `600`, `700`. In Next 15.5.29 this also broke the production build: the Google font loader hit a URL without a `.woff2` suffix. Switched to the variable font, which builds and matches the one-file LCP plan. | `app/layout.tsx:5-10` |
| No CSP/security headers | `next.config.ts` has no `headers()`; no `middleware.ts`. | `apps/web/next.config.ts` |
| Inline `style={{...}}` blocks a strict `style-src` | Several components use React style props. | `overview.tsx`, `case-screen.tsx`, `enquiry-form.tsx`, `login/page.tsx`, `new-application.tsx` |
| Potential layout shift | Dynamic banners, lists, and async content render without reserved space. | `overview.tsx`, `case-screen.tsx` |
| No cache policy on personalised API | Controllers return objects with default headers. | API controllers |
| Separate API origin | Browser opens a second connection and needs CORS/CSP allowances. | `lib/api.ts`, `main.ts` |

The biggest win is not minification. It is **rendering the shell and the first list on
the server**, so the LCP text exists in the HTML before JavaScript runs.

---

## 3. Target architecture

```text
Browser
  │  HTTPS, HTTP/2 or /3, Brotli
  ▼
CDN / edge (India region if possible)
  ▼
Next.js server (same origin)
  ├─ server component shell + first data
  ├─ /api/* reverse proxy ──────────────► NestJS API
  │                                         ├─ Postgres (rupashree_app, RLS)
  │                                         └─ Redis (optional) / LLM (optional)
  └─ static assets: immutable, long cache
```

### Recommendation: put the API behind the same origin

Use Next.js `rewrites()` (or a reverse proxy/CDN rule) so the browser calls
`https://app.example/api/...` instead of `https://api.example/...`.

Why this helps:

- **LCP:** no second DNS/TLS connection; the browser reuses the origin.
- **CSP:** `connect-src 'self'` instead of an environment-specific API origin.
- **Cookies:** `HttpOnly` session cookie is same-origin, so no cross-site cookie rules.
- **CORS:** disappears for the browser.
- **Security:** the API host is not exposed to the public browser.
- **Caching:** one place to set HTML/API cache policy.

Keep a direct API origin only if the API must be shared by other clients. If so, keep the
CSP `connect-src` allow-list exact and use `credentials: true` with an exact origin.

---

## 4. LCP implementation plan

### 4.1 Measure first

```bash
# One-off local run
rm -rf apps/web/.next
pnpm --filter @rupashree/web build
pnpm --filter @rupashree/web start

npx lighthouse http://localhost:3000/login \
  --preset=perf --form-factor=mobile --throttling-method=simulate \
  --screenEmulation.mobile --output=html --output-path=./lh-login.html

npx lighthouse http://localhost:3000/ \
  --preset=perf --form-factor=mobile --throttling-method=simulate \
  --screenEmulation.mobile --output=html --output-path=./lh-overview.html
```

For the authenticated overview, use Lighthouse CI with a login script (section 7), not a
manual Chrome profile. A logged-out redirect to `/login` measures the wrong page.

Record: LCP element, LCP time, TTFB, render-blocking resources, unused JS, font requests,
and the main-thread breakdown. Do not optimize by guesswork.

### 4.2 Render the shell and first data on the server

**Current pattern (slow):**

```tsx
'use client';
export default function HomePage() {
  return <Gate>{(session) => <Overview session={session} />}</Gate>;
}
```

`Gate` renders "খুলছে…", then reads `localStorage`, then `Overview` fetches data in
`useEffect`. The LCP text is not in the initial HTML.

**Target pattern:**

```tsx
// app/(app)/layout.tsx — server component
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/server-session';
import { Shell } from '@/components/shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/login');
  return <Shell session={session}>{children}</Shell>;
}
```

```tsx
// app/(app)/page.tsx — server component
import { Suspense } from 'react';
import { getMeta, getApplications } from '@/lib/server-api';
import { OverviewList } from '@/components/overview-list';

export default async function HomePage({ searchParams }: { searchParams: Promise<{ filter?: string; gpId?: string }> }) {
  const params = await searchParams;
  const [meta, rows] = await Promise.all([
    getMeta(),
    getApplications(params.filter ?? 'open', params.gpId),
  ]);
  return (
    <>
      <h2 className="page">আজ কী আগে দেখবেন</h2>
      <p className="lede">…</p>
      <OverviewList meta={meta} rows={rows} filter={params.filter ?? 'open'} />
    </>
  );
}
```

Rules:

- **Parallelise** `/meta` and `/applications` with `Promise.all`.
- **Render the heading in the initial HTML.** It is the likely LCP element.
- **Keep only interactive controls as client components.** The list of cards can be
  server-rendered; filter buttons can be links with `searchParams` or a small client
  control.
- **Do not fetch data in `useEffect` for first paint.** Reserve that for refresh,
  polling, and outbox flush.
- **Use `cache: 'no-store'`** on personalised data. Never let a CDN cache one worker's
  list for another.
- **Dedupe** per-request fetches with React `cache()` if the same data is needed in
  layout and page.

### 4.3 Fix the auth/session path

`localStorage` is read only after hydration. That is both a security and an LCP problem.

Recommended migration:

1. API login sets an `HttpOnly; Secure; SameSite=Lax` cookie (`rupashree_session`).
   Keep the `Authorization` header path temporarily for the CLI/tests.
2. Next.js server components/middleware read the cookie and forward it to the API.
3. Remove the token from `localStorage`; keep only non-sensitive display data, or fetch
   `/auth/me` on the server.
4. Add `POST /auth/logout` to clear the cookie.
5. Add CSRF protection for cookie-authenticated state changes:
   - `SameSite=Lax` blocks most cross-site POSTs.
   - Add a double-submit CSRF token or an `Origin` check on the API for defence in depth.
6. Keep the JWT lifetime at 8–12 hours; add rotation/refresh only if the pilot needs it.

This removes the "খুলছে…" gate and lets the server render the correct role's shell
immediately. It also removes the XSS token-exfiltration risk called out in the gate
(R-02).

### 4.4 Fonts

Current (after the build fix in this branch):

```ts
const bengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: 'variable',
  display: 'swap',
  variable: '--font-bengali',
});
```

Noto Sans Bengali is a variable font. The previous three static weights
(`400`, `600`, `700`) caused two problems: three files, and a Next 15.5.29 `next/font`
loader crash on a Google URL that did not end in `.woff2`. The variable form builds and
emits one Bengali file plus Latin-range files. Options, in order of preference:

1. **Variable font, one file.** Omit `weight` (or use the variable form supported by your
   `next/font` version), keep `subsets: ['bengali']`, `display: 'swap'`, and
   `adjustFontFallback: true` (default). Verify the build emits one font file.
2. **Two weights only** (`400`, `700`) if the variable file is larger than two static
   files. Replace `font-weight: 600` usages with `700`, or accept synthetic weight.
3. **Add `latin` subset only if Latin glyphs are visibly falling back** in a way that
   hurts readability. Measure the extra bytes first.

Also:

- `next/font` self-hosts the font; do **not** add a Google Fonts `<link>` or
  `preconnect` to `fonts.gstatic.com`.
- Preload is automatic for the font used in the root layout. Do not preload unused
  weights.
- Keep `display: 'swap'` for Bangla readability. `optional` can leave users on a fallback
  font for the whole session on a slow connection. Use `adjustFontFallback` and a
  metric-compatible fallback to control CLS.
- Test with the font blocked: the page must still be readable and must not shift by more
  than a few pixels.

**Budget:** ≤ 120 KB transferred for the Bangla font on the first load. The current
variable build emits a ~105 KB Bengali file plus ~13 KB and ~25 KB Latin-range files; only
the ranges used by the page are fetched. If you need to go below 100 KB, subset the font
with a real subsetting tool and test every Bangla conjunct used in the copy. Do not
subset blindly: names and villages use rare glyphs.

### 4.5 CSS and layout stability

- Move every `style={{ ... }}` into `globals.css` classes. This is required for a strict
  `style-src` and also removes per-render style objects.
- Reserve height for async regions:
  - The list container should have a skeleton with the same card height, or render the
    real cards server-side (preferred).
  - Banners (error/offline/suggestion) should not push the LCP element after paint. Put
    them below the heading or reserve their space.
  - The `.days` badge has a fixed `min-width`; keep it.
- Avoid `font-size` changes after hydration.
- Use `content-visibility: auto` only below the fold; do not apply it to the LCP block.
- Keep the CSS single external file; no CSS-in-JS runtime.

Suggested classes to replace inline styles:

```css
.mt0 { margin-top: 0; }
.mt6 { margin-top: 6px; }
.mt16 { margin-top: 16px; }
.tight { margin: 0 0 6px; font-weight: 700; }
.witness-card { background: #fff; }
.choice-2 { grid-template-columns: 1fr 1fr; }
```

### 4.6 JavaScript and hydration

- Server-render the overview cards, case summary, and history. Hydrate only:
  - filter controls,
  - scrutiny/enquiry/sanction forms,
  - outbox flush,
  - logout.
- Split the header: static server markup + a small client menu for logout.
- Avoid importing the whole `@rupashree/shared` barrel into client components if it pulls
  in unused copy/labels. Check the bundle; import from specific modules if needed.
- Do not add analytics, chat widgets, or A/B scripts. They are the fastest way to lose
  TBT and CSP.
- Use `next/dynamic` only for genuinely below-the-fold heavy components, not for the
  first list.
- Target first-load JS: ≤ 120 KB gzip for `/login`, ≤ 180 KB gzip for `/`.

### 4.7 Caching, compression, and edge

- HTML for authenticated routes: `Cache-Control: private, no-store`.
- Login page: `Cache-Control: public, max-age=0, must-revalidate` (or static with a CDN
  revalidation policy). Do not cache the login POST.
- `/_next/static/*`: `public, max-age=31536000, immutable` (Next does this).
- API personalised responses: `Cache-Control: no-store`, `Vary: Authorization, Cookie`.
- Enable Brotli at the CDN or Next server.
- Serve from a region close to West Bengal. If using Vercel, choose the closest region
  (e.g. Mumbai) and verify TTFB from Kolkata. If using a single VM, put a CDN in front.
- HTTP/2 or HTTP/3; TLS session resumption.
- No render-blocking third-party CSS.

### 4.8 Measure again

After each change, rerun Lighthouse three times and record the median. Keep a table in the
release ticket:

| Date | Commit | Page | LCP | TBT | CLS | Score | Notes |
|---|---|---|---|---|---|---|---|
|  |  | /login |  |  |  |  |  |
|  |  | / |  |  |  |  |  |

Stop optimizing when the gate is met; do not chase a single 100 on a noisy machine.

---

## 5. CSP implementation

### 5.1 Policy shape

Use a **nonce-based** policy for scripts. Next.js App Router emits inline bootstrap and
flight scripts; a nonce is the supported way to allow them without `unsafe-inline`.

Target policy (production, same-origin API):

```text
default-src 'self';
script-src 'self' 'nonce-<random>' 'strict-dynamic';
style-src 'self';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none';
frame-src 'none';
media-src 'none';
manifest-src 'self';
worker-src 'self' blob:;
upgrade-insecure-requests;
report-uri /csp-report;
```

Notes:

- `'strict-dynamic'` lets a nonced script load its own dependencies. Keep `'self'` as a
  fallback for older browsers.
- `style-src 'self'` requires removing inline `style` props and verifying that Next does
  not emit inline `<style>` tags in production. If it does, add `'nonce-<random>'` to
  `style-src`; do not jump straight to `'unsafe-inline'`.
- `connect-src 'self'` assumes the API is reverse-proxied. If the API is on another
  origin, replace with the exact origin, e.g. `https://api.example.com`.
- `frame-ancestors 'none'` is the modern replacement for `X-Frame-Options`.
- `upgrade-insecure-requests` only in production/HTTPS. Omit in local HTTP dev or it will
  try to upgrade localhost.
- Do not add `'unsafe-eval'` in production. React Refresh needs it in dev; scope dev
  separately.
- Do not add broad `https:` or `*` sources. They defeat the policy.

### 5.2 Middleware with a per-request nonce

Create `apps/web/src/middleware.ts` (or `apps/web/middleware.ts` depending on the
`src` layout). This is the shipped middleware; it uses the Edge-compatible
`btoa`/`crypto` APIs.

```ts
import { NextResponse, type NextRequest } from 'next/server';

function buildCsp(nonce: string): string {
  const isProduction = process.env.NODE_ENV === 'production';
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    // React Refresh needs eval in dev only; production must not contain it.
    ...(isProduction ? [] : ["'unsafe-eval'"]),
  ].join(' ');
  // `next dev` injects styles from JS; a production build emits one CSS file.
  const styleSrc = isProduction ? "'self'" : "'self' 'unsafe-inline'";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "media-src 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    ...(isProduction ? ['upgrade-insecure-requests'] : []),
    'report-uri /csp-report',
  ].join('; ');
}

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);

  // Next reads the nonce from the request CSP header; the response header is enforced.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Static assets are immutable and carry no inline scripts.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.json).*)'],
};
```

**Tradeoff:** using a nonce forces dynamic rendering for matched pages. For an
authenticated app that is acceptable, and it is the only way to keep a strict
`script-src` with Next's inline scripts. The root layout therefore exports
`dynamic = 'force-dynamic'`: a prerendered page is cached once and its inline scripts carry
no nonce, which CSP then blocks. If you must keep the login page static, consider serving
it from a separate static app or using a hash-based policy for its known inline scripts;
that is brittle and should be a deliberate exception.

Next.js automatically reads the nonce from the CSP header and applies it to its scripts
when the header is set by middleware. Verify in the rendered HTML:

```html
<script nonce="...">self.__next_f.push(...)</script>
```

If Next does not apply it in your version, use the documented `nonce` prop on the
`<Script>` components you control and re-check the generated scripts. Do not remove the
nonce to "make it work".

### 5.3 Static security headers

Put non-CSP headers in `next.config.ts` so they apply even to static assets:

```ts
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  // Only send HSTS on HTTPS production. This is safe if the site is HTTPS-only.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig: NextConfig = {
  // ...
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};
```

Do not set `Content-Security-Policy` here and in middleware; you will send two policies
and the intersection applies. Choose one place per directive.

### 5.4 CSP report endpoint

Create `apps/web/src/app/csp-report/route.ts`:

```ts
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  // Keep this minimal and redacted. Do not log cookies or full URLs with query strings.
  console.warn('CSP violation', JSON.stringify({
    blocked: body?.['csp-report']?.['blocked-uri'],
    directive: body?.['csp-report']?.['violated-directive'],
    document: body?.['csp-report']?.['document-uri'],
  }));
  return new Response(null, { status: 204 });
}
```

In production, send reports to a logging sink or error service, not `console.warn` only.
Rate-limit the endpoint at the edge; it is public.

If `/api/*` is reverse-proxied to the NestJS API, the CSP report route must not collide
with the proxy. This app serves it at `/csp-report` (outside `/api`) and `report-uri`
points there.

### 5.5 Rollout order

1. **Report-only** for one week on staging:
   `Content-Security-Policy-Report-Only` with the same policy.
2. Fix every violation: inline styles, unexpected scripts, API origins, font origins.
3. Switch to enforcing on staging.
4. Run the full e2e journey and the edge-case checklist.
5. Enforce in production. Keep a one-line rollback to report-only.
6. Monitor reports; add a regression test that fails if `unsafe-inline` or `unsafe-eval`
   appears in the production policy.

**Current state:** enforced. PR 5 (`pr/security-headers`) shipped a report-only policy from
`apps/web/next.config.ts` with `'unsafe-inline'`/`'unsafe-eval'`. PR A (`pr/strict-csp`)
replaced it with the nonce middleware above, removed every inline `style={{ ... }}` into
`globals.css`, and left only the static security headers in `next.config.ts`, so there is
exactly one `Content-Security-Policy` header. The root layout is `force-dynamic` because a
prerendered page serves nonce-less inline scripts. `apps/web/e2e/headers.spec.ts` asserts
the enforcing header, a nonce in `script-src`, no `unsafe-inline`/`unsafe-eval`, and a nonce
on every inline script on `/login`.

**Rollback:** re-issue the same policy as `Content-Security-Policy-Report-Only` and stop
setting the enforcing header in `middleware.ts`. Inline scripts then report instead of
blocking; no other code changes are needed.

### 5.6 CSP test commands

```bash
curl -sI https://app.example/login | grep -i content-security-policy
curl -sI https://app.example/ | grep -i -E 'content-security-policy|strict-transport|x-content-type|referrer|permissions|cross-origin'
```

Browser checks:

- Console has no `Refused to execute inline script` or `Refused to apply inline style`.
- The login form, filters, forms, and AI draft buttons all work.
- No blocked font, image, or API request.
- `document.querySelectorAll('script:not([nonce])')` on the page returns only scripts
  that are legitimately allowed (ideally none).

External checks:

- [CSP Evaluator](https://csp-evaluator.withgoogle.com/) — no high-severity findings.
- [securityheaders.com](https://securityheaders.com/) — A/A+.
- Lighthouse Best Practices — no CSP/XSS audit failure.

---

## 6. Other security headers and cookie settings

| Header | Value | Why |
|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | Force HTTPS |
| `X-Content-Type-Options` | `nosniff` | Stop MIME confusion |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Do not leak case URLs |
| `Permissions-Policy` | deny camera/mic/geo/payment/usb | Least privilege |
| `Cross-Origin-Opener-Policy` | `same-origin` | Isolate browsing context |
| `Cross-Origin-Resource-Policy` | `same-origin` | Stop cross-origin embedding |
| `X-Frame-Options` | `DENY` | Legacy clickjacking defence |
| `Cache-Control` (HTML, auth) | `private, no-store` | Do not cache applicant data |
| `Cache-Control` (API, auth) | `no-store`, `Vary: Authorization, Cookie` | Same |
| `Cache-Control` (static) | `public, max-age=31536000, immutable` | Performance |

Session cookie:

```text
Set-Cookie: rupashree_session=<jwt>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200
```

- `HttpOnly` removes the token from JavaScript.
- `Secure` requires HTTPS.
- `SameSite=Lax` allows top-level navigation but blocks cross-site POSTs.
- Add a CSRF token or `Origin` check for state-changing requests if the API is on a
  separate origin.
- Clear the cookie on logout and on 401.

---

## 7. Lighthouse CI setup

### 7.1 Install

```bash
pnpm add -D @lhci/cli
```

### 7.2 Config

Copy [`lighthouserc.example.json`](lighthouserc.example.json) to the repo root as
`lighthouserc.json`, then adjust URLs and the login script.

Key points:

- `numberOfRuns: 3` and use the median.
- Mobile preset (default). Do not run desktop and call it mobile.
- `assertions` at `1` for all four categories for the pilot gate.
- `upload.target: temporary-public-storage` for a shareable report, or your own storage.
- For the authenticated overview, use a `puppeteerScript` that logs in and leaves the
  session cookie/localStorage in the browser context.

### 7.3 Login script for Lighthouse

An example is in [`lighthouse-login.example.cjs`](lighthouse-login.example.cjs). Copy it
to `scripts/lighthouse-login.cjs` and reference it as `puppeteerScript`. With the
recommended cookie auth, the script is small:

```js
// scripts/lighthouse-login.cjs
module.exports = async (browser) => {
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle0' });
  await page.type('input[autocomplete="username"]', 'receiver');
  await page.type('input[type="password"]', 'Receive#2026');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.click('button[type="submit"]'),
  ]);
  // Cookie auth: the browser context now has the session cookie.
  // localStorage auth (current): copy the token into the measured origin.
  const session = await page.evaluate(() => localStorage.getItem('rupashree.session'));
  await page.evaluate((value) => {
    if (value) localStorage.setItem('rupashree.session', value);
  }, session);
  await page.close();
};
```

Reference it in `lighthouserc.json`:

```json
"collect": {
  "puppeteerScript": "./scripts/lighthouse-login.cjs",
  "url": ["http://localhost:3000/", "http://localhost:3000/login"]
}
```

If LHCI opens a new context per URL and loses localStorage, use cookie auth (another
reason to migrate), or use a `puppeteerScript` that runs per URL and sets the token on
the target origin.

### 7.4 CI job

```yaml
lighthouse:
  runs-on: ubuntu-latest
  needs: check
  steps:
    - uses: actions/checkout@v4
    - uses: pnpm/action-setup@v4
      with: { version: 10.33.4 }
    - uses: actions/setup-node@v4
      with: { node-version: 22, cache: pnpm }
    - run: pnpm install --frozen-lockfile
    - run: pnpm --filter @rupashree/shared build && pnpm --filter @rupashree/web build
    - run: pnpm add -D @lhci/cli
    - run: pnpm exec lhci autorun
      env:
        NEXT_PUBLIC_API_URL: http://localhost:4000
```

Start the API and web server in the job (or use `lhci` `startServerCommand`), seed a
disposable database, and pass `AI_ENABLED=false` for deterministic pages. Do not run
Lighthouse against a cold Next dev server; use `next start` on a production build.

---

## 8. Performance budget

Put this in the release ticket and fail the gate if exceeded.

| Resource | Budget |
|---|---|
| HTML (login) | ≤ 25 KB gzip |
| HTML (overview, 20 cards) | ≤ 60 KB gzip |
| CSS | ≤ 25 KB gzip |
| JS first load (login) | ≤ 120 KB gzip |
| JS first load (overview) | ≤ 180 KB gzip |
| Bangla font | ≤ 120 KB (current variable build ~105 KB Bengali + Latin ranges) |
| Total first load (login) | ≤ 250 KB |
| Total first load (overview) | ≤ 350 KB |
| Requests before LCP | ≤ 12 |
| LCP | ≤ 1.2 s lab |
| TBT | ≤ 50 ms lab |
| CLS | 0.00 |
| Third-party requests | 0 |

Measure with Chrome DevTools Network (disable cache, Fast 4G/CPU 4×) and confirm with
Lighthouse. The budget is a ceiling, not a target to fill.

---

## 9. Common ways this target fails

| Failure | Symptom | Fix |
|---|---|---|
| Nonce not applied to Next scripts | CSP blocks the app; console errors | Verify middleware header and Next version; do not remove CSP |
| Inline `style` props | `style-src` violations | Move to classes |
| API origin missing from `connect-src` | Login works, data fetch fails | Add exact origin or reverse-proxy |
| Font too large | LCP text delayed, high bytes | Variable font or two weights; subset |
| Client-only list | LCP is "খুলছে…" | Server-render the list |
| Two sequential fetches | Slow LCP on 4G | `Promise.all` on the server |
| Layout shift from banner | CLS > 0 | Reserve space; render banner below heading |
| `next dev` measurement | Scores are meaningless | Measure `next build && next start` |
| Authenticated URL redirects to login | Lighthouse measures login page | Use login script/cookie |
| CDN caches personalised HTML | Data leak | `private, no-store`; verify `Vary` |
| HSTS on localhost | Browser forces HTTPS and breaks dev | Only send HSTS in production |
| `upgrade-insecure-requests` on localhost | Assets fail | Omit in dev |
| `unsafe-eval` left in production | CSP audit fails | Dev-only branch |
| Stale `.next` after a failed build | `Type error: File .../.next/types/.../page.ts not found` | `rm -rf apps/web/.next && pnpm build` |
| Third-party analytics | TBT and CSP violations | Do not add |

---

## 10. Definition of done for the 100 target

- [ ] `/login` and `/` render their main heading in the initial HTML, without JS.
- [ ] No data fetch in `useEffect` is required for first paint.
- [ ] The overview list is server-rendered or has a zero-shift skeleton.
- [ ] One Bangla variable font file (or two weights) under 120 KB; no Google Fonts
      request at runtime; build is reproducible.
- [x] All inline `style` props removed; `style-src 'self'` passes.
- [x] CSP enforced with a per-request nonce; no `unsafe-inline`/`unsafe-eval` in
      production.
- [ ] HSTS, nosniff, referrer, permissions, COOP/CORP headers present.
- [ ] Session cookie is `HttpOnly; Secure; SameSite`.
- [ ] API is same-origin (or `connect-src` exact) and personalised responses are
      `no-store`.
- [ ] Static assets are immutable-cached and compressed.
- [ ] Lighthouse mobile: 100 Performance, 100 Accessibility, 100 Best Practices, 100 SEO
      on `/login` and `/` (median of 3).
- [ ] LCP ≤ 1.2 s lab; TBT ≤ 50 ms; CLS 0.00.
- [ ] No CSP violations in the console during the full journey.
- [ ] The report and JSON are attached to the release ticket.
- [ ] A RUM or field p75 check exists for LCP/INP before calling it production-fast.

---

## 11. Suggested implementation order

| Order | Change | Effort | Impact |
|---|---|---|---|
| 1 | Measure baseline on a production build | 1 h | Know the real gap |
| 2 | Reverse-proxy API under the web origin | 2–4 h | LCP, CSP, cookies, CORS |
| 3 | Cookie session + server-side auth | 1–2 days | LCP and security |
| 4 | Server-render shell + overview list | 1–2 days | Biggest LCP/TBT win |
| 5 | Remove inline styles; add CSP report-only | 1 day | CSP readiness |
| 6 | Static security headers | 1 h | Best Practices |
| 7 | Font rationalisation | 2–4 h | LCP/bytes |
| 8 | Lighthouse CI gate | 2–4 h | Regression protection |
| 9 | Enforce CSP after a clean report-only week | 1 h | Security |
| 10 | Field/RUM check | 1 day | Honest "fast" claim |

Do not start with micro-optimisations. The order above removes the structural causes
first.
