# Pilot deployment checklist (demo data)

Use this after the code gate is green. It is the external half of
`docs/release/PILOT_READINESS.md`. Demo data only; no real Aadhaar, EPIC, account number,
phone, or applicant identity.

## 1. Database

1. Create Postgres 16 (Neon, Render, or a managed VM).
2. Create the owner and the restricted app role:

```sql
CREATE ROLE rupashree_app LOGIN PASSWORD '<app-password>' NOSUPERUSER NOBYPASSRLS;
```

3. Set:

```text
DATABASE_ADMIN_URL=postgres://OWNER:<password>@HOST/DB?sslmode=require
DATABASE_URL=postgres://rupashree_app:<app-password>@HOST/DB?sslmode=require
APP_DB_PASSWORD=<app-password>
```

4. From a checkout with those variables:

```bash
pnpm db:migrate
pnpm db:seed        # once; wipes and reseeds demo data
```

5. Confirm the app role cannot bypass RLS:

```sql
SELECT current_user, r.rolsuper, r.rolbypassrls
FROM pg_roles r WHERE r.rolname = current_user;
```

## 2. API host

Use the root `Dockerfile` on Render/Railway/Fly, or a native Node service:

```bash
pnpm install --frozen-lockfile
pnpm --filter @rupashree/shared build
pnpm --filter @rupashree/api build
node apps/api/dist/db/migrate.js
node apps/api/dist/main.js
```

Environment:

```text
DATABASE_URL=...              # rupashree_app
DATABASE_ADMIN_URL=...        # owner
JWT_SECRET=<32+ random chars>
APP_DB_PASSWORD=...
WEB_ORIGIN=https://<web-host>
AI_ENABLED=true|false
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
REDIS_URL=                    # optional
PORT=4000
NODE_ENV=production
LOGIN_MAX_ATTEMPTS=5
LOGIN_WINDOW_MINUTES=15
LOGIN_LOCK_MINUTES=15
SUGGESTION_DAILY_LIMIT=50
```

Seed once, from a shell on the service, never on boot.

Health: `GET /health` → `{ ok: true }`.
Readiness: `GET /ready` → 200 when the DB responds, 503 otherwise.

## 3. Web host (Vercel)

1. Project `rupashree-sahayak`, Root Directory `apps/web`.
2. Set `NEXT_PUBLIC_API_URL=https://<api-host>` for Production and Preview.
3. Set `WEB_ORIGIN=https://<web-host>` on the API.
4. Enable production in `apps/web/vercel.json`:

```json
"git": { "deploymentEnabled": { "main": true } }
```

5. Deploy. The browser calls `/api` on the web origin; Next proxies to the API. The cookie
   stays same-site, so both hosts should be under the same registrable domain or the proxy
   must remain in place.

## 4. Smoke

```bash
curl -fsS https://<api-host>/health
curl -fsS https://<api-host>/ready
curl -sI https://<web-host>/login | grep -i -E 'content-security-policy|strict-transport|x-content-type'
```

Browser:

- [ ] Login as receiver/enquiry/bdo with rotated passwords.
- [ ] One file: receipt → scrutiny → assign → enquiry → sanction → send for payment → paid.
- [ ] Return, override, reject, and send-back paths.
- [ ] Chakdaha cannot see Haringhata.
- [ ] Enquiry officer sees only assigned files.
- [ ] Offline submit queues and retries after re-login.
- [ ] Model off: authored Bangla fallback.
- [ ] Model on: draft appears as a draft, not a decision.
- [ ] History is complete and append-only.
- [ ] `/ready` fails when the DB is stopped (test on staging).

## 5. Ops

- Take a backup; restore it into a scratch DB; compare row counts.
- Configure alerts: 5xx >1% for 5 min, login failures >20% for 5 min, DB pool saturation,
  stuck `PENDING` suggestions, CSP violations.
- Rotate demo passwords and `JWT_SECRET` before anyone outside the team gets the URL.
- Replace `[LIVE_URL]` in `README.md`; regenerate screenshots.
- Record the deployment digest and the rollback image.

## 6. Rollback

- Revert to the previous image digest.
- No schema rollback unless a migration shipped; restore the pre-migration snapshot.
- Never seed to "fix" production.
- `AI_ENABLED=false` is the safe model rollback.
- Unset `REDIS_URL` to fall back to inline jobs.
