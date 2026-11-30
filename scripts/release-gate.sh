#!/usr/bin/env bash
# Release gate wrapper for রূপশ্রী সহায়ক.
#
#   ./scripts/release-gate.sh safe   # install, doctor, lint, typecheck, build
#   ALLOW_DESTRUCTIVE_DB=1 ./scripts/release-gate.sh full
#                                    # + migrate, seed, tests, e2e on a disposable DB
#
# `full` WIPES and RESEEDS the database in .env. Never run it against data you
# want to keep. CI is still the authoritative run.

set -euo pipefail

MODE="${1:-safe}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

step() {
  printf '\n== %s ==\n' "$1"
}

warn() {
  printf 'WARN: %s\n' "$1" >&2
}

if [[ "$MODE" != "safe" && "$MODE" != "full" ]]; then
  echo "Usage: $0 [safe|full]" >&2
  exit 2
fi

step "Toolchain"
node --version
pnpm --version

step "Install (frozen lockfile)"
pnpm install --frozen-lockfile

step "Environment doctor"
if pnpm run doctor; then
  echo "doctor: ok"
else
  warn "pnpm run doctor did not pass. Safe checks continue; full checks need a working database."
fi

step "Lint"
pnpm lint

step "Typecheck"
pnpm typecheck

step "Clean stale web build output"
rm -rf apps/web/.next

step "Production build"
pnpm build

if [[ "$MODE" == "full" ]]; then
  if [[ "${ALLOW_DESTRUCTIVE_DB:-}" != "1" ]]; then
    echo
    echo "Refusing full gate: set ALLOW_DESTRUCTIVE_DB=1 and point DATABASE_* at a disposable database." >&2
    echo "The test suite wipes and reseeds the configured database." >&2
    exit 2
  fi

  step "Migrate (disposable DB)"
  pnpm db:migrate

  step "Seed (DESTRUCTIVE: wipes and reseeds)"
  pnpm db:seed

  step "Tests (DESTRUCTIVE: reseeds)"
  pnpm test

  step "Playwright browser"
  pnpm --filter @rupashree/web exec playwright install --with-deps chromium

  step "E2E (needs the production build above)"
  pnpm test:e2e
fi

if [[ -n "${WEB_URL:-}" ]]; then
  step "Header smoke: ${WEB_URL}/login"
  if curl -fsSI "${WEB_URL}/login" | sed -n '1,25p'; then
    if ! curl -fsSI "${WEB_URL}/login" | grep -qi '^content-security-policy:'; then
      warn "CSP header is missing on ${WEB_URL}/login"
    fi
  else
    warn "Could not reach ${WEB_URL}/login"
  fi
fi

if [[ -n "${API_URL:-}" ]]; then
  step "Health smoke: ${API_URL}/health"
  if ! curl -fsS "${API_URL}/health"; then
    warn "Could not reach ${API_URL}/health"
  fi
  printf '\n'
fi

step "Done (${MODE})"
