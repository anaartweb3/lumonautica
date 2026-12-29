# Review and release status

**The general release gate is blocked.** The [shared site](VERCEL.md) uses the Stellar Testnet contract covered by the [release 8 approval](#deployed-testnet-release). The [Testnet-only exception](#testnet-only-exception) is limited to the approved contract build. Mainnet actions remain disabled.

The hosted service trusts Vercel's request forwarding, production environment isolation and build pipeline, Neon, PostgreSQL access controls and the fixed Stellar Testnet RPC. Review every change on the production branch before pushing. The versioned install and build commands start their subprocesses with only HOME, PATH and CI. The platform and runtime still have access to production credentials. Use dedicated credentials and never add deployer material. The per-IP and receipt concurrency limits apply per warm instance. The database lease coordinates indexers across instances. A hard timeout can delay the next attempt by up to 195 seconds. Free quotas, cold starts, missed schedules and RPC retention gaps can interrupt service. Check the real production hostname, TLS, routing, wallet flow, schema permissions and schedule after publication.

## Threats and trust boundaries

- B01–B06 only run on the Stellar Testnet network ID. They call a fixed pool and factory with pinned executable hashes. The game checks `is_pool`, the asset address at each qualifying reserve index and the authenticated player's positions. B01 requires XLM at index 0 and B02 requires test USDC at index 3. B03 counts those assets plus wETH at 1 and wBTC at 2, once each across supply and collateral. B05 version 2 requires positive collateral in two distinct reviewed reserves. The existing claim key also blocks replay of version 1 awards. B06 requires positive liabilities in a reviewed reserve. No Blend action or token transfer is authorized. The browser also checks the pool’s backstop and the backstop’s factory against the [reviewed Testnet deployment](POST_MVP.md#9-first-external-dapp-integrations). The RPC preview may be stale. Only the ledger claim is authoritative.
- Trust includes Blend’s state, initialization and upgrade history. The v2.1 pool shares code with v2. Address and factory identity matter. Revalidate the identity chain, hashes and reserve bindings before upgrades and after any reset. A missing or changed pool can block Blend quests. Atlas, travel, profiles and Genesis claims do not call Blend. Any positive qualifying balance counts, including pre-existing or short-lived supply. B04 requires a previous B01 or B02 claim and a strictly later ledger timestamp. Both supply and collateral for the corresponding pinned asset must be zero. B04 version 1 also requires an empty liabilities map. Version 2 has no debt requirement and never makes a withdrawal or assesses loan safety. The client warns about [liquidation risk](https://docs.blend.capital/users/lending-borrowing/liquidations) and applies the debt check only for B04 version 1. B07 is retired. The client omits the quest. Release 2 allowed qualifying direct claims. Release 3 disabled them. Keep the stored objective and claim records readable for historical awards. A closed position could also result from liquidation. This establishes neither the cause of the change nor who funded it. Do not extend borrowing incentives to Mainnet. Managing funds on Blend is outside the game’s authorization checks.

- Browsers and indexers may be wrong. The contract checks authorization, origin, graph, roles, membership generation, capacity, balances through the native asset contract, quest evidence and single-use records. The API cannot write game state. There is no XP-grant command. Wallets count addresses. The preview route can be automated.
- The client uses pinned Testnet configuration, an explicit action list, official XDR serialization, simulation and an exact source-account authorization tree. Game calls permit only the displayed native guild creation transfer as a nested payment. Exchange calls have a separate, fixed transfer policy below. The signed transaction hash must match the reviewed one. A pending hash blocks the next submission until ledger reconciliation. Browser storage helps across tabs. The on-chain record is the final replay guard.
- Operators, the reviewed build, the selected wallet and the configured RPC remain trust dependencies. Check the transaction in your wallet. The RPC supplies account, ledger and simulation data. A compromised RPC or frontend could misrepresent state. An upgrade can change behavior between review and execution. Administrator authority over upgrades is powerful. The approved Testnet setup uses the same address for administration and fee receipt. Keep the signer isolated from the web service. Review separation of duties before any wider deployment.
- Browser wallet detection only establishes that a provider exposes the expected methods. Use a trusted browser and wallet. The Kit picker requests access only after selection and keeps its state in memory. It binds the session to that provider and checks the live account and network passphrase before and after signing. Disconnect clears local state. Revoke site permissions in the wallet if it does not support programmatic disconnect.
- The contract separates durable identity and rewards from guild membership. It uses checked release arithmetic, bounded bitsets and per-address records. Membership and payment changes share an invocation. Permanent keys use persistent storage. Service operators must monitor chain retention, TTL and event gaps. The game has no restoration fallback that treats an unavailable entry as fresh.
- Metadata is plain text. Links must match approved origins on-chain and in the UI. No external fonts, analytics or remote rendering. The API sets CSP, anti-framing, no-sniff and referrer restrictions. The UI needs inline style attributes for map coordinates. Fastify request logging is disabled. Hosted failures can emit stage labels, and the hosting platform can retain request metadata. Cookies are Secure, HttpOnly and SameSite Strict. The server requires matching origins and a custom header for mutations. Requests have a size bound and a per-IP local throttle. Use a trusted TLS proxy with edge rate limits before public use.
- Private contacts are encrypted with AES-256-GCM and deployment and wallet binding using Node's built-in crypto. The service can decrypt them. Limit its database and key access, encrypt backups separately, and never capture headers, signatures, request bodies, or handles in monitoring. Current sharing and membership are checked on each read. A viewer can retain information they already saw. See [retention, recovery and key rotation](OPERATIONS.md).

### Soroban receipt verifier

S01–S03 and the SW01, SW02, A01 and A02 quests place trust in one operator-controlled signing service and the Testnet RPC response. The game cannot independently read past transactions. A compromised service or dishonest RPC could falsely attest to past actions within these receipt-based quests. The key cannot authorize a player's transaction, change rewards or administer the game. Keep this key isolated, unfunded, dedicated to one deployment, and separate from the deployer, administrator, fee recipient, SEP-10 and contact encryption keys. Revoke it on-chain on suspicion of compromise.

The Fastify route accepts three fields only. It reloads the game code pin, active key and player context, checks transaction success, hash, envelope, source authorization and committed metadata, and signs a canonical XDR tuple. S01 compares creation metadata and return address against the derived contract. S02 checks the reviewed pool, backstop and factory, pool membership, a matching wallet event and availability of pool system-event history since the transaction. S03 requires a host system executable change corroborated by the contract instance before and after the operation. These checks do not certify code quality, authorship, continued ownership or economic value.

The [exchange checks](../web/src/dex.ts) pin Soroswap's factory, router and pair, Aquarius's router, registry, pool and share token, their executables, token order and the exact USDC issuer. Aquarius external references must resolve to the reviewed owner, tags and hashes in one ledger snapshot. Verification requires system-event history since the transaction and unchanged Aquarius tag records. A changed deployment or incomplete history prevents verification.

The [trade builder](../web/src/dexTrade.ts) constructs the calls locally. It allows a separate fixed USDC trustline when absent. Existing trustlines remain unchanged. The only allowed nested authorizations are direct transfers of the quoted input assets to the pinned pool. Simulation checks the authorization tree and return value. The backend checks the committed result, transfers, Aquarius refunds and new share mints. The contract binds the receipt to the quest and approved router or pool. It relies on the verifier for pool provenance and settlement. Pinning cannot prevent a protocol change between review and execution. Keep these actions Testnet only.

A confirmed exchange stores its public hash under the game, wallet and quest in browser storage for verification and retries. The player can forget it or supply the hash manually. Forgetting the hash does not undo the trade. A separate signed XP claim publishes the link on Testnet.

The contract verifies the receipt against the Testnet network ID, game address, release, verifier epoch, player, quest ID and version, and proof fields. It independently checks receipt freshness (an expiry at most 120 ledgers after issuance), activation and registration, the S01 derived address and Wasm presence, the S02 pool address and executable, and the S03 stored deployment and ordering. The existing `require_auth`, location, level, energy and one-time checks apply. The SDK's `hazmat-address` feature extracts the configured Ed25519 public key and checks address types. It never replaces wallet authorization.

Signed receipts are public evidence. Anyone can request one for a public eligible transaction, but only its registered player can redeem it. The API accepts no arbitrary message to sign and never broadcasts a transaction. Requests have the existing same-origin, size and rate limits plus a per-process concurrency limit. RPC limits, short history, resets, archival and downtime may prevent completion. An unsupported or unconfirmed transaction must never be treated as success.

## Pin and provenance record

The checked-in manifests and locks are authoritative. Linux x86-64 was used for local verification. Install reviewed toolchains from their canonical publishers. The CI bootstrap verifies binary archive digests. It never pipes a remote installer into a shell.

| Component | Purpose and review |
|---|---|
| Rust 1.99.0, Stellar CLI 30.1.0, soroban-sdk 30.1.0 | One official SDK for contract and native test host. Protocol 30 and wasm32v1-none. See [Stellar compatibility](https://developers.stellar.org/docs/networks/software-versions). |
| Node 24.24.0, npm 11.21.3 | Supported LTS runtime, built-in TypeScript execution and test runner. Use frozen [npm ci](https://docs.npmjs.com/cli/commands/npm-ci/). |
| React and React DOM 19.3.1 | Component model, dialog state, accessible HTML and SVG. No game engine or rendering plugin. |
| Vite 8.4.4 | Stable build tool. Reviewed [GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7), [the advisory list](https://github.com/vitejs/vite/security/advisories) and [supported versions](https://vite.dev/releases) before installation. Repeat before release. Both development and preview bind only to loopback. Keep strict filesystem controls, no environment injection, no public tunnels. |
| Stellar SDK 17.5.0 and Varial SDK 7.0.0 | Official transaction, RPC, SEP-10 and desktop extension libraries. [Stellar announced the wallet rename](https://stellar.org/blog/foundation-news/freighter-is-now-varial). The lock overrides semver to 7.8.6 for [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6). Review bundled code independently when updating. |
| [Stellar Wallets Kit core](https://stellarwalletskit.dev/installation.html) 3.0.0-beta.2 | Lazy-loaded wallet discovery and signing with [custom modules](https://stellarwalletskit.dev/wallets/supported-wallets-v3.html) for four injected providers. The headless core has no runtime dependencies. The lock checker permits this exact prerelease only. Recheck Testnet and silent account reads against each wallet before expanding support. |
| Fastify 5.12.10 and pg 8.23.1 | HTTP schemas and parameterized PostgreSQL queries. The application runs its own RPC indexer in Vercel batches or a local worker. PostgreSQL stores the event journal and session records. |
| Fontsource Inter 5.3.2 and Space Grotesk 5.3.1 | Local variable fonts under OFL-1.1. Preserve their license files in releases. Original textures and vector art are in web/public. Optional offline artwork generation used Ubuntu g++ 13 and libwebp7 1.3.2-0.4build3. The web build uses committed images. |
| TypeScript 7.1.2, DefinitelyTyped declarations, Biome 2.6.11 and Playwright 1.66.1 | Strict checks for Node, pg and React, formatting, lint and browser regression coverage. No install hooks are needed. |
| Gitleaks 8.30.1, cargo-audit 0.23.0 | Redacted secret scanning and RustSec checks. Use `cargo install --locked cargo-audit --version '=0.23.0'` in an isolated tooling directory. |
| GitHub checkout v6.1.0 | Only CI action. Pinned to the verified upstream commit with credentials disabled and read-only contents. [GitHub guidance](https://docs.github.com/en/actions/reference/security/secure-use). |
| Docker official PostgreSQL 16.16 Alpine and Stellar Quickstart v697-b1725.1 | Test fixtures only. Linux amd64 images pinned by digest in tools. Local ephemeral identities, ports bound to 127.0.0.1 and automatic shutdown. |

The initial review checked direct registry metadata, publisher repositories and licenses, lifecycle declarations and exact resolutions. The only flagged npm installation script in the cross-platform lock belongs to optional macOS fsevents. Lifecycle scripts are disabled in all environments. Registry verification does not guarantee that bundled code or upstream builds are safe.

The [Stellar SDK 17.5.0 manifest](https://github.com/stellar/js-stellar-sdk/blob/v17.5.0/package.json) pins Axios 1.20.0. Lumonautica uses the SDK's default fetch transport, but audits the optional Axios transport too. A version-scoped npm override selects [Axios 1.22.0](https://github.com/axios/axios/releases/tag/v1.22.0) for this SDK release only. It fixes [GHSA-6746-99mh-37fc](https://github.com/advisories/GHSA-6746-99mh-37fc) and [GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r) and removes the separate `proxy-from-env` dependency. The locked Linux install passed the npm audit including development dependencies, with 137 verified registry signatures and 51 attestations. On the next SDK update, review the upstream Axios pin, remove the override when the upstream version is patched, and retest both transports.

Cargo metadata lists 34 packages with build scripts and 32 with procedural macros including platform-specific packages. Initial inspection covered the inventory and build-script process invocations, including compiler capability probes and a Git revision lookup. This is not a full source audit of every transitive macro. Resolve in isolation, compile offline and keep signing credentials unavailable throughout build and test. Review each subsequent transitive diff, license, publisher and provenance before merging. Protect the main branch and require separate operator approval for releases. GitHub Actions runs checks only. Eligible pushes to `main` can trigger the [Vercel web deployment](../web/vercel.json). Neither path signs contract changes.

## Continuous verification

The [checks workflow](../.github/workflows/checks.yml) runs on pushes, pull requests, the Monday schedule and manual dispatch. A newer run cancels an older one for the same workflow, event and ref. Manual runs leave push and pull request checks alone.

Four jobs run independently. Functional verification builds the locked project and runs the local ledger, database and browser tests. The npm job checks lockfiles, installs with lifecycle scripts disabled and reports advisories and registry signatures in separate steps. Signature verification still runs after an advisory failure if the install succeeded. RustSec checks the full Cargo lockfile. Only Gitleaks needs full Git history, and it redacts matches.

Keep `verify` as the required branch check. It has no repository permissions and passes only when all four jobs succeed. A cancelled run stops without continuing the gate. There is no deployment step. Locally, run `bash tools/security.sh` without arguments after the locked build. It runs every check and exits nonzero if any failed. The individual scanner commands are for diagnosis and CI reporting only.

## RustSec review on 21 December 2026

**General release blocked.** At the time of this review, the pinned [Soroban SDK 30.1.0](https://crates.io/crates/soroban-sdk/30.1.0/dependencies) required [host 30.0.1](https://crates.io/crates/soroban-env-host/30.0.1/dependencies). The published dependency ranges excluded both fixes. Cargo's targeted dry run resolved zero updates.

| Advisory and remaining risk | Why the affected version is still locked |
| --- | --- |
| [RUSTSEC-2026-0387](https://rustsec.org/advisories/RUSTSEC-2026-0387.html) covers timing variability in `crypto-bigint 0.5.5`. RustSec recommends 0.7.9 or later because the first patched releases, 0.7.6 through 0.7.8, were yanked. | The host requires `elliptic-curve ^0.13.5`. The locked 0.13.8 requires `crypto-bigint ^0.5`. The published 0.7.12 falls outside that range. |
| [RUSTSEC-2026-0620](https://rustsec.org/advisories/RUSTSEC-2026-0620.html) covers incorrect arithmetic in the AVX-512 backend of `curve25519-dalek 4.1.3`. The fix is in 5.1.0. | The host already uses 5.1.0 directly. The host and SDK test utilities also depend on `ed25519-dalek 2.2.0`, which requires a separate 4.x copy. Both require 2.x and cannot accept the published `ed25519-dalek 3.0.0`. |

Both flagged versions appear in the native host and test dependency tree. Neither appears in the locked `wasm32v1-none` normal or build dependencies. This check covers the local contract build only. It does not establish whether native code exercises the affected paths or assess validator software. Isolate builds and tests from signing credentials and use disposable local identities. Keep the full lockfile scan mandatory.

Check new official SDK and host releases independently of the exact pins. To recheck the current resolution, run the following from the repository root.

```sh
cargo update --dry-run -p soroban-env-host@30.0.1 -p elliptic-curve@0.13.8 \
  -p ed25519-dalek@2.2.0 -p crypto-bigint@0.5.5 -p curve25519-dalek@4.1.3
cargo tree --locked -i crypto-bigint@0.5.5
cargo tree --locked -i curve25519-dalek@4.1.3
cargo tree --locked --target wasm32v1-none --edges normal,build
bash tools/security.sh
```

When a compatible release or backport becomes available, review both SDK dependency declarations, update only the necessary exact pins and inspect the lockfile diff. Verify that both advisories clear in the unfiltered audit, rerun the full suite and compare two clean locked Wasm builds. Deployment requires separate approval.

### Testnet-only exception

The [manual Testnet procedure](OPERATIONS.md#testnet-release-procedure) can explicitly accept the two unresolved native vulnerabilities above. The existing `chrono 0.4.46` and `paste 1.0.15` maintenance warnings already have no effect on the normal exit status. CI, `bash tools/security.sh` without arguments and the default deployment command remain strict. No advisory is hidden from the scanner.

The [Testnet check](../tools/testnet-rustsec.ts) requires the full unfiltered audit, exactly the four reviewed IDs with their package names and versions, and the reviewed SHA-256 digests of both `Cargo.lock` and the Wasm. It also checks the locked `wasm32v1-none` normal and build dependency tree for both affected versions. The audit report stays local in `target/release-info/testnet-rustsec.json`. A changed finding, a failed scanner or any other failed check stops this path. When the findings clear, use the normal gate and retire the exception.

Native build and test dependencies still carry risk. Keep signing keys isolated, repeat the build independently and compare both hashes before approving the deployment. Never use this exception for Mainnet.

## Deployed Testnet release

The shared game was upgraded in place from release 7 to **release 8** on schema 2. The two approved map additions bring the atlas to 11 planets. All 21 quests are active. The existing Soroban verifier stays enabled. See the [production deployment coordinates](VERCEL.md#2-configure-production-only) for the contract and original ledger.

| Approved contract input | Value |
|---|---|
| Source revision | `cfc5f20ad79f1f0f32c3cddd9ffdea0894169cd2` |
| Wasm SHA-256 | `de05369cdf24486ebaebc056a29b42dfd2af7d6b9f23276aef0517cf006f3e69` |
| Cargo.lock SHA-256 | `2085b4c04c4832f6d800be3a73508f6966d57138ec5ab064c045a40c54780e26` |

| Confirmed Testnet action | Ledger | Transaction |
|---|---:|---|
| Wasm upload | 6504866 | [`5052c0c2688d48f41b2b445b9a947a9aeed8ffa1da63e13df4c0a403c9b0ef8b`](https://stellar.expert/explorer/testnet/tx/5052c0c2688d48f41b2b445b9a947a9aeed8ffa1da63e13df4c0a403c9b0ef8b) |
| In-place upgrade | 6504878 | [`534178b5016c1304653b9c13ca17bdc3c277d67dd6c3ee8423a8872d4a685b55`](https://stellar.expert/explorer/testnet/tx/534178b5016c1304653b9c13ca17bdc3c277d67dd6c3ee8423a8872d4a685b55) |
| Reflector | 6504900 | [`a8c079944d07ae5d3674759a9dd818fc16704167eb2ce5e70689da88975ecc82`](https://stellar.expert/explorer/testnet/tx/a8c079944d07ae5d3674759a9dd818fc16704167eb2ce5e70689da88975ecc82) |
| Thruput | 6504907 | [`aab1107a2c9ab8ce34f66b71b27a0ce5610d9f7ca8b1eb816d3417980409b41d`](https://stellar.expert/explorer/testnet/tx/aab1107a2c9ab8ce34f66b71b27a0ce5610d9f7ca8b1eb816d3417980409b41d) |

The approved signer was `lumonautica-deployer`. The administrator and fee recipient remained `GA5VSLI3PXHAQXMUCD3DGZEHTOCCZMJJAIAF5J6E7MSUOZOPCPNIIFWO`. The checks at ledger 6504908 confirmed the original verifier, claim histories, XP and visits.

The owner accepted the two reviewed host-only RustSec findings and the limitation that both matching builds ran on one WSL machine for this Testnet upgrade. Independent reproduction remains outstanding. The approval grants no authority for another upload, upgrade or Mainnet use. Web-only revisions may differ from the contract source revision.

## Upgrade fixtures

The [offline upgrade tests](../README.md#blend-v21-testnet-pilot) and [standalone ledger test](../tests/ledger.ts) pin these earlier binaries for compatibility checks.

| Fixture | Wasm SHA-256 |
|---|---|
| Release 7 | `0acba9825722b991e19bd4a023e3645ea302cd103843e3698e4347b7bd534871` |
| Release 6 | `c91bcc9cefb0bf28aea988da933ec5ec734b1448d9d8076cd47275012e198151` |
| Release 5 | `fa095764a37b4d72080c02d20a9f2cc9fcb54a439c0dbbf5b6b9dd11006bec9a` |
| Release 4 | `f2e2038e836ea0681365d7b65255a8a0fee6da3d80ad4d8499b4aef73d53d48f` |
| Release 3 | `6721c2ecbf67570b0968fbc0a1ce904acbdb17d5914e5ae2be05c9efacd8abee` |
| Release 2 | `d0e74cfd73b68a0d5bb8c8e3ea3894c3ef96f2f33d7b57ed74923630a64bb40e` |
| Release 1 | `de0b9e7fc021244c3c9c77ae7c76eeb9ae6c7d7dd96c2cee4d09101c0a8c81e0` |
| Legacy schema 1 | `e2845397125aecff91f55f6fa337ab912b8af4a2e0c1a72ff43373dab88074f3` |

## Outstanding checks

- Mentorship decisions bind the signer, pair and per-learner request number. The learner book caps outgoing requests and accepted mentors at three combined. Incoming requests are public, paginated and potentially subject to spam. No sensitive metadata belongs in this flow. The indexer only projects the graph. The contract checks consent, location and one-time awards.
- Recheck the verifier key, epoch and activation ledger on future upgrades. Each receipt binds to the contract release, so a player must obtain a fresh receipt after an upgrade.

- Track the two release blockers above and the unmaintained dependency warnings for [chrono](https://rustsec.org/advisories/RUSTSEC-2026-0543.html) and [paste](https://rustsec.org/advisories/RUSTSEC-2024-0436.html). Never force incompatible cryptography upgrades or suppress findings.
- Rehearse upgrades against the applicable pinned fixtures. Preserve historic awards and reject duplicate claims.
- Run `tools/build.sh` from a clean commit to generate `target/release-info` with the source revision, Cargo metadata, guest dependency tree, npm CycloneDX inventory and asset hashes. Keep local absolute paths in Cargo metadata private. Verify hashes on a second machine and against deployed code before approval.
- Local coverage includes contract invariants, real standalone Stellar transactions, a native payment, a same-Wasm upgrade, offline upgrades from B01 and release 2 preserving B04, B05 and B07 history, a release 4 rehearsal with six verified Blend claims unlocking G04 once, a release 5 rehearsal preserving progress and rejecting earlier-release signatures and checking one-time rewards, a release 6 rehearsal preserving the verifier and testing G05 and G06 against prior achievements, schema 1 to 2 upgrade and migration, PostgreSQL replay and session privacy. Independent review of the public Testnet upgrade, expired-entry restoration on a live network, encrypted backup restoration, external accessibility review and production load testing remain unverified. WalletConnect is deferred. The client exposes no Mainnet actions. No independent audit has been performed.
