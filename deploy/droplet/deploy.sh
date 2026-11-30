#!/usr/bin/env bash
# Deploy the Rupashree API on the droplet.
#
# Safe defaults:
#   - resets the checkout to origin/main (override with DEPLOY_REF=<sha> to roll back)
#   - runs migrations, never seed
#   - never prints environment values
#
# Usage: sudo /opt/rupashree/deploy.sh
# Rollback: sudo DEPLOY_REF=<good-sha> /opt/rupashree/deploy.sh
set -euo pipefail

APP_DIR=/opt/rupashree
REPO_DIR="$APP_DIR/repo"
COMPOSE_FILE="$APP_DIR/docker-compose.yml"
SERVICE=rupashree-api
READY_URL=http://127.0.0.1:4001/ready
LOCK_FILE=/run/lock/rupashree-deploy.lock
DEPLOY_REF="${DEPLOY_REF:-origin/main}"

# One deploy at a time. Wait for an in-flight run instead of dropping a newer push,
# because each run resets to the latest ref it was given.
mkdir -p "$(dirname "$LOCK_FILE")"
exec 9>"$LOCK_FILE"
if ! flock -w 600 9; then
  echo "deploy: another deploy still holds the lock after 10 minutes; aborting" >&2
  exit 1
fi

for command in docker git curl flock; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "deploy: required command not found: $command" >&2
    exit 1
  fi
done

if [ ! -f "$APP_DIR/.env" ]; then
  echo "deploy: missing $APP_DIR/.env" >&2
  exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
  echo "deploy: missing $COMPOSE_FILE" >&2
  exit 1
fi

# The compose file joins the existing Kompact network; never create a look-alike.
if ! docker network inspect kompact_default >/dev/null 2>&1; then
  echo "deploy: docker network kompact_default is missing; start the Kompact stack first" >&2
  exit 1
fi

cd "$APP_DIR"

# The repo is private; use the read-only deploy key even when this runs from systemd.
export GIT_SSH_COMMAND="ssh -i /opt/rupashree/deploy_key -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"

echo "deploy: fetching origin"
GIT_TERMINAL_PROMPT=0 git -C "$REPO_DIR" fetch --prune origin
git -C "$REPO_DIR" reset --hard "$DEPLOY_REF"
echo "deploy: building $SERVICE at $(git -C "$REPO_DIR" rev-parse --short HEAD)"

# Build before touching the running container so a broken build leaves the pilot online.
docker compose -f "$COMPOSE_FILE" build "$SERVICE"

echo "deploy: running migrations"
docker compose -f "$COMPOSE_FILE" run --rm --no-deps "$SERVICE" \
  node apps/api/dist/db/migrate.js

echo "deploy: starting $SERVICE"
docker compose -f "$COMPOSE_FILE" up -d --no-deps "$SERVICE"

echo "deploy: waiting up to 60s for $READY_URL"
for attempt in $(seq 1 60); do
  if curl -fsS -o /dev/null --max-time 2 "$READY_URL" 2>/dev/null; then
    echo "deploy: ready after ${attempt}s"
    exit 0
  fi
  sleep 1
done

echo "deploy: not ready after 60s; recent $SERVICE logs follow" >&2
docker compose -f "$COMPOSE_FILE" logs --tail=120 "$SERVICE" >&2 || true
exit 1
