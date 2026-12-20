#!/usr/bin/env bash
set -euo pipefail
node tools/verify-locks.mjs
test "$(gitleaks version)" = 8.30.1
cargo-audit audit --version | grep -q '0\.23\.0'
gitleaks git --redact --no-banner .
npm run audit
# Keep upstream native-test advisories visible. Never auto-ignore unresolved findings.
cargo-audit audit
