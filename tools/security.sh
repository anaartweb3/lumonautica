#!/usr/bin/env bash
set -euo pipefail

# CI selects individual checks. The local release gate always calls this without arguments.
testnet_review=0
if [[ $# == 1 && ${1:-} == --accept-testnet-host-advisories ]]; then
  testnet_review=1
  shift
fi
if (( $# == 0 )); then
  set -- locks npm-advisories npm-signatures rustsec secrets
fi

check() {
  case "$1" in
    locks) node tools/verify-locks.mjs ;;
    npm-advisories) npm audit --include=dev --audit-level=high ;;
    npm-signatures) npm audit signatures ;;
    rustsec)
      cargo-audit audit --version | grep -Eq ' 0\.23\.0$' || return 1
      if (( testnet_review )); then
        node tools/testnet-rustsec.ts
      else
        cargo-audit audit
      fi
      ;;
    secrets)
      test "$(gitleaks version)" = 8.30.1 && gitleaks git --redact --no-banner .
      ;;
    *) echo "Unknown security check: $1" >&2; return 2 ;;
  esac
}

status=0
for name in "$@"; do
  echo "Running $name"
  if ! check "$name"; then
    echo "Failed security check: $name" >&2
    status=1
  fi
done
exit "$status"
