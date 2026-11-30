# Vercel CI and preview builds

GitHub Actions is not usable on this repository: every run, including a one-line
`echo ok` workflow, returns `startup_failure` before a job is created. CI is therefore
moved to Vercel's Git integration and build pipeline.

## Project

| Setting | Value |
|---|---|
| Project | `rupashree-sahayak` |
| Team | `kabirs-projects-fdbeea46` |
| Root Directory | `apps/web` |
| Framework | Next.js |
| Node | 22.x |
| Install | `cd ../.. && pnpm install --frozen-lockfile` |
| Build | `cd ../.. && pnpm vercel-build` |
| Output | `.next` |
| Function region | `bom1` (Mumbai) |
| Source outside root | enabled |
| Git | connected to `kabirdkng/rupashree-sahayak` |

`apps/web/vercel.json` is the committed source of truth. The project settings are kept in
sync with it.

## What the Vercel build checks

`pnpm vercel-build` runs:

```text
pnpm lint
pnpm typecheck
pnpm --filter @rupashree/shared test
pnpm --filter @rupashree/web test
pnpm --filter @rupashree/shared build
pnpm --filter @rupashree/web build
```

A failure at any step fails the Vercel deployment, so a PR cannot get a green preview
build with lint, type, shared-test, web-test, or Next-build errors.

It does **not** run:

- API tests (`apps/api/test/*.e2e.ts`) because they need a disposable Postgres and they
  wipe/seed it.
- Playwright, because it needs API + web + a seeded database.

Run those locally before merge:

```bash
pnpm verify:full
# or, on a disposable DB:
pnpm db:migrate && pnpm db:seed && pnpm test
pnpm test:e2e
```

## Preview vs production

- **Preview:** every branch/PR gets a preview build. This is the CI signal. A preview build
  was verified on `ci/vercel-preview`: lint, typecheck, 102 shared tests, 7 web tests, and
  the Next production build all ran inside Vercel and the deployment reached `Ready`.
- **Production:** Vercel always creates one initial production deployment for a new project.
  That deployment exists, is SSO-protected, and uses the preview/default API URL; it is not
  a public demo. After that first deployment, `git.deploymentEnabled.main: false` in
  `apps/web/vercel.json` prevents future `main` pushes from replacing it.
- **Enabling production later:** deploy a real API, set `NEXT_PUBLIC_API_URL` for the
  production environment, change `main` to `true`, and redeploy.

`NEXT_PUBLIC_API_URL` is set for the **preview** environment to
`http://localhost:4000` so the build is deterministic; it is not a working public API.
The browser calls `/api` on the web origin; Next rewrites `/api/:path*` to this destination
server-side. A preview deployment therefore builds, but its login calls cannot reach a
laptop. When the API is hosted, replace the value with the real HTTPS origin in both
preview and production, enable `main`, and redeploy.

## Why the API is not on Vercel

The API is a long-lived NestJS process with a Postgres pool, RLS session settings, optional
Redis/BullMQ workers, and in-process AI jobs. That does not fit a serverless request model
well. Host it on Render/Railway/Fly/Neon as described in `DEPLOY.md`; keep the web app on
Vercel.

## Local parity

```bash
# Build exactly as Vercel does
NEXT_PUBLIC_API_URL=http://localhost:4000 vercel build --yes

# Preview deploy (protected by Vercel SSO by default)
vercel deploy --yes

# Inspect the project
vercel project inspect rupashree-sahayak
```

## Rollback

- Vercel keeps previous deployments; promote the previous one from the dashboard.
- Re-enable/disable production with `git.deploymentEnabled.main` in `apps/web/vercel.json`.
- The web build has no database migration; API rollback is independent.

## Remaining limitation

Vercel build checks are not a full CI replacement. Until API/Playwright run in a hosted
pipeline, the release gate remains:

```bash
pnpm run doctor
pnpm lint
pnpm typecheck
pnpm build
pnpm test            # disposable DB
pnpm test:e2e        # production build + disposable DB
```

Record the results in the PR template and `docs/release/RELEASE_NOTES.md`.
