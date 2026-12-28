# Lumonautica

*Discover Stellar Together.*

Lumonautica is a multiplayer exploration game built around the Stellar ecosystem. Lumonauts travel between planets representing Stellar DApps, complete quests, and level up their guilds together.

For the shared website, follow the [Vercel Hobby and Neon Free setup](docs/VERCEL.md). It uses the same Testnet contract, Fastify API and event journal as the local game. The map remains available without sign-in. Publication is a separate operator action.

## Explore locally

The Celestial Atlas opens in visitor mode. Select Genesis for the mission log or open Meridian and choose **Preview flight** to fly via Aquarius. Preview flights cost nothing and record no visits. Drag a globe in its detail view to rotate it, or focus the rotation control and use the arrow keys. The pause button stops motion. The map also respects the system reduced-motion setting.

Pan by dragging or using the arrows, zoom with the wheel or + and −, and press Home to recenter. Planet list offers an alternative to the map.

Use Linux or WSL with Node 24.24.0 and npm 11.21.3. No account, external service, payment or secret is needed for the preview.

```sh
npm ci --ignore-scripts
npm run build
npm run api
```

Open [the local game](http://127.0.0.1:3100). For hot reload, run `npm run dev` in another terminal. Keep both servers on loopback. Fastify serves the built application. Vite is a development tool only.

### Switching networks and connecting Varial

Select the network button in the header to choose **Testnet** or **Mainnet**. The checkmark shows the active map. The status underneath reports the network detected in Varial. When they differ, open the extension and choose **Settings → Network** as described in the [Varial release notes](https://varialwallet.com/changelog). Lumonautica checks for the change automatically while the prompt is open. The extension SDK has no native network-switch prompt.

You can also view the other map without connecting. Changing maps clears the current game session. Mainnet is a local read-only preview with no live data, account access, signing or transactions. A reload starts on Testnet.

To connect on Testnet, choose a separate test account in Varial, select **Connect wallet → Connect Varial** and approve access to the site. Connecting checks the public address and the Stellar Testnet network. It requires no funding or transaction signature.

The local preview can confirm a wallet connection without a deployed contract. Registration and on-chain actions remain unavailable until a separately approved Testnet deployment is configured.

## Verify the game

Install the exact Rust toolchain from `rust-toolchain.toml`, Stellar CLI 30.1.0 and Docker. Run the following in order. The ledger test starts and stops standalone Stellar and PostgreSQL on random loopback ports. Linux x86-64 container digests are pinned. The first run downloads the official images.

```sh
bash tools/build.sh
bash tools/ledger-test.sh
node_modules/.bin/playwright install chromium --only-shell
npm run browser
bash tools/security.sh
```

The first command runs contract tests, creates a locked Wasm, installs the web dependencies, checks types and lint, and builds the site. PostgreSQL tests run in the second command.

Playwright needs a matching Chromium build in the environment running the tests. If `npm run browser` reports a missing executable, repeat `node_modules/.bin/playwright install chromium --only-shell` in that same Linux or WSL shell. This uses the locked Playwright version. Set `CHROMIUM` only if you already have a compatible headless executable. Screenshots go to `test-results/`. The security command needs the scanners listed in [the release notes](docs/SECURITY.md).

## Judge walkthrough

1. Inspect the map, planet list, travel costs and mission log before connecting. Open the leaderboard. An unconfigured deployment has no standings.
2. Run `bash tools/ledger-test.sh` for the signed, disposable walkthrough. The founder registers, creates an open guild for 50 local XLM, visits Soroswap, returns to Genesis for G02 and continues via Soroban to Meridian for M01.
3. The explorer lands on Soroswap, Blend, Aquarius, XOXNO and Reflx, then returns through Aquarius to Genesis. Claim G02 and G03 on Genesis for level 2 with 60 energy remaining.
4. The explorer joins for free and flies via Aquarius to Meridian to claim M01. Land on Soroban, fly via Genesis, Soroswap and Blend to Curve, then return to Genesis to claim G07. The explorer has 250 XP and 10 energy before regeneration. The founder accepts a mentorship request. The explorer returns to Meridian to claim M02, reaching 300 XP and level 3. The test also checks the indexed graph, fee transfer, duplicate rejection and upgrade.

To exercise the upgrade path, place the [reviewed schema 1 Wasm](docs/SECURITY.md#outstanding-checks) at `target/quest-check/schema1.wasm` and run `TEST_SCHEMA1=1 bash tools/ledger-test.sh` after building the new contract. This optional standalone test checks the old file's digest, completes the map under schema 1, upgrades to schema 2 and returns to Genesis to claim G07. It then adds Curve and verifies that landing there cannot award G07 a second time.

Every XP claim requires a landing on the quest’s planet. The mission log shows where to collect eligible rewards. On Meridian, M01 preserves the original G01 guild reward and M02 rewards the learner’s first accepted mentor. Open another player’s profile to request mentorship. Check **Profile** for incoming requests and accepted links. Testnet records requests and decisions publicly, including declines and cancellations.

G03 accepts any five distinct arrivals beyond Genesis. G04 v2 requires a verified Blend claim on a supported Testnet game. Release 7 activates G05 and G06 on Testnet. Earlier claims count. Claim G05 on Genesis at level 3 after claiming XP on Genesis and two other planets. Claim G06 there at level 5 after five Medium claims (G05, G07, B03, B06 and S01). External links earn nothing. Varial desktop is the signing target. WalletConnect is deferred. Public Testnet requires separate approval and configuration. Mainnet is disabled. Local fixtures are never published.

## Curve

Select Curve between Blend and XOXNO to rotate the globe, preview a flight or open [Curve Stellar on DefiLlama](https://defillama.com/protocol/curve-stellar). G07 tracks nine planets, including Genesis. On the original eight-planet deployment, the tracker marks Curve as a preview. The [map update](docs/OPERATIONS.md#content-changes) enables recorded visits and makes Curve required for unfinished G07 missions. Earlier awards remain valid. Curve has no DApp quests.

To rehearse the map update with the release 3 binary on a local standalone ledger, run these commands after the locked build. The test verifies the fixture hash, upgrades without a migration, adds Curve and checks that eight landings cannot earn a new G07 reward.

```sh
mkdir -p target/quest-check
stellar contract fetch --network testnet --wasm-hash 6721c2ecbf67570b0968fbc0a1ce904acbdb17d5914e5ae2be05c9efacd8abee --out-file target/quest-check/release3.wasm
TEST_RELEASE3=1 bash tools/ledger-test.sh
```

## Soroban Testnet pilot

The [optional technical quests](docs/MVP.md#soroban-technical-quests) require an approved game upgrade and [dedicated verification service](docs/OPERATIONS.md#soroban-quest-activation). When active, land on Soroban and verify a recent public transaction hash from your registered wallet. S01 covers a direct Wasm deployment, S02 a direct Blend Testnet v2.1 action and S03 an upgrade of your S01 contract. Check the target and reward before approving the separate XP claim. Never enter secret keys in the game.

## Blend v2.1 Testnet pilot

On an upgraded game, claim XP for any one B01–B06 quest. Return to **Genesis → Mission log** to claim G04 for another 50 XP at zero energy cost. Earlier Blend claims on this game count automatically. No new Blend transaction is needed. Release 4 still shows G04 as inactive.

On a configured Testnet site, connect your test wallet and open Blend. Opening Blend or selecting **Refresh from Testnet** reloads your supplies, collateral and loans. Use **Check position** or B06’s **Recheck loan** if you just borrowed in another tab. **Open Blend Testnet** takes you to the official app. The [Blend quests](docs/MVP.md#blend-v21-quests) verify your v2.1 position again when you claim. Older contracts show previews for unsupported quests.

For B04, claim B01 (XLM) or B02 (USDC). In version 2, the game checks that one matching supply has since closed, including any collateral. Other loans can remain open. The release 3 upgrade removes the zero-debt requirement from release 2. Withdrawing collateral can put a loan [at risk of liquidation](https://docs.blend.capital/users/lending-borrowing/liquidations). Check your borrow limit on Blend before withdrawing. B05 version 2 requires two different collateral assets at once. Release 2 accepts one. Existing awards remain valid. Only B06 requires borrowing. Reach level 2 and claim while a test loan is open. Borrowing can lead to liquidation. Use test assets only.

B07 is retired. It no longer counts toward progress. Existing achievements and XP stay in the profile. The client hides B07 on release 2. The release 3 upgrade also blocks direct claims.

For an optional local interoperability test, first build the game Wasm. Fetch the two pinned public Wasm files once. The example verifies their hashes before loading them and uses an isolated position in a local Soroban host. It requires no wallet, funds or deployment.

```bash
mkdir -p target/blend-fixture
stellar contract fetch --network testnet --wasm-hash a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e --out-file target/blend-fixture/pool.wasm
stellar contract fetch --network testnet --wasm-hash 31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9 --out-file target/blend-fixture/factory.wasm
cargo run --locked --offline --example verify_blend
```

To verify in-place upgrades, run the example with each reviewed game Wasm. It checks the digest and tests that earlier B01, B04, B05 and B07 awards survive without allowing duplicate rewards or new B07 claims. The release 4 rehearsal claims all six Blend rewards before upgrading and checks G04 afterward. The release 5 rehearsal preserves exploration progress, activates S01–S03 locally, rejects old receipts, credits each reward once and confirms deactivation preserves earned XP. The release 6 rehearsal upgrades a player with ten claims, verifies all 17 quests are active, then checks the level gates and one-time rewards for G05 and G06.

```bash
mkdir -p target/quest-check
stellar contract fetch --network testnet --wasm-hash d0e74cfd73b68a0d5bb8c8e3ea3894c3ef96f2f33d7b57ed74923630a64bb40e --out-file target/quest-check/blend-release2.wasm
cargo run --locked --offline --example verify_blend -- target/quest-check/blend-release2.wasm
stellar contract fetch --network testnet --wasm-hash de0b9e7fc021244c3c9c77ae7c76eeb9ae6c7d7dd96c2cee4d09101c0a8c81e0 --out-file target/quest-check/b01.wasm
cargo run --locked --offline --example verify_blend -- target/quest-check/b01.wasm
stellar contract fetch --network testnet --wasm-hash f2e2038e836ea0681365d7b65255a8a0fee6da3d80ad4d8499b4aef73d53d48f --out-file target/quest-check/release4.wasm
cargo run --locked --offline --example verify_blend -- target/quest-check/release4.wasm
stellar contract fetch --network testnet --wasm-hash fa095764a37b4d72080c02d20a9f2cc9fcb54a439c0dbbf5b6b9dd11006bec9a --out-file target/quest-check/release5.wasm
cargo run --locked --offline --example verify_blend -- target/quest-check/release5.wasm
stellar contract fetch --network testnet --wasm-hash c91bcc9cefb0bf28aea988da933ec5ec734b1448d9d8076cd47275012e198151 --out-file target/quest-check/release6.wasm
cargo run --locked --offline --example verify_blend -- target/quest-check/release6.wasm
```

[MVP acceptance contract](docs/MVP.md) · [Operations and API](docs/OPERATIONS.md) · [Security and release status](docs/SECURITY.md) · [Later ideas](docs/POST_MVP.md)
