#!/usr/bin/env bash
# Manual operator command. There is deliberately no deployment step in CI.
set -euo pipefail
: "${APPROVED_TESTNET_REVISION:?Missing separately approved revision}"
: "${APPROVED_WASM_SHA256:?Missing reviewed Wasm digest}"
: "${TESTNET_SOURCE_ALIAS:?Missing local Stellar identity alias}"
: "${TESTNET_ADMIN:?Missing public administrator}"
: "${TESTNET_RECIPIENT:?Missing public fee recipient}"
[[ "$TESTNET_SOURCE_ALIAS" =~ ^[a-z][a-z0-9_-]{0,29}$ ]]
test "$(git rev-parse HEAD)" = "$APPROVED_TESTNET_REVISION"
test -z "$(git status --porcelain)"
node --input-type=module -e 'import {StrKey} from "@stellar/stellar-sdk";for(const v of [process.env.TESTNET_ADMIN,process.env.TESTNET_RECIPIENT])if(!StrKey.isValidEd25519PublicKey(v))process.exit(1)'
bash tools/build.sh
bash tools/security.sh
wasm=target/wasm32v1-none/release/lumonautica.wasm
test "$(sha256sum "$wasm" | cut -d' ' -f1)" = "$APPROVED_WASM_SHA256"
stellar contract deploy --wasm "$wasm" --source-account "$TESTNET_SOURCE_ALIAS" \
  --rpc-url https://soroban-testnet.stellar.org --network-passphrase 'Test SDF Network ; September 2015' -- \
  --admin "$TESTNET_ADMIN" --recipient "$TESTNET_RECIPIENT" \
  --network cee0302d59844d32bdca915c8203dd44b33fbb7edc19051ea37abedf28ecd472
