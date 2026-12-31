# Lumonautica

*Discover Stellar Together.*

Lumonautica is a multiplayer space game where people discover Stellar dApps and learn to use them together. Newcomers can make their first swap, developers can deploy and upgrade a Soroban contract, and both can help the same guild climb the leaderboard.

Our goal is to help Stellar apps reach new users and give players a reason to return. For example, a swap on Soroswap gives you test USDC that you can supply on Blend v2.1 or pair with test XLM on Aquarius. You can ask a player from another guild to mentor you, then help the next newcomer through their first swap.

## How to run

**[Play on Stellar Testnet](https://lumonautica.vercel.app/)** — No setup required. Select Meridian and choose **Preview flight** to explore without a wallet, or open **Leaderboard → Lumonauts** to see live standings. To register and earn XP, use a funded Stellar Testnet account and follow the [judge walkthrough](#judge-walkthrough). Use test assets only.

### Explore locally

From the repository root on Linux or WSL, use Node.js 24.24.0 and npm 11.21.3. The visitor preview needs no environment variables, wallet or database.

```sh
npm ci --ignore-scripts
npm run build
npm run api
```

Open [the local game](http://127.0.0.1:3100). The preview shows five core quests and lets you plan flights or check a wallet connection. It cannot register players, save progress or award XP. For hot reload, run `npm run dev` in another terminal. Keep both servers on loopback.

To run a connected instance, see [server configuration](docs/OPERATIONS.md#configuration-and-launch) and [the environment variable list](.env.example). The server reads its process environment. Keep secrets outside the checkout.

## How it works

The [Stellar Testnet game contract](https://stellar.expert/explorer/testnet/contract/CCQHA2X7WSQVNLMWJD7V3P5U3K5UNV24RBIVJ5E7KQQPVPTUQDCDXIPD) records travel, XP, guilds and mentorship. It reads Blend v2.1 positions directly. For Soroban, Soroswap and Aquarius quests, the API verifies transactions through Stellar RPC and signs receipts that the contract checks before awarding XP. A PostgreSQL index of game events powers the leaderboards.

**Release 8 contract ID**

`CCQHA2X7WSQVNLMWJD7V3P5U3K5UNV24RBIVJ5E7KQQPVPTUQDCDXIPD`

[Live configuration](https://lumonautica.vercel.app/api/config) · [Upgrade and map transactions](docs/SECURITY.md#deployed-testnet-release) · [Testnet limitations](docs/SECURITY.md#testnet-only-exception) · [Vercel and Neon setup](docs/VERCEL.md)

The shared Testnet game has **11 planets and 21 active quests**. A new Lumonaut can earn **1,800 XP** and reach **level 6**. Six planets host quests. Curve, XOXNO, Reflx, Reflector and Thruput count toward exploration but have no protocol quests yet. Mainnet is a read-only preview.

| Claim on | Quests | Count | XP |
|---|---|---:|---:|
| Genesis | G02–G07 · Exploration and milestones | 6 | 700 |
| Blend | B01–B06 · Testnet v2.1 positions | 6 | 400 |
| Soroban | S01–S03 · Verified transactions | 3 | 300 |
| Meridian | M01–M02 · Guilds and mentorship | 2 | 100 |
| Soroswap | SW01–SW02 · Swap and liquidity | 2 | 150 |
| Aquarius | A01–A02 · Swap and liquidity | 2 | 150 |

## Judge walkthrough

1. Open the hosted galaxy as a visitor. Inspect the map, preview a flight and open **Leaderboard → Lumonauts** to see rank, level and total XP.
2. To save progress, connect Varial desktop or choose a compatible wallet through Stellar Wallets Kit. Use a separate funded Stellar Testnet account. Register a new Lumonaut or reconnect to an existing one. Review each transaction in the wallet. Use test assets only. The next steps assume a new character.
3. Take six **separate flights**. Follow Genesis → Soroswap → Blend → Curve → XOXNO → Aquarius → Genesis. Only the final destination of each flight counts. This costs 30 of your starting 100 energy.
4. Open **Genesis → Mission log** and claim G02 and G03 for 50 XP each. You’re now level 2 without a guild creation fee or external protocol action. Stellar network fees still apply.
5. Join an open guild or apply and wait for approval. Fly to Meridian to claim M01. For M02, request a mentor from another player’s profile and claim on Meridian once they accept. Requests and decisions are public on Testnet, including declines and cancellations.

The mission log covers every planet. Look for **Ready to claim** and land on the quest’s home planet to collect XP. **Hide completed** filters the list without changing totals. Planets with all their active quests claimed get a **Completed** label. Claim the last active reward to see **Galaxy complete!**

See the [quest catalog](docs/MVP.md#7-quest-system-and-playable-launch-content) for requirements, [Blend](#blend-v21-testnet-pilot) for position checks and [Soroban](#soroban-testnet-pilot) for transaction verification.

**Profile** shows mentorship requests and accepted links. The three mentor slots include pending requests. Mentors can belong to any guild or none. Under **Guild contacts**, you can choose to share manually entered Discord and Telegram usernames with current guildmates. The game does not verify ownership of those names.

## Map and wallet controls

The Celestial Atlas opens in visitor mode. Select Genesis for the mission log or open Meridian and choose **Preview flight** to fly via Aquarius. Preview flights cost nothing and record no visits. Drag a globe in its detail view to rotate it, or focus the rotation control and use the arrow keys. The pause button stops motion. The map also respects the system reduced-motion setting.

Pan by dragging or using the arrows, zoom with the wheel or + and −, and press Home to recenter. Planet list offers an alternative to the map.

### Switching networks and connecting a wallet

Select the network button in the header to choose **Testnet** or **Mainnet**. The checkmark shows the active map. Visitors can switch maps immediately without a wallet check. When a wallet is connected, the selector also shows its network. Changing maps ends the game session.

Mainnet is a local read-only preview with no live data, account access, signing or transactions. A reload starts on Testnet.

Open **Connect wallet** to choose a supported wallet. WalletConnect is planned for a later release.

- **Connect Varial** opens the direct desktop connection. Choose **Settings → Network → Testnet** in [Varial](https://varialwallet.com/changelog).
- **Stellar Wallets Kit** checks this browser for Scopuly, Noir, Cactus Link and D'CENT Wallet. Enable your extension or open the game in the wallet’s built-in browser, then select **Check again**. Choose a detected wallet that supports Stellar Testnet in your installed version. If it only offers Mainnet, use a different wallet.

Choose a separate test account. If prompted to change networks, switch to Stellar Testnet in the wallet and select it again in the game. Connecting shares your public address and network. No signature or funding is required to connect. The game asks for a signature separately when you register, perform a game action or access private guild contacts.

While Testnet loads, you can explore the map and preview flights. If the connection stalls, the game retries automatically. Open the mission log or leaderboard and select **Retry now** to check sooner. You can leave the panel open while it reconnects.

## Verify the game

Install the exact Rust toolchain from `rust-toolchain.toml`, Stellar CLI 30.1.0 and Docker. Run the following in order. The ledger test starts and stops standalone Stellar and PostgreSQL on random loopback ports. Linux x86-64 container digests are pinned. The first run downloads the official images.

```sh
bash tools/build.sh
npm run build:api
bash tools/ledger-test.sh
node_modules/.bin/playwright install chromium --only-shell
npm run browser
bash tools/security.sh
```

The build script runs contract tests, creates a locked Wasm, installs the web dependencies, checks types and lint, and builds the site. `npm run build:api` compiles and tests the hosted API entry point. The ledger script includes PostgreSQL tests.

Playwright needs a matching Chromium build in the environment running the tests. If `npm run browser` reports a missing executable, repeat `node_modules/.bin/playwright install chromium --only-shell` in that same Linux or WSL shell. This uses the locked Playwright version. Set `CHROMIUM` only if you already have a compatible headless executable. Screenshots go to `test-results/`. The security command needs the scanners listed in [the release notes](docs/SECURITY.md).

## Standalone ledger walkthrough

This automated test runs against disposable local services. It never publishes fixtures or signs on public Testnet.

1. Inspect the map, planet list, travel costs and mission log before connecting. Open the leaderboard. An unconfigured deployment has no standings.
2. Run `bash tools/ledger-test.sh` for the signed, disposable walkthrough. The founder registers, creates an open guild for 50 local XLM, visits Soroswap, returns to Genesis for G02 and continues via Soroban to Meridian for M01.
3. The explorer lands on Soroswap, Blend, Aquarius, XOXNO, Reflector and Reflx, then returns through Aquarius to Genesis. Claim G02 and G03 on Genesis for level 2 with 60 energy remaining.
4. The explorer joins for free and flies via Aquarius to Meridian to claim M01. Land on Soroban and Thruput, fly via Soroswap and Blend to Curve, then return to Genesis to claim G07. The explorer has 250 XP and 10 energy before regeneration. The founder accepts a mentorship request. The explorer returns to Meridian to claim M02, reaching 300 XP and level 3. The test also checks the indexed graph, fee transfer, duplicate rejection and upgrade.

To exercise the upgrade path, place the [reviewed schema 1 Wasm](docs/SECURITY.md#upgrade-fixtures) at `target/quest-check/schema1.wasm` and run `TEST_SCHEMA1=1 bash tools/ledger-test.sh` after building the new contract. This optional standalone test checks the old file's digest, completes the map under schema 1, upgrades to schema 2 and adds Curve, Reflector and Thruput. The explorer can still claim the original G07 award once on Genesis.

## Genesis and Meridian milestones

G03 accepts any five distinct landings beyond Genesis. M01 preserves the original G01 guild reward. The learner earns M02 for their first accepted mentor.

On Testnet, claim G05 on Genesis at level 3 after claiming XP on Genesis and two other planets. Claim G06 there at level 5 after five Medium claims from G05, G07, B03, B06, S01, SW02 and A02. Earlier qualifying awards count.

## Curve

Curve is reachable between Blend and XOXNO. The [release 4 map update](docs/OPERATIONS.md#content-changes) made Curve required for unfinished G07 missions. Earlier awards remain valid. On release 8, G07 counts eleven planets, including Genesis at registration. Curve has no protocol quests yet. Opening [Curve Stellar on DefiLlama](https://defillama.com/protocol/curve-stellar) earns no XP.

To rehearse the map update with the release 3 binary on a local standalone ledger, run these commands after the locked build. The test verifies the fixture hash, upgrades without a migration, adds Curve and checks that eight landings cannot earn a new G07 reward.

```sh
mkdir -p target/quest-check
stellar contract fetch --network testnet --wasm-hash 6721c2ecbf67570b0968fbc0a1ce904acbdb17d5914e5ae2be05c9efacd8abee --out-file target/quest-check/release3.wasm
TEST_RELEASE3=1 bash tools/ledger-test.sh
```

## Reflector and Thruput

[Reflector](https://reflector.network/) connects XOXNO and Reflx. [Thruput](https://www.thruput.network/) connects Soroswap and Soroban. These are exploration destinations with no dedicated quests yet. The game makes no oracle calls and stays on the selected network.

On the full map, G07 requires all eleven planets, including Genesis at registration. Only landings on the contract map count. Flight previews are free and give no credit. Expanding the map preserves earned and claimed awards.

To rehearse the [two map additions](docs/OPERATIONS.md#content-changes) after the locked build, run the following commands. The test checks the release 7 fixture hash, upgrades a disposable local instance, verifies both landings and claims an existing nine-planet award.

```sh
mkdir -p target/quest-check
stellar contract fetch --network testnet --wasm-hash 0acba9825722b991e19bd4a023e3645ea302cd103843e3698e4347b7bd534871 --out-file target/quest-check/release7.wasm
TEST_RELEASE7=1 bash tools/ledger-test.sh
```

## Soroban Testnet pilot

The [technical quests](docs/MVP.md#soroban-technical-quests) are active on the shared game. Use your registered wallet after registration and [verifier activation](docs/OPERATIONS.md#soroban-quest-activation).

- **S01** · Deploy a Wasm contract directly. Use the deployment transaction hash. Uploading code alone does not count.
- **S02** · Call the reviewed Blend v2.1 Testnet pool directly with a qualifying action such as supplying test XLM.
- **S03** · Claim S01 and upgrade that same contract to different Wasm on a later ledger than deployment.

Land on Soroban, enter the recent public transaction hash and choose **Verify transaction**. Check the target and reward before approving the separate **Claim XP** transaction. The claim publicly links the two actions. Never enter secret keys in the game.

## Soroswap and Aquarius Testnet pilot

Release 8 adds two quests per exchange. Use your registered Stellar Testnet wallet and land on the corresponding planet. The API and game must have the [same active verifier](docs/OPERATIONS.md#soroban-quest-activation). The game uses one XLM/USDC pool per exchange and the same [test USDC issuer as Blend](#blend-v21-verification).

| Quest | Planet | Action | Level | XP | Energy |
|---|---|---|---:|---:|---:|
| SW01 · First swap | Soroswap | Swap test XLM for test USDC | 1 | 50 | 5 |
| SW02 · Liquidity provider | Soroswap | Deposit both assets and receive new shares | 2 | 100 | 10 |
| A01 · Aquarius trader | Aquarius | Swap test XLM for test USDC | 1 | 50 | 5 |
| A02 · Ocean of liquidity | Aquarius | Deposit both assets and receive new shares | 2 | 100 | 10 |

1. Choose **Review swap**. If your account lacks this USDC trustline, review and approve that separately first. It reserves test XLM. Review the swap again to spend 1 test XLM. Check the issuer, minimum output and network fee.
2. At level 2, **Review liquidity deposit** quotes up to 0.25 test XLM and the corresponding amount of USDC, capped at 0.10 test USDC. The app applies a 1% margin to swap output, Soroswap deposit amounts or Aquarius shares. **Liquidity stays in the pool.** The game has no withdrawal flow.
3. After confirmation the app saves the public transaction hash in this browser and requests verification. Approve **Claim XP** separately on the same planet. Claims publicly link the wallet and transaction. If verification times out, retry with the same hash. **Verify an existing transaction** accepts recent matching direct calls from this wallet while RPC history is available. Transferring shares gives no credit.

Each quest pays once. Claiming any of the four also qualifies for G04 on Genesis. SW02 and A02 are Medium, so G05, G07, S01, SW02 and A02 provide one way to finish G06 without borrowing.

## Blend v2.1 Testnet pilot

Claim XP for any one B01–B06 quest, then return to **Genesis → Mission log** to claim G04 for another 50 XP at zero energy cost. Earlier Blend awards on this game count. Meridian quests and S02 alone do not unlock G04.

Use the same wallet on [Blend Testnet](https://testnet.blend.capital/) and select the **Testnet v2.1** pool. Return to Blend in Lumonautica and choose **Check position** or B06’s **Recheck loan**. Opening the planet or selecting **Refresh from Testnet** also reloads your position.

- **B01** · Supply test XLM and keep it supplied until you claim on Blend.
- **B02** · Supply Blend’s test USDC (issuer `GATA…5V56`) and keep it supplied until you claim on Blend. [Circle’s Testnet USDC](https://developers.circle.com/stablecoins/usdc-contract-addresses) has a different issuer and won’t count. Check the full issuer below before adding a trustline.
- **B03** · Supply three distinct assets from XLM, USDC, wETH and wBTC. Collateral counts toward supply.
- **B04** · Claim B01 (XLM) or B02 (USDC). On a later ledger the matching supply and collateral must both be closed. Other loans can remain open. Withdrawing collateral can put a loan [at risk of liquidation](https://docs.blend.capital/users/lending-borrowing/liquidations). Check your borrow limit on Blend before withdrawing.
- **B05** · Use two different assets as collateral at once. No loan is required.
- **B06** · Reach level 2 and claim while a qualifying test loan is open. Borrowing can lead to liquidation. You can skip B06, finish G06 using other Medium quests and still reach level 6.

B07 is retired. It no longer counts toward progress. Existing achievements and XP stay in the profile.

### Blend v2.1 verification

The [game contract](contract/src/quests/blend.rs) verifies all six Blend quests **on-chain when the player claims XP**. It checks the fixed pool and factory addresses and their Wasm hashes, calls the factory’s `is_pool`, then reads `get_reserve_list` and `get_positions` for the claiming wallet. For B02, reserve 3 must match the USDC contract below and the wallet must have positive supply or collateral shares there. The game only reads Blend state. Players manage their positions on Blend.

| Stellar Testnet | Address |
|---|---|
| Pool | [`CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q`](https://stellar.expert/explorer/testnet/contract/CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q) |
| Factory | [`CBZXXYZKUENGUY3BZMA57Z4IZSV2DFT32NDXIHCGCG76677HPWSJ73PS`](https://stellar.expert/explorer/testnet/contract/CBZXXYZKUENGUY3BZMA57Z4IZSV2DFT32NDXIHCGCG76677HPWSJ73PS) |
| Backstop | [`CBGSFY6NR5TSCQJH5EGVMCFTHLZBCAO7YPIW426WSD46V3TESPA3U6DI`](https://stellar.expert/explorer/testnet/contract/CBGSFY6NR5TSCQJH5EGVMCFTHLZBCAO7YPIW426WSD46V3TESPA3U6DI) |
| USDC issuer | `GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56` |
| USDC reserve contract | [`CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`](https://stellar.expert/explorer/testnet/contract/CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU) |

[Blend v2.1 reuses v2 code](https://github.com/blend-capital/blend-contracts-v2/discussions/64), so a Wasm hash alone cannot identify the deployment. The [browser position check](web/src/blend.ts) and [S02 verifier](api/soroban.ts) also check that the pool points to the [published v2.1 backstop](https://github.com/blend-capital/blend-ui/blob/eea41c0cedc734ac23e7746c691b6633d9acd166/.env.testnet) and that the backstop points to the factory above. S02 verifies a specific transaction using a signed receipt. B01–B06 use the current position directly.

### Local Blend interoperability test

For an optional local interoperability test, first build the game Wasm. Fetch the two pinned public Wasm files once. The example verifies their hashes before loading them and uses an isolated position in a local Soroban host. It requires no wallet, funds or deployment.

```bash
mkdir -p target/blend-fixture
stellar contract fetch --network testnet --wasm-hash a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e --out-file target/blend-fixture/pool.wasm
stellar contract fetch --network testnet --wasm-hash 31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9 --out-file target/blend-fixture/factory.wasm
cargo run --locked --offline --example verify_blend
```

To verify in-place upgrades, run the example with each reviewed game Wasm. It checks the digest and tests that earlier B01, B04, B05 and B07 awards survive without allowing duplicate rewards or new B07 claims. The release 4 rehearsal claims all six Blend rewards before upgrading and checks G04 afterward. The release 5 rehearsal preserves exploration progress, activates S01–S03 locally, rejects old receipts, credits each reward once and confirms deactivation preserves earned XP. The release 6 rehearsal checks the level gates and one-time rewards for G05 and G06. The release 7 rehearsal verifies that the new catalog has 21 active quests and preserves 13 previous claims, the map and the verifier.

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
stellar contract fetch --network testnet --wasm-hash 0acba9825722b991e19bd4a023e3645ea302cd103843e3698e4347b7bd534871 --out-file target/quest-check/release7.wasm
cargo run --locked --offline --example verify_blend -- target/quest-check/release7.wasm
```

[MVP acceptance contract](docs/MVP.md) · [Operations and API](docs/OPERATIONS.md) · [Security and release status](docs/SECURITY.md) · [Later ideas](docs/POST_MVP.md)
