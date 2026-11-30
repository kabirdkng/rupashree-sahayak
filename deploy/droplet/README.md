# Rupashree API on the existing DigitalOcean droplet

Pilot path for this repo:

- **Web** stays on Vercel.
- **API** runs in Docker on the existing droplet, at `https://kompact.app/rupashree-api`.
- **Caddy** on the droplet (already serving `kompact.app`) adds two path-only routes.
- **Database** is Neon free (external). No Postgres container here.
- **Redis** uses the existing Kompact Redis container on logical DB 1
  (`redis://redis:6379/1`, `AI_QUEUE=redis`); no separate service or Upstash cost.
- **Deploys** run from the `deploy/droplet` bundle: `deploy.sh` for a manual or
  webhook-triggered release, `webhook.mjs` behind systemd for pushes to `main`.

The browser never calls the droplet directly. It calls `/api/*` on the Vercel origin, and
Next proxies to `NEXT_PUBLIC_API_URL` (`https://kompact.app/rupashree-api`). The session
cookie therefore stays same-site and no extra CORS origin is involved.

## Layout on the droplet

| Path | What it is |
|---|---|
| `/opt/rupashree/repo` | Git checkout, SSH deploy key, read-only |
| `/opt/rupashree/.env` | API secrets (database, JWT, web origin), `0600` |
| `/opt/rupashree/webhook.env` | `WEBHOOK_SECRET` and port for the webhook only, `0600` |
| `/opt/rupashree/docker-compose.yml` | From `deploy/droplet/docker-compose.yml` |
| `/opt/rupashree/deploy.sh` | From `deploy/droplet/deploy.sh`, `0755` |
| `/opt/rupashree/webhook.mjs` | From `deploy/droplet/webhook.mjs` |
| `/opt/rupashree/deploy.log` | Created by the webhook; no env values are written |
| `/opt/kompact/ops/caddy/Caddyfile` | Existing Kompact Caddy config (edited here) |

The three tool files are copied out of the checkout, not symlinked, so a `git reset` on
`repo` cannot change what runs as root. Re-copy them when this bundle changes.

## 1. Prerequisites

On the droplet:

```bash
docker compose version        # v2 required
docker --version
node --version                # 20+ for webhook.mjs
git --version
curl --version
flock --version               # util-linux
gh --version                  # only to create the webhook
```

Ports `4001` and `4002` must be free on the host, and the Kompact Docker network must
already exist (the API joins it so Caddy can reach it by service name):

```bash
ss -ltnp | grep -E ':(4001|4002)\b' || echo 'free'
docker network inspect kompact_default >/dev/null && echo 'network present'
```

## 2. Database (Neon)

1. Create a Neon project and database. Leave the default owner role as the admin login.
2. In the Neon SQL editor (as the owner), create the restricted role:

```sql
CREATE ROLE rupashree_app LOGIN PASSWORD '<app-password>' NOSUPERUSER NOBYPASSRLS;
```

3. Copy both connection strings from the Neon console:
   - **Pooled** host (contains `-pooler`) → `DATABASE_URL`, with user `rupashree_app`.
   - **Direct/unpooled** host → `DATABASE_ADMIN_URL`, with the owner role.
4. Both URLs keep `?sslmode=require`. URL-encode special characters in passwords.
5. `DATABASE_URL` and `DATABASE_ADMIN_URL` must use different roles, or the API refuses
   to boot (`RLS is not enforced: ...`).

Migrations and the one-time seed use `DATABASE_ADMIN_URL`; the running API reads
`DATABASE_URL` as `rupashree_app` and never falls back to the owner.

## 3. Create `/opt/rupashree` and the checkout

Read-only deploy key (no write access, no personal token on the box):

```bash
sudo mkdir -p /opt/rupashree
sudo install -d -m 700 /root/.ssh
sudo ssh-keygen -t ed25519 -N '' -C 'rupashree-deploy' -f /root/.ssh/rupashree_deploy
sudo cat /root/.ssh/rupashree_deploy.pub
```

Add that public key in GitHub → repository → **Settings → Deploy keys → Add deploy key**,
read-only, not write-enabled. Then trust GitHub's host key and pin the key for
`github.com`:

```bash
sudo ssh-keyscan -H github.com >> /root/.ssh/known_hosts
# Compare the scanned key with the fingerprints GitHub publishes; do not skip this.
sudo tee -a /root/.ssh/config >/dev/null <<'EOF'
Host github.com
  IdentityFile /root/.ssh/rupashree_deploy
  IdentitiesOnly yes
EOF
sudo chmod 600 /root/.ssh/config
sudo git clone git@github.com:kabirdkng/rupashree-sahayak.git /opt/rupashree/repo
sudo git -C /opt/rupashree/repo remote -v    # must be the SSH URL
```

Copy the bundle files into place:

```bash
sudo cp /opt/rupashree/repo/deploy/droplet/docker-compose.yml /opt/rupashree/docker-compose.yml
sudo cp /opt/rupashree/repo/deploy/droplet/deploy.sh          /opt/rupashree/deploy.sh
sudo cp /opt/rupashree/repo/deploy/droplet/webhook.mjs        /opt/rupashree/webhook.mjs
sudo cp /opt/rupashree/repo/deploy/droplet/README.md          /opt/rupashree/README.md
sudo chmod 755 /opt/rupashree/deploy.sh
```

## 4. Environment files

Two files, so the API container never receives the webhook secret.

`/opt/rupashree/.env` — read by compose as the service `env_file`:

```bash
sudo cp /opt/rupashree/repo/deploy/droplet/.env.example /opt/rupashree/.env
sudo chmod 600 /opt/rupashree/.env
openssl rand -hex 32     # JWT_SECRET
sudoedit /opt/rupashree/.env
```

Fill, at minimum:

- `DATABASE_URL`, `DATABASE_ADMIN_URL`, `APP_DB_PASSWORD` (same password as in the URL).
- `JWT_SECRET`: 32+ random characters. Sample strings from the repo are refused.
- `WEB_ORIGIN`: the exact Vercel production origin, e.g. `https://rupashree-sahayak.vercel.app`.
  No trailing slash, no `*`.
- For this demo, set `AI_ENABLED=true` and a model key. Use `REDIS_URL=redis://redis:6379/1` with `AI_QUEUE=redis`, or leave `REDIS_URL` empty to run jobs inline.

`/opt/rupashree/webhook.env` — read only by `rupashree-webhook.service`:

```bash
sudo cp /opt/rupashree/repo/deploy/droplet/webhook.env.example /opt/rupashree/webhook.env
sudo chmod 600 /opt/rupashree/webhook.env
openssl rand -hex 32     # WEBHOOK_SECRET
sudoedit /opt/rupashree/webhook.env
```

Set `WEBHOOK_SECRET` to that value and give GitHub the same string in section 7.
`WEBHOOK_PORT` defaults to `4002`; `WEBHOOK_HOST` defaults to `127.0.0.1`, but the
Caddy bridge route needs `0.0.0.0` plus the UFW rule above. Change the Caddy snippet too
if you move the port.

Never commit either file, and never paste them into a ticket or chat. `docker compose config`
prints the merged API values, so avoid it on the droplet (or redirect to a file you delete).

## 5. First deploy

```bash
cd /opt/rupashree
sudo docker compose build rupashree-api
sudo docker compose run --rm --no-deps rupashree-api node apps/api/dist/db/migrate.js
sudo docker compose run --rm --no-deps rupashree-api node apps/api/dist/db/seed.js   # ONCE
sudo docker compose up -d rupashree-api
sudo docker compose ps
curl -fsS http://127.0.0.1:4001/health
curl -fsS http://127.0.0.1:4001/ready
```

`apps/api/dist/db/seed.js` **wipes and reseeds the demo block**. Run it exactly once, on a
fresh demo database. Never seed to fix production, and never wire it into a boot path or
the deploy script.

If `/ready` returns 503, the API cannot reach Neon or the RLS boundary check failed; check
`docker compose logs --tail=100 rupashree-api`.

## 6. Caddy (path-only, no new domain)

Two different upstreams, for two different reasons:

- `/rupashree-api/*` → `rupashree-api:4000`, resolved on the shared `kompact_default`
  network. Caddy is already on it, and the API joins it via `networks: [kompact]`, so no
  host port, `host.docker.internal`, or `extra_hosts` is involved.
- `/rupashree-hook` → `172.18.0.1:4002`, the `kompact_default` bridge gateway. The webhook
  runs on the host under systemd, binds `WEBHOOK_HOST=0.0.0.0`, and UFW allows port 4002
  only from `172.18.0.0/16`:

```bash
sudo ufw allow from 172.18.0.0/16 to any port 4002 proto tcp
```

No `extra_hosts` entry is needed.

Back up, edit, validate, reload — do not restart the whole stack unless reload fails:

```bash
CADDYFILE=/opt/kompact/ops/caddy/Caddyfile
sudo cp "$CADDYFILE" "$CADDYFILE.bak.$(date +%Y%m%d%H%M%S)"
sudoedit "$CADDYFILE"
# Paste the two blocks from /opt/rupashree/repo/deploy/droplet/Caddyfile.snippet
# inside the kompact.app site block, BEFORE the existing
#   handle { reverse_proxy app:3000 }
```

```bash
CADDY_CONTAINER=$(sudo docker ps --format '{{.Names}}' | grep -m1 caddy)
sudo docker exec "$CADDY_CONTAINER" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo docker exec "$CADDY_CONTAINER" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

If the container's config path or admin endpoint differs, read it from
`docker inspect "$CADDY_CONTAINER"` and adjust the two commands. `caddy fmt --diff <file>`
only checks formatting; it does not validate a Caddyfile.

Check the shared network path before blaming Caddy — this is the same resolution Caddy uses:

```bash
sudo docker run --rm --network kompact_default curlimages/curl \
  -fsS http://rupashree-api:4000/ready
```

Public check:

```bash
curl -fsS https://kompact.app/rupashree-api/health
curl -fsS https://kompact.app/rupashree-api/ready
```

## 7. GitHub push webhook

Run as a user with `gh` authenticated for the repository, from any machine. This reads the
secret without echoing it and does not put it in shell history:

```bash
printf 'webhook secret: '; read -rs WEBHOOK_SECRET; echo
gh api repos/kabirdkng/rupashree-sahayak/hooks --input - <<JSON
{"name":"web","active":true,"events":["push"],
 "config":{"url":"https://kompact.app/rupashree-hook",
           "content_type":"json",
           "secret":"$WEBHOOK_SECRET",
           "insecure_ssl":"0"}}
JSON
unset WEBHOOK_SECRET
```

The same secret must be `WEBHOOK_SECRET` in `/opt/rupashree/webhook.env`, not in the API
`.env`.

- Only `push` events are subscribed. The receiver accepts only `refs/heads/main`.
- `content_type` is `json` so the signature covers the exact body.
- Test delivery: `gh api repos/kabirdkng/rupashree-sahayak/hooks/<hook-id>/pings -X POST`
  → the webhook logs `ignored event=ping`, returns 202, and does not deploy.

## 8. systemd

```bash
sudo install -m 644 /opt/rupashree/repo/deploy/droplet/rupashree-webhook.service /etc/systemd/system/rupashree-webhook.service
sudo install -m 644 /opt/rupashree/repo/deploy/droplet/rupashree-deploy.service  /etc/systemd/system/rupashree-deploy.service
sudo systemctl daemon-reload
sudo systemctl enable --now rupashree-webhook.service
systemctl status rupashree-webhook.service --no-pager
curl -i http://127.0.0.1:4002/health      # 204
journalctl -u rupashree-webhook -n 50 --no-pager
```

`rupashree-webhook.service` runs `webhook.mjs` on `0.0.0.0:4002` (UFW restricts it to the
Kompact network). It reads only
`/opt/rupashree/webhook.env`, so it has no database or JWT values. On a main push it
responds 202 and spawns `/opt/rupashree/deploy.sh` detached, writing output to
`/opt/rupashree/deploy.log`.

`rupashree-deploy.service` is the optional one-shot wrapper for a manual or CI deploy. It
is **not** enabled by default and the webhook does not use it:

```bash
sudo systemctl start --no-block rupashree-deploy.service
journalctl -u rupashree-deploy -f
```

Both units run as `root` because the script uses the Docker socket and `/root/.ssh`.
Do not set `ProtectHome=true`: the deploy checkout authenticates with a key under `/root`.
If a webhook-started deploy fails with permission errors on `/etc` or on Docker config,
drop `ProtectSystem` and `PrivateTmp` from `rupashree-webhook.service`; the `flock` in
`deploy.sh` still prevents overlapping deploys.

## 9. Vercel and origins

Vercel project `rupashree-sahayak`, Root Directory `apps/web`:

- `NEXT_PUBLIC_API_URL=https://kompact.app/rupashree-api` for Production (and Preview if
  you want previews to reach this API). It is baked in at build time, so redeploy after
  changing it.
- `apps/web/vercel.json` keeps `git.deploymentEnabled.main = true`.

On the API, `WEB_ORIGIN` must be the exact Vercel origin. Several origins can be
comma-separated. A cookie-authenticated write with a foreign `Origin` is rejected with 403.

## 10. Smoke tests

```bash
# Droplet, direct loopback
curl -fsS http://127.0.0.1:4001/health
curl -fsS http://127.0.0.1:4001/ready

# Public path through Caddy
curl -fsS https://kompact.app/rupashree-api/health
curl -fsS https://kompact.app/rupashree-api/ready

# Web origin
curl -sI https://<web-host>/login | grep -i -E 'content-security-policy|strict-transport|x-content-type'
```

Browser, on the Vercel URL: log in as receiver, enquiry officer, and BDO; walk one file
from receipt to paid including return, override, reject, and send-back; confirm Chakdaha
cannot see Haringhata and an enquiry officer sees only assigned files; confirm offline
submit queues and retries after re-login; confirm the Bangla fallback renders with the
model off. The full checklist is section 4 of `docs/release/PILOT_DEPLOY.md` in the repo.

## 11. Day-2 operations

Manual deploy (same steps the webhook runs):

```bash
sudo /opt/rupashree/deploy.sh
```

The script takes a `flock`, fetches `origin`, resets to `origin/main`, builds
`rupashree-api:latest`, runs migrations in a one-off container, starts the service, and
waits up to 60s for `/ready`. On failure it prints the last 120 log lines and exits
non-zero. It never seeds and never prints `.env` values.

Logs:

```bash
sudo docker compose -f /opt/rupashree/docker-compose.yml logs -f --tail=100 rupashree-api
sudo tail -f /opt/rupashree/deploy.log
sudo journalctl -u rupashree-webhook -f
```

Rollback (no previous image tag is kept, so roll back the source and rebuild):

```bash
sudo git -C /opt/rupashree/repo log --oneline -5 origin/main
sudo DEPLOY_REF=<good-sha> /opt/rupashree/deploy.sh
```

`DEPLOY_REF` resets the checkout to that commit and redeploys it; the next push to `main`
returns to `origin/main`. Migrations are additive and already applied — never edit or
delete `schema_migrations` rows. If a shipped migration broke data, restore the pre-deploy
Neon snapshot. Never seed to "fix" production.

Rotate `JWT_SECRET` by editing `/opt/rupashree/.env`, then recreating the service; every
session is invalidated:

```bash
sudoedit /opt/rupashree/.env
cd /opt/rupashree && sudo docker compose up -d rupashree-api
```

Rotate `WEBHOOK_SECRET` in `/opt/rupashree/webhook.env`, in the GitHub hook config, then
`sudo systemctl restart rupashree-webhook`.

## 12. Security notes

- **512 MB cap.** `mem_limit: 512m` bounds runtime memory, not build memory. The API is a
  single NestJS process with two `pg` pools and a BullMQ connection to the shared
  `kompact-redis` service on DB 1.
- **Path-only exposure.** Caddy publishes only `/rupashree-api/*` and `/rupashree-hook`.
  There is no new hostname, no new certificate, and no direct public API port.
- **No secrets in git.** `.env` and `webhook.env` are ignored, `0600`, and only placeholders
  live in the `*.example` files. The deploy script never echoes env values or runs `set -x`.
- **Read-only deploy key.** The checkout cannot push. No GitHub token is stored on the box.
- **Webhook trust boundary.** `POST /hook` requires a valid `x-hub-signature-256`
  HMAC-SHA256 over the raw body (timing-safe compare), rejects bodies over 1 MB, accepts
  only `push` on `refs/heads/main`, and logs only event, ref, and commit sha. It binds
  `0.0.0.0:4002`; UFW allows that port only from `172.18.0.0/16`, and Caddy reaches it at
  `172.18.0.1:4002`.
- **Split secrets.** `WEBHOOK_SECRET` lives only in `/opt/rupashree/webhook.env`, read by
  `rupashree-webhook.service`. The API container's `env_file` is `.env`, which no longer
  contains it, so a compromised API process cannot forge webhook deliveries. The reverse is
  also true: the webhook cannot read the database or `JWT_SECRET`.
- **Shared network.** `rupashree-api` joins the external `kompact_default` network with
  `expose: 4000` and still publishes only `127.0.0.1:4001`. The loopback publish exists for
  host-side checks; it is not reachable from the public interface.
- **Container user.** The shared `Dockerfile` does not create a non-root user, so the API
  runs as root inside the container. Treat that as a review finding before production.
- **Shared Redis.** `REDIS_URL=redis://redis:6379/1` uses the existing Kompact Redis on a
  separate logical DB; keys are prefixed `bull:rupashree-ai:*`. If Redis is unavailable,
  the API falls back to inline jobs and the workflow still runs.

## 13. Capacity notes

The droplet is 2 vCPU / 3.8 GB and already runs the Kompact stack. Building the API image
here (`pnpm install` + two TypeScript builds) is the heaviest step and can compete with
Kompact for CPU and memory.

- `mem_limit` caps the API at runtime only. It does not cap `docker build`.
- Build at a low-traffic time, or prune first: `docker builder prune -f`, and keep an eye
  on `docker stats` and `dmesg -T | tail`.
- If builds cause swapping or OOM kills, build elsewhere and load the image (the deploy
  script's build step then becomes unnecessary):

```bash
# Laptop
docker build -t rupashree-api:latest .
docker save rupashree-api:latest | ssh root@<droplet> 'docker load'
# Droplet
sudo git -C /opt/rupashree/repo fetch --prune origin && sudo git -C /opt/rupashree/repo reset --hard origin/main
cd /opt/rupashree && sudo docker compose run --rm --no-deps rupashree-api node apps/api/dist/db/migrate.js
sudo docker compose up -d rupashree-api
```

Do not run that off-box path and `deploy.sh` at the same time; both touch the same checkout
and image tag. A push to `main` will rebuild on the droplet regardless, so prefer fixing
the build capacity before relying on off-box builds.

## 14. Troubleshooting

| Symptom | Check |
|---|---|
| `curl https://kompact.app/rupashree-api/health` → 502 | Caddy cannot resolve or reach `rupashree-api:4000`. Run the `curlimages/curl` check from section 6; confirm `docker network inspect kompact_default` lists both the Caddy and `rupashree-api` containers. |
| 502 only after a deploy | The new container has not joined `kompact_default` yet, is unhealthy, or `docker compose up` failed. `docker compose ps` and `docker compose logs --tail=100 rupashree-api`. |
| `docker network kompact_default is missing` from `deploy.sh` | Start the Kompact stack first; the network is external and this bundle never creates it. |
| 404 instead of 502 | The snippet is in the wrong place or after the `handle { ... }` fallback. Caddy matches `handle` blocks in order. |
| `/ready` → 503 | Neon unreachable, wrong `DATABASE_URL`, or the app role/owner roles are the same. `docker compose logs --tail=100 rupashree-api`. |
| API exits at boot with `JWT_SECRET must be ...` | Secret is shorter than 32 characters or a repo sample value. |
| API exits with `RLS is not enforced` | `DATABASE_URL` is not `rupashree_app`, or it equals `DATABASE_ADMIN_URL`. |
| Migration fails with permission denied | `DATABASE_ADMIN_URL` must be the owner; Neon pooled hosts should not run DDL. |
| Webhook 401 | Secret mismatch between GitHub and `WEBHOOK_SECRET`; check `journalctl -u rupashree-webhook`. |
| Webhook 413 for a very large push | Payload exceeded the 1 MB cap. Use a manual `deploy.sh` run, then check the delivery in GitHub's hook page. |
| Webhook 202 but no deploy | `tail -100 /opt/rupashree/deploy.log`; confirm `deploy.sh` is `0755` and owned by root. |
| Deploy says "another deploy still holds the lock" | An earlier run is still building; check `pgrep -af deploy.sh`. |
| Login loops after deploy | `WEB_ORIGIN` does not match the Vercel origin exactly, or `NEXT_PUBLIC_API_URL` was changed without rebuilding on Vercel. |
