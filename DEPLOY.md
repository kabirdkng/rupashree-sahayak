# Deploying রূপশ্রী সহায়ক

The app is two processes and a Postgres database. Redis is optional. A model key is optional. With neither, the site still does the whole workflow and shows the hand-written Bangla copy.

Do this on a private machine first if you can. The seed passwords are for a demo, and the data is fake. Change `JWT_SECRET` before anyone else can open it. Do not point this at real applicant data.

## The deployed demo

| Piece | Host | Notes |
|---|---|---|
| Web | Vercel, `https://rupashree-sahayak.vercel.app` | Next.js App Router; browser calls `/api/*` on this origin |
| API | Existing DigitalOcean droplet, `https://kompact.app/rupashree-api` | NestJS container, path-only Caddy route, no new domain |
| Database | Neon Postgres | API connects as the restricted `rupashree_app` role; owner runs migrations |
| Redis | existing Kompact Redis, logical DB 1 | `REDIS_URL=redis://redis:6379/1`, `AI_QUEUE=redis`; keys are prefixed `bull:rupashree-ai:*` |
| Model | OpenAI-compatible | `AI_ENABLED=true` in the demo; the key stays in the droplet env file |

The browser never talks to the API host directly. Next rewrites `/api/:path*` to the API, so the `rupashree_session` cookie stays same-site and CSP stays `connect-src 'self'`. `WEB_ORIGIN` on the API must include the Vercel production origin exactly, or cookie-authenticated writes get a 403.

Health checks:

```bash
curl -fsS https://kompact.app/rupashree-api/health
curl -fsS https://kompact.app/rupashree-api/ready
```

### Each push to `main`

- **Frontend:** Vercel builds and promotes a production deployment from `main`.
- **Backend:** GitHub sends the push webhook to `https://kompact.app/rupashree-hook`.
  The webhook verifies the HMAC, runs `/opt/rupashree/deploy.sh` on the droplet, fetches
  `origin/main`, rebuilds the API image, runs migrations, restarts the container, and
  waits for `/ready`.
- **Logs:** `journalctl -u rupashree-webhook` for deliveries and
  `/opt/rupashree/deploy.log` for the deploy. The bundle is in `deploy/droplet/`.

Redis uses the existing Kompact Redis container on a separate logical database:

```
REDIS_URL=redis://redis:6379/1
AI_QUEUE=redis
```

Keys are prefixed `bull:rupashree-ai:*`, so they do not collide with Kompact's DB 0.
There is no second Redis service and no Upstash cost. Upstash for Redis remains an option
through the Vercel Marketplace, but its free install needs a one-time browser terms
acceptance; after that, replace `REDIS_URL` and redeploy.

## What you need accounts for

- **Postgres.** Neon has a free database, and you can create the second login the app expects. Any Postgres 16 works.
- **The API.** A small container host. The demo uses an existing DigitalOcean droplet; Render, Railway, or Fly work too. The container in the root `Dockerfile` is this service.
- **The web app.** Vercel is the easy one. It builds the Next.js app.
- **Optional Redis.** Upstash or the Redis that comes with the API host. If you skip it, set nothing for `REDIS_URL`. Jobs then run inside the API process.
- **Optional model.** Any OpenAI-compatible chat endpoint. Leave `LLM_API_KEY` empty to stay on the fallbacks.

## 1. Database

Create a database and a restricted login. The owner runs migrations. The API connects as `rupashree_app`, which cannot see another block's rows.

On Neon, open the SQL editor as the owner and run:

```sql
CREATE ROLE rupashree_app LOGIN PASSWORD 'choose-a-password' NOSUPERUSER NOBYPASSRLS;
```

Use a real password, not the local demo one. Then set:

```
DATABASE_ADMIN_URL=postgres://OWNER:PASSWORD@HOST/DB?sslmode=require
DATABASE_URL=postgres://rupashree_app:PASSWORD@HOST/DB?sslmode=require
```

`DATABASE_ADMIN_URL` is the owner. `DATABASE_URL` is `rupashree_app`. Row-level security does nothing if the API connects as the owner, because the owner bypasses it.

From a checkout, with those two variables exported:

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
```

Migrate and seed build the shared package first. Set `APP_DB_PASSWORD` to the same password you put in `DATABASE_URL` for `rupashree_app`. Migrate creates that login only when `APP_DB_PASSWORD` is set, and only then does it change an existing login's password. Production refuses to migrate or boot without it. Set `JWT_SECRET` to at least 32 random characters. Production exits if it is shorter or if it is one of the sample strings from this file or the README (`change-me`, `change-me-to-a-long-random-string`, `put-a-long-random-string-here`). Set `POSTGRES_PASSWORD` yourself for Docker Compose. Compose does not supply one.

Seed once. Running it again wipes the tables and puts the demo block back. After that, change is normal use of the app, not another seed.

## 2. API

Build and run `apps/api`. The root `Dockerfile` does this. Set:

```
DATABASE_URL=...            # rupashree_app
DATABASE_ADMIN_URL=...      # owner
JWT_SECRET=a-long-random-string
WEB_ORIGIN=https://your-web-host.example
AI_ENABLED=true
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
PORT=4000
```

`WEB_ORIGIN` is the web app's origin. Several origins can be comma-separated. The browser calls `/api` on the web origin, and Next proxies that to the API, so cookies stay same-site; keep `WEB_ORIGIN` exact for direct API clients, CORS, and the cookie Origin check.

Login sets the session as an HttpOnly cookie (`rupashree_session`, `SameSite=Lax`, 12 hours) and adds `Secure` when `NODE_ENV=production`. CORS uses `credentials: true` with exactly this origin list, so give the exact scheme, host, and port, with no trailing slash and no `*`. A cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` that carries a foreign `Origin` is rejected with 403. CLI callers using `Authorization: Bearer` are unaffected. Serve both apps over HTTPS in production; a `Secure` cookie is not sent over plain HTTP. The browser keeps only the display user, so logging in again is the recovery path after the cookie expires.

Put the web and API on the same registrable domain (for example `app.example.com` and `api.example.com`), or proxy the API through the web host. `SameSite=Lax` does not send the cookie from a web page on a different site, such as a `*.vercel.app` web app calling a `*.onrender.com` API.

The web app already proxies `/api/:path*` to `NEXT_PUBLIC_API_URL` through `next.config.ts`. Browsers therefore call the web origin only, the session cookie is same-site, and CORS is not involved in the normal UI. Direct API clients still use `WEB_ORIGIN` and bearer tokens.

Leave `LLM_API_KEY` empty until you want the model. `AI_ENABLED=false` forces the fallbacks even if a key is present.

Health check: `GET /health` returns `{ "ok": true }` in production. Outside production it also returns
`"ai": "fallback"|"model"` and `"jobs": "inline"|"redis"` for local debugging.

On Render, use the root Dockerfile, or a native Node service with:

```bash
pnpm install --frozen-lockfile
pnpm --filter @rupashree/shared build
pnpm --filter @rupashree/api build
node apps/api/dist/db/migrate.js
node apps/api/dist/main.js
```

Run the seed command once, from a shell on the same service, not on every boot.

## 3. Web

The browser needs the API address at **build** time.

```
NEXT_PUBLIC_API_URL=https://kompact.app/rupashree-api
```

On Vercel, set the project to this repo. Root Directory `apps/web`, install command
`cd ../.. && pnpm install --frozen-lockfile`, build command
`cd ../.. && pnpm vercel-build`.

This repo ships `apps/web/vercel.json` and a Vercel project with Root Directory
`apps/web`, Node 22, and the build gate `pnpm vercel-build` (lint + typecheck + shared/web
unit tests + Next build). Set `NEXT_PUBLIC_API_URL` to the real HTTPS API origin before the
production build. Vercel stores it as a sensitive variable, so `vercel env pull` shows it
as empty even when the build receives the value.

Output is the Next.js default. If Vercel asks for the root, keep it at the repository root so the shared package is visible. Set `NEXT_PUBLIC_API_URL` in the Vercel project before the first build. Changing it later means building again.

## 4. One box, with Docker

From a machine with Docker:

```bash
cp .env.example .env
# set JWT_SECRET and the two database passwords; leave NEXT_PUBLIC_API_URL as it is
docker compose up -d --build
docker compose run --rm api node apps/api/dist/db/seed.js
```

Postgres and Redis come up with the demo passwords from `.env.example`. The API listens on 4000 and the web app on 3000. The web image is built with `DOCKER_BUILD=1`, which is the only place the Next.js standalone output is turned on. Inside Compose, the web server proxies `/api` to `http://api:4000`; the browser only sees port 3000. Do not reuse the `.env.example` `NEXT_PUBLIC_API_URL=http://localhost:4000` for a container build: inside the web container, that points at itself.

`docker compose up` migrates. It does not seed. Seed is the second command, and it replaces whatever is in the database.

## 5. After it is up

Log in with the three seeded users (see the README). Click through one file as the receiving officer, then the enquiry officer, then the BDO.

Set `WEB_ORIGIN` on the API to the exact web origin (comma-separated if there is more than one, as in the demo: the canonical Vercel alias and the project alias). A mismatch only breaks cookie-authenticated writes, so login and the queue can look healthy while every decision returns 403.

Before this is used for anything other than the demo, change the seed passwords and `JWT_SECRET`, and do not load real Aadhaar, EPIC, or bank account numbers. The demo stores only the last four digits of an account, and those four digits are not sent to the model.
