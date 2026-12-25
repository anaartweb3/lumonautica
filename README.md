# Lumonautica

*Discover Stellar Together.*

Lumonautica is a multiplayer exploration game built around the Stellar ecosystem. Lumonauts travel between planets representing Stellar DApps, complete quests, and level up their guilds together.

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
2. Run `bash tools/ledger-test.sh` for the signed, disposable walkthrough. The founder registers, creates an open guild for 50 local XLM, claims G01, visits Soroswap and claims G02. The guild reaches level 2.
3. The second Lumonaut registers, visits Soroswap, claims G02, then visits Blend, Aquarius, XOXNO and Reflx. The final trip crosses Aquarius. Five distinct arrivals and six hops leave 70 energy before regeneration. Claiming G03 reaches level 2.
4. The explorer joins for free and claims G01. Check for 150 XP, level 2 and a combined guild level of 4. Fly through Aquarius to Meridian, then land on Soroban to finish the map. Claim G07 for 100 XP. The test checks 250 total XP, 55 remaining energy before regeneration, the recipient balance, duplicate rejection, ownership transfer, a same-code upgrade, events and indexed totals.

To exercise the upgrade path, place the [reviewed schema 1 Wasm](docs/SECURITY.md#outstanding-checks) at `target/quest-check/schema1.wasm` and run `TEST_SCHEMA1=1 bash tools/ledger-test.sh` after building the new contract. This optional standalone test checks the old file's digest, completes the map under schema 1, upgrades to schema 2 and claims G07 without another flight.

All five DApps, technical Soroban and diplomatic Meridian are previews. G03 accepts any five distinct arrivals beyond Genesis. Only the game verifies exploration. G04–G06 are inactive. External links earn nothing. Varial desktop is the signing target. WalletConnect is deferred. Public Testnet requires separate approval and configuration. Mainnet is disabled. Local fixtures are never published.

[MVP acceptance contract](docs/MVP.md) · [Operations and API](docs/OPERATIONS.md) · [Security and release status](docs/SECURITY.md) · [Later ideas](docs/POST_MVP.md)
