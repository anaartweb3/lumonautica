#!/usr/bin/env bash
# web/vercel.json starts this with a clean environment. Keep runtime secrets
# out of npm, toolchain installation, Vite, and any build-time dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
export RUNNER_TEMP="$PWD/.local" GITHUB_PATH="$PWD/.local/node-path"
case "${1:-}" in
  install)
    mkdir -p "$RUNNER_TEMP"
    : > "$GITHUB_PATH"
    bash tools/ci-toolchain.sh npm
    ;;
  build) ;;
  *) echo "Usage: bash tools/vercel.sh install|build" >&2; exit 2 ;;
esac
export PATH="$(head -n 1 "$GITHUB_PATH"):$PATH"
node tools/verify-locks.mjs
if [[ "$1" == install ]]; then
  npm ci --include=dev --ignore-scripts
  # Compile before Vercel traces the function. Its Node builder can expect
  # TypeScript's old JS compiler API, which is absent from TypeScript 7.
  npm run build:api
else
  npm run audit
  npm run build -- --outDir dist
fi
