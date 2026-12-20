#!/usr/bin/env bash
set -euo pipefail
ledger=$(docker run --rm -d -p 127.0.0.1::8000 stellar/quickstart@sha256:f8dd0c79f27b65a943e4038d4749189a2d28b11fbc573f0fd3b7cb44d81bf6c9 --local --enable rpc)
trap 'docker stop --time 3 "$ledger" >/dev/null' EXIT
port=$(docker port "$ledger" 8000/tcp)
export LOCAL_LEDGER_PORT="${port##*:}"
bash tools/database-test.sh
