#!/usr/bin/env bash
set -euo pipefail
test "$(node -v)" = v24.24.0
test "$(npm -v)" = 11.21.3
test "$(rustc --version | cut -d' ' -f2)" = 1.99.0
stellar --version | grep -q '^stellar 30\.1\.0 '
node tools/verify-locks.mjs
cargo fetch --locked
export CARGO_NET_OFFLINE=true
cargo fmt --all --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
stellar contract build --locked
npm ci --ignore-scripts
npm run lint
npm run build
npm test
mkdir -p target/release-info
npm sbom --sbom-format=cyclonedx --include=dev > target/release-info/npm.cdx.json
cargo metadata --format-version 1 --locked > target/release-info/cargo.json
cargo tree --locked --target wasm32v1-none --edges normal > target/release-info/guest.txt
sha256sum target/wasm32v1-none/release/lumonautica.wasm > target/release-info/wasm.sha256
find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > target/release-info/web.sha256
git rev-parse HEAD > target/release-info/revision
git diff --exit-code -- Cargo.lock package-lock.json Cargo.toml contract/Cargo.toml package.json
