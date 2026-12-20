#!/usr/bin/env bash
set -euo pipefail
export POSTGRES_PASSWORD
POSTGRES_PASSWORD="$(node -e 'console.log(require("node:crypto").randomBytes(24).toString("hex"))')"
db=$(docker run --rm -d --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_PASSWORD postgres@sha256:a21b89cba8b1d2fde2c32d6bf5b50d540ab370ac05e93dfc63ad36a8893341ae)
trap 'docker stop --time 2 "$db" >/dev/null' EXIT
port=$(docker port "$db" 5432/tcp)
for attempt in {1..30}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
export ISOLATED_PG_URL="postgresql://postgres:$POSTGRES_PASSWORD@$port/postgres"
npm test
if [[ -n "${LOCAL_LEDGER_PORT:-}" ]]; then node tests/ledger.ts; fi
