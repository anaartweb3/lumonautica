# Operating Lumonautica

*Discover Stellar Together.*

The [MVP specification](MVP.md) defines the game. The [judge walkthrough](../README.md#judge-walkthrough) uses the [shared Stellar Testnet game](https://lumonautica.vercel.app/). The [local preview](../README.md#explore-locally) uses a loopback API and can run without a wallet, credentials or a database.

The shared game runs **release 8, schema 2** with eleven planets, 21 active quests, guild contacts and Soroban verification. [Vercel](../web/vercel.json) serves the built site and Fastify on one HTTPS origin. Indexed reads and scheduled maintenance update the private Neon PostgreSQL journal. No operator laptop or public database access is required for players. See the [production settings](VERCEL.md#2-configure-production-only) and [approval record](SECURITY.md#deployed-testnet-release).

## Configuration and launch

The header network selector changes the displayed map and checks the selected wallet only for connected players. Mainnet is an offline preview of the local atlas. Only Testnet can load a deployment or connect an account. If the wallet is on another network during connection, the app guides the player to switch manually. Detecting Testnet returns the player to the Varial connection panel or Stellar Wallets Kit picker without requesting access automatically. Returning to Testnet requires a fresh wallet connection. A network change clears local state without revoking permissions on the newly selected account.

Keep the public client, API and indexer on the same reviewed revision. The site uses the Testnet passphrase from the official SDK and the [SDF public RPC](https://developers.stellar.org/docs/networks). Switching to Mainnet requires a new review, explicit approval and an independent configuration and database. The runtime currently rejects any network except Testnet. Neither visitors nor API callers can provide an RPC endpoint or substitute a deployment. Testnet resets periodically. Use a fresh game after a reset and isolate the old history. Never reissue XP using an index snapshot.

Use [.env.example](../.env.example) as an inventory of server variables. Supply them through a protected process environment, outside the checkout. The application does not load environment files. Never prefix credentials with VITE_. Provide the following only after deployment approval.

| Variable | Meaning |
|---|---|
| GAME_NETWORK | testnet |
| TESTNET_CONTRACT | Reviewed game C address |
| TESTNET_WASM_HASH | Lowercase SHA-256 of the approved Wasm |
| TESTNET_FIRST_LEDGER | Actual deployment ledger, also part of the index namespace |
| APP_ORIGIN | Exact HTTPS origin without a trailing slash for the hosted game and contact authentication. The local API defaults to `http://127.0.0.1:3100`. |
| DATABASE_URL | Dedicated PostgreSQL database. Use verified TLS outside localhost. |
| AUTH_SECRET | Dedicated Testnet SEP-10 signing identity from the service secret store. It has no administrative authority. |
| CONTACT_KEY | Independent 32 random bytes encoded as base64, kept separately from backups |
| TESTNET_RECEIPT_SECRET | Dedicated API-only signer matching the approved on-chain verifier for S01–S03, SW01–SW02 and A01–A02. Keep separate from all other identities. |
| CRON_SECRET | Independent high-entropy bearer secret for hosted maintenance only. |

For local development with a configured Testnet game, start `npm run api` and then `npm run indexer` against a separate local database. Both initialize the schema. The API verifies the Wasm before initialization and the worker verifies it before syncing and periodically thereafter. Without deployment coordinates the API returns `null` at `/api/config` and the preview needs no worker.

On Vercel the operator applies [schema.sql](../api/schema.sql) first. Use a dedicated schema owner and restrict runtime table access. Omitting both `AUTH_SECRET` and `CONTACT_KEY` disables private contacts. Supplying only one fails startup. Contact login needs HTTPS. Automated tests generate throwaway identities in memory. Keep credentials out of CI and static files.

### Testnet release procedure

Use this procedure for a **new deployment**. To preserve the existing game, follow [Upgrades and recovery](#upgrades-and-recovery) with the same review and approval requirements. For web-only changes, follow [Publish and verify](VERCEL.md#3-publish-and-verify).

1. Obtain separate approval of the source revision, exact public admin and fee recipient accounts, deployment signer alias and Wasm digest. Verify both accounts on Testnet. Set up a dedicated local Stellar CLI identity using a protected location outside the application. Review CLI configuration and disable parent dotenv resolution. Avoid accounts used on Mainnet.
2. Run the full README checks on clean Linux x86-64 machines. Review the dependency reports, latest Vite advisories, changed code, generated hashes, expected native asset contract, fee and on-chain storage estimates. Stop on any failure except the explicitly accepted [Testnet-only RustSec findings](SECURITY.md#testnet-only-exception) described below.
3. The manual [deployment script](../tools/deploy-testnet.sh) requires APPROVED_TESTNET_REVISION, APPROVED_WASM_SHA256, TESTNET_ADMIN, TESTNET_RECIPIENT and TESTNET_SOURCE_ALIAS. It is intentionally absent from CI. Only an authorized operator should run it after review. The constructor binds the network ID and seeds the graph and quest catalog atomically. Capture the contract ID, upload and deployment transaction hashes, first ledger, release, revision, owner, recipient and fee. Confirm the RPC-retrieved Wasm digest and initial state before enabling the UI.
4. Start indexing from the first ledger. Register two real Testnet Lumonauts using Varial desktop and repeat the [hosted walkthrough](../README.md#judge-walkthrough). Record confirmed transaction references and compare public rankings with contract reads. Keep those references separate from local test output. Test rejection, disconnection, fee changes, account switching and duplicate attempts. Never expose a development server publicly.

To check the exception locally after a locked build, run the following command. It runs all security checks without signing or sending a transaction.

```sh
bash tools/security.sh --accept-testnet-host-advisories
```

Inspect `target/release-info/testnet-rustsec.json`. Only after the separate deployment approval in step 1, use `bash tools/deploy-testnet.sh --accept-testnet-host-advisories` to apply the same check during deployment. Omitting the flag requires a passing general gate. The flag never replaces the clean checkout, approved revision, Wasm digest or account checks.

## Contract administration

All privileged commands require the contract administrator's authorization. Replace the shell variables below with the reviewed configuration and a protected signer alias. Read state before preparing a change. The examples below simulate by default. Change the send mode only for a separately authorized operation.

```sh
stellar contract invoke --contract-id "$TESTNET_CONTRACT" --source-account "$TESTNET_SOURCE_ALIAS" \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase 'Test SDF Network ; September 2015' --send no -- settings
```

Substitute the following function and arguments after the final double dash. Check the generated CLI help against the approved Wasm.

| Function | Procedure |
|---|---|
| `atlas` | Read current settings, versioned planets, edge masks and quests. |
| `set_fee --fee 500000000 --recipient "$TESTNET_RECIPIENT"` | Amount is in stroops. Allowed range is 0 through 1,000,000,000. The client must confirm both values again after changes. |
| `offer_admin --next "$NEXT_ADMIN"` | Verify the proposed address independently. The current admin stays in charge until acceptance. |
| `accept_admin` | Run with the proposed successor's signer. Check the new settings and config event. Fee destination stays unchanged. |
| `configure_quest --id 1 --expected 1 --active true --xp 50 --energy 0` | Only M01, G02 and G03 (IDs 1–3) are editable here. Require the current version, positive XP and 0–100 energy. G02 and G03 also have combined limits below. Stored rewards retain their earned terms. |
| `configure_planet --p "$PLANET_JSON"` | Pass the complete record with version incremented. Preserve Genesis and the permanent ID. Deactivation permits travel. |
| `edit_edges --edges '[74,5,266,181,264,8,129,72,20]' --new null` | Example for an existing nine-planet map. Each row is a bit mask. Bit j connects to planet j. Updates must be symmetric, connected and free of self-loops. |
| `renew --keys '[]'` | Extend instance and code if below threshold. Supply up to 16 durable keys per batch to renew other records. Anyone can pay for renewal. |

### Content changes

The seed order is Genesis, Soroswap, Blend, Aquarius, XOXNO, Reflx, Soroban, Meridian, Curve, Reflector and Thruput. A new contract starts at schema 2 and release 1. The release counter records this instance’s upgrade history. Use the Wasm hash to identify its code. An upgrade preserves the existing graph. The standalone test compares the local visitor data in `web/src/game.ts` with the initialized Wasm.

Each `edit_edges` addition appends a single ID with version 1 and connects it atomically. For an unchanged six-world fixture, append Soroban (ID and art 6) with masks `[74,5,10,53,8,8,1]`, then Meridian (ID and art 7) with masks `[74,5,10,181,8,8,129,72]`. Inspect the current graph first to preserve any custom routes. The bounds are 24 nodes and eight neighbors per node. Set the display name, ASCII description, active flag, reviewed art index and an empty URL until an origin is verified. Reflx, Soroban and Meridian have no approved external URLs. Changes to approved HTTPS origins require code review at both ends.

The shared game added Curve in release 4 with a separately approved map edit. Its ID and art are 8, version 1, with links to Blend and XOXNO. The historical nine-planet masks appear above. Do not append Curve again. For a [legacy release 3 rehearsal](../README.md#curve), verify the original eight masks and absence of ID 8, upgrade the Wasm without migration, then simulate `edit_edges` with the nine masks and the complete `local.planets[8]` record from `web/src/game.ts`. Check the DefiLlama URL, planet and edge events, atlas, G07 and unique visitors. The client can preview Curve on the old graph without recording a visit.

The [Reflector and Thruput rehearsal](../README.md#reflector-and-thruput) uses the standard release 7 graph. Both [release 8 map edits](SECURITY.md#deployed-testnet-release) are confirmed on Testnet. Do not replay them on the shared game. To rehearse locally, verify the nine original masks, then append each version 1 record from `web/src/game.ts` in order. Preserve existing routes.

| Planet | ID and art | Neighbors | Resulting masks |
|---|---|---|---|
| Reflector | 9 | XOXNO and Reflx | `[74,5,266,181,776,520,129,72,20,48]` |
| Thruput | 10 | Soroswap and Soroban | `[74,1029,266,181,776,520,1153,72,20,48,66]` |

Simulate each edit first. After each confirmed edit, verify the atlas, approved URL, planet and edge events, visitor counts and G07 eligibility before continuing. Each addition expands the target for unfinished players. Existing awards remain valid.

For new artwork, update the offline baker in `tools/atlas.cpp`, the palette and axis in `web/src/Globe.tsx` and both layouts in `web/src/Galaxy.tsx`. Run the baker with `--planets` to retain the sky. Include the surface texture, static poster and any foreground ring layer. Check reduced motion and animated views on narrow screens and desktop. Test the free route and maximum ledger footprint before publishing.

M01 retains numeric ID 1. Genesis uses 2–7. M02 uses 15. Release 7 enables G05 and G06 on Testnet. Keep G02 and G03 active with combined XP of at least 100. Their combined claim cost is capped at 70 so a player can land on Soroswap, Blend, Curve, XOXNO, Aquarius and Genesis and claim both on one energy bar. G07 is fixed at 100 XP with zero claim energy and requires a landing on every planet, including Genesis at registration. A different graph can require regeneration. New objective types or quests need a reviewed upgrade with bounded evaluation, availability baselines and additional tests for prerequisites, evidence, replay, claim-time costs and entitlement preservation. Never treat a preview or link as adoption. See [future integrations](POST_MVP.md).

Release 5 moved ID 1 to Meridian, added M02 and activated G04 v2 without migrating player records. In the [offline upgrade test](../README.md#blend-v21-testnet-pilot), check that a release 4 player with existing Blend claims qualifies for G04 once, prior awards remain intact and off-planet claims fail. On Testnet verify eligibility by read or simulation only. The mentorship API uses the same deployment’s event journal. Never claim a player’s XP during verification.

The expanded Testnet catalog includes B01–B06 (IDs 8–13) at Blend. Before an approved upgrade and after each reset, repeat the [Blend verification](../README.md#blend-v21-testnet-pilot), check the live pool, factory and backstop against the pinned identifiers, and compare the exact token addresses in `contract/src/quests/blend.rs` with the pool's reserve list at indices 0 (XLM), 1 (wETH), 2 (wBTC) and 3 (USDC). Confirm the v2.1 factory returns true for the pinned pool. Disable planet 2 if the deployment changes or becomes unavailable. Travel and past claims remain intact. The rewards have no administrator setter. The game emits both earned and claim events in one successful invocation. Count one achievement per claimant and quest. The indexer does not verify Blend transactions.

### Soroswap and Aquarius pilot rollout

Release 8 added IDs 19–22 and G04 v3. Deploy the reviewed game upgrade and matching web and API revision together, update the game Wasm pin and preserve the existing verification key. No database migration or index replay is needed. Changing the map is a separate operation. Keep previous receipt signatures scoped to their original release. Recheck a recent transaction for a fresh signature after upgrading.

Before any rollout or after a Testnet reset, compare [Soroswap deployments](https://docs.soroswap.finance/amm/technical-reference/deployed-addresses) and [Aquarius deployments](https://docs.aqua.network/developers/reference/addresses-and-networks) with the [pins](../web/src/dex.ts). Check the router relationships, token order, share contract, executable hashes and Aquarius external references. Rehearse all four quotes with a Testnet wallet and verify actual settlement and the separate on-planet XP claims in a controlled test. Confirm the configured atlas has 21 active quests and 1,800 total XP. A changed pool requires review before updating any pin. Disabling the shared verifier also pauses S01–S03.

### Soroban quest activation

The shared game activated S01–S03 in release 6 and kept the verifier through release 8. A normal web redeploy needs no `set_verifier` call, new table or re-index. Preserve the journal and backups. Include the deployment and transaction evidence keys in storage maintenance.

Fresh installations start with verification disabled. Use the following procedure for a new activation or an approved key change.

1. Rehearse locally using the [offline upgrade test](../README.md#blend-v21-testnet-pilot). Obtain separate approval for the public verifier address and intended change. Any required contract upgrade also needs approval of the exact revision, Wasm and outstanding advisories.
2. Provision an independent, unfunded Ed25519 key pair for this game. Keep the secret seed in the API runtime's protected `TESTNET_RECEIPT_SECRET` only. Never put it in a build, web variable, repository, CLI argument, logs or chat. Configure the approved game hash for both API and indexer. A static website alone cannot issue receipts.
3. Check `proof_context(a)` for the expected release and current verifier epoch. With separate authorization, the game admin calls `set_verifier(expected, key)` with that epoch (initially 0) and the dedicated **public** G address. Check the verifier event, activation ledger and atlas. Activity must be later than both registration and activation. Use a fresh Testnet action to test the full player flow.
4. The frontend calls `POST /api/soroban/verify` with the same-origin `X-Game: 1` header and JSON fields `wallet`, numeric `id` and lowercase hex `tx`. The API returns `proof` and `signature`. A 422 indicates unsupported or unavailable evidence, 429 indicates throttling and 503 indicates service or configuration failure. Receipts expire 120 ledgers after issuance. Verify again on expiry while the transaction remains in RPC history.
5. To suspend, disable the API signer and revoke the public key using `set_verifier(current_epoch, None)`. Removing the secret alone leaves previously issued receipts valid until expiry. Check that the pilot disappears and existing claims remain in profiles. A direct replacement key preserves the activation ledger. Re-enabling after revocation sets a fresh cutoff. Each change increments the epoch and invalidates earlier receipts. Recheck all deployment pins after a reset.

### Upgrades and recovery

**Release 7 → 8 is complete on Testnet.** The upgrade preserved the contract address, first ledger, schema 2, admin, fee recipient and verifier. Reflector and Thruput were added in two subsequent transactions. G07 requires 11 planets for unfinished players. Earlier awards remain valid. Match the Production Wasm pin to the [release record](SECURITY.md#deployed-testnet-release) before serving the new build.

**Release 6 → 7 is complete.** The in-place upgrade activated G05 and G06 using existing claim counters. It kept schema 2, the game address, first ledger, map, database and verifier. Neither a quest edit nor a re-index was needed. Qualifying players still claim each reward on Genesis. The [offline rehearsal](../README.md#blend-v21-testnet-pilot) checks the historical 17-quest catalog and the expanded 21-quest catalog with the verifier enabled.

**Legacy release 2 → 3 checks.** Release 3 retired B07 and advanced B04 and B05 to version 2 with the same IDs (11 and 12). Preserve previous awards and reject duplicates and new B07 claims. B04 accepts a closed, previously claimed XLM or USDC supply even with wBTC debt. It rejects a still-supplied position. An unclaimed B05 requires two distinct collateral assets.

**Future upgrades.** Record the atlas, settings, existing claims, verifier key and epoch. Rehearse against the pinned prior Wasm and obtain [release approval](#testnet-release-procedure). Upload the reviewed replacement Wasm through the authorized CLI. Inspect its actual hash and simulate `upgrade --expected "$CURRENT_RELEASE" --hash "$NEW_WASM_HASH"`. The expected release is a monotonic number. The runtime applies the new code only on success. Monitor upgrade and configuration events. Pause the public services until their approved hash matches. The administrator controls future code, including its access to stored records. Use a protected signer and require independent review.

After confirmation compare the executable hash, release, atlas, claims and verifier with the approved changes. Keep the original first ledger for an in-place upgrade. Update the server Wasm pin and redeploy after verification. Receipts bind to a release, so players must verify any unclaimed Soroban proof again after an upgrade.

New installations start at schema 2. For an existing schema 1 contract, record its schema and release before the authorized upgrade. The previous Testnet exception covers only the old Wasm. Obtain a fresh review and approval before any upgrade. After confirming the replacement hash, the administrator must invoke `migrate --from 1` once. Normal gameplay is blocked between the upgrade and migration. Check the migration event, schema 2, the unchanged G01–G06 records, G07 and previously earned and claimed rewards before resuming services. Only the original zero-marker bootstrap supports `--from 0`. Replays fail.

Migration records the planet count and ledger timestamp. A returning player's G07 eligibility uses their stored visit mask and at most 24 first-landing timestamps. A qualifying player can claim on Genesis. Wait until the ledger timestamp advances before appending planets. An expansion preserves existing rewards. Run the [standalone upgrade test](../README.md) before release.

Schema 1 code cannot read schema 2 settings safely. After migration, keep writes paused at the UI for any incompatible rollback and use a reviewed corrective upgrade. A UI pause cannot stop direct contract calls. Future releases must keep the settings header decodable and implement each allowed conversion explicitly. Test snapshots, stale version rejection, retained entitlements and rollback compatibility on a standalone network. Never add an unbounded scan. Use versioned per-record conversions when necessary. Roll back the frontend and API together. For compatible storage, a reviewed upgrade to the previous hash advances the release again.

## Data and privacy

| Request | Contract |
|---|---|
| GET /api/config | Public `contract`, `hash`, `first` and `contacts` fields, plus `soroban: true` when the receipt service is configured. Returns `null` in visitor mode. This read does not advance the journal. |
| GET /api/planets/{id}/visitors | Public count of distinct wallets in this deployment's indexed `visit` events for the planet. Returns `visitors`, `ledger` and `stale`, or null before the first checkpoint. A checkpoint untouched for over 30 seconds marks the count as delayed. |
| GET /api/rank/players or /api/rank/guilds | Optional `offset`, name filter `q` and `own` ID. Returns `ledger`, `stale`, `rows` and the matching `own` row when available. Rank before filtering. Show 20 entries and use row 21 as the next-page signal. Equal scores share rank. Stable tie-breaks use wallet or numeric guild ID. |
| GET /api/guild/{id} | Indexed member roles, current levels, pending applications ordered oldest first and the current leadership offer recipient (`offer`, otherwise null). `appliedAt` is the ledger close time of each active request. Both Guild badges use this response and hide when `stale` indicates a checkpoint over 30 seconds old. Contract state remains authoritative. |
| GET /api/history/{wallet} | Most recent 100 membership and role events with immutable ID, name snapshot and ledger time. Full events remain in PostgreSQL. |
| GET /api/mentorship/{wallet}?inbox=0&page=0 | Returns `ledger`, `stale`, `outgoing`, pending request count `pending`, accepted learner count `total`, `inbox` and `learners`, or `null` before a checkpoint. Zero-based `inbox` pages show five requests and `page` shows three learners at a time. |
| POST /api/soroban/verify | When configured, send JSON `wallet` (G address), `id` (16, 17 or 18) and `tx` (64 lowercase hexadecimal characters). Returns `proof` and `signature`. The player must separately authorize `claim_soroban` on Soroban. |
| POST /api/challenge | JSON wallet address. Returns challenge and serverKey plus an HttpOnly challenge cookie. |
| POST /api/session | JSON signed challenge in the signed field. A successful response rotates the cookie. |
| POST /api/contacts/read | JSON wallet address. Owner access or fresh mutual membership and opt-in required. |
| POST /api/contacts/save | JSON wallet, guild, generation, telegram, discord and share fields. The wallet must match the session. Sharing requires the reviewed guild ID and membership generation to still match. Two empty handles delete the row. |
| POST /api/logout | Revokes the session and expires the cookie. |
| GET /api/maintenance | Hosted only. Requires the scheduler bearer secret. Runs bounded indexing, expired session cleanup and a sample comparison. Returns 204 on completion, 403 on denied access, 503 on contention, backlog or failure. |

Both leaderboard row types include `id`, `name`, `rank`, `score` and `count`. For Lumonauts, `score` is total XP, `level` is the player’s level and `count` is zero. For guilds, `score` is the sum of current members’ levels and `count` is the member count. Treat `stale` as a warning that the checkpoint is over 30 seconds old, missing or still catching up.

Send the exact configured Origin and X-Game header with value 1 for writes. Challenges last 90 seconds and can be used once. Sessions last five minutes and survive function restarts. PostgreSQL holds token digests scoped to the deployment, Wasm, origin and signer. Logout revokes across instances. Discard session rows when restoring a database. Only classic G accounts capable of signing with their own master key are supported for contacts. The service verifies the challenge hash, domain, account, network and signatures before issuing a session. The membership read must be at least as recent as the sampled RPC head and within 20 seconds of server time. Sharing binds to the current membership generation. Leaving and rejoining invalidates old consent even in the same guild. An authorized viewer could retain an earlier disclosure. Contact records stay encrypted until the owner deletes them. Define an approved expiry period for encrypted backups before collecting real contacts.

## Monitoring, backups and restoration

- Index ordered contract events from deployment in bounded ranges. Transactions deduplicate per deployment, transaction hash and RPC event ID. The ID carries the event position. SQL views derive current standings, requests and rosters from the journal. Keep the public journal for the deployment lifetime. Alert on a checkpoint older than 30 seconds, a range gap, a digest mismatch, malformed events or a failed comparison. The local worker compares up to three players and three guilds every 300 caught-up passes (about 25 minutes). Hosted maintenance targets 03:15 UTC daily and compares totals when caught up. Indexed reads also advance the journal in bounded batches. A saturated single ledger stops ingestion for operator review.
- [RPC history is bounded](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents). Compare the next ledger with getHealth.oldestLedger. Back up PostgreSQL and the checkpoint together daily plus continuous WAL or equivalent protected event exports. Encrypt and restrict backups. Restore into an isolated database, verify source scope, counts and last ledger, restart from checkpoint + 1 and compare on-chain totals. If the required range has expired, obtain a trustworthy archive or preserved journal. Keep incomplete rankings marked stale. Never synthesize missing events. Practice restoration before production.
- Monitor liveUntilLedgerSeq for code, instance, reservations, claims and all other durable records. Writes renew touched records below half of the network maximum TTL. Inventory untouched keys from the journal, simulate renewals, sum the estimated inclusion and rent fees, and alert well before expiry. Simulate restoration of archived entries and approve any separate maintenance transaction before paying. Recheck immutable names, membership, XP and one-time awards. [Stellar storage guidance](https://developers.stellar.org/docs/build/guides/archival/keep-data-alive) describes automatic and manual restoration. A live archival drill and real fee budget remain outstanding.
- On suspected compromise disable the affected service, revoke sessions, preserve redacted logs, verify the last trusted hash and notify the owner. Rotate auth signing material, database credentials and operator access separately. Re-encrypt contact data under a new managed key in an isolated maintenance job before retiring the old one. If the admin signer is at risk, use the reviewed two-step transfer when possible. Check historical events and re-verify the deployed binary before recovery.
