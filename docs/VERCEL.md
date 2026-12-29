# Shared Testnet on Vercel Hobby and Neon Free

The [shared game](https://lumonautica.vercel.app/) uses Stellar Testnet **release 8, schema 2**. The [public configuration](https://lumonautica.vercel.app/api/config) reports guild contacts and Soroban verification enabled. The [on-chain atlas](OPERATIONS.md#contract-administration) lists 11 planets and 21 active quests. A player’s wallet signs each game transaction.

Use sections 1 and 2 for initial setup or configuration checks. For an existing installation with web-only changes, go to [Publish and verify](#3-publish-and-verify). Keep the contract, Wasm pin, original deployment ledger and journal intact. Publication stays with the project owner. Contract changes require [separate approval](SECURITY.md#deployed-testnet-release).

## 1. Prepare the database

1. Use the existing `lumonautica` project, Hobby plan and Frankfurt function region with Fluid Compute. Keep the root at `web`, preset Other, output `dist`, Node 24.x and **Include files outside the root directory** enabled. Use the [versioned commands and routing](../web/vercel.json). The install and build commands run [tools/vercel.sh](../tools/vercel.sh) with a clean environment and the pinned toolchain. Check that dashboard overrides do not replace them with older commands. Vercel manages the function runtime patch version.
2. Use the [Neon integration](https://neon.com/docs/guides/vercel-managed-integration) for a dedicated Frankfurt Free database, Production only. Keep the prefix empty, Sensitive on, preview branching off, Managed Better Auth and Realtime off. Use the password-based pooled `DATABASE_URL`. The client enforces certificate and hostname verification even for Neon's `sslmode=require`. Never use the no-SSL URL.
3. In **Storage → lumonautica-testnet → Query** or **Open in Neon → SQL Editor**, select the correct production branch and dedicated database. As schema owner, run the **whole** [api/schema.sql](../api/schema.sql) once. The file includes a single `DO` block for editors that accept only one statement. It creates empty tables, views and indexes and is safe to repeat for this revision. Don't insert players, checkpoints or rewards. The hosted function never runs DDL.
4. Replace the editor contents with the following query and run it separately. Expect seven true values. If an object is missing, check the selected branch and database before continuing.

```sql
SELECT to_regclass('game_events') IS NOT NULL AS journal,
       to_regclass('checkpoints') IS NOT NULL AS checkpoints,
       to_regclass('index_runs') IS NOT NULL AS leases,
       to_regclass('web_sessions') IS NOT NULL AS sessions,
       to_regclass('contacts') IS NOT NULL AS contacts,
       to_regclass('current_players') IS NOT NULL AS players_view,
       to_regclass('current_guilds') IS NOT NULL AS guilds_view;
```

Restrict access to the project and database. Do not expose the tables through a public data API. For a restricted runtime role grant database CONNECT, schema USAGE, SELECT on the two views and five tables, INSERT on game_events, INSERT and UPDATE on checkpoints and index_runs, and INSERT, UPDATE and DELETE on web_sessions and contacts. Use a separate owner for setup. The default integration credentials can have owner privileges. Review these permissions and use a restricted pooled URL for runtime access before opening to external testers. An integration that also injects the owner credentials remains a trusted part of the production environment.

## 2. Configure Production only

In **Settings → Environment Variables** check the existing `DATABASE_URL` name without revealing it. Set the following values for this release. The website environment is Production and the Stellar network stays Testnet. Leave the system variables enabled so the function can check `VERCEL_ENV`.

| Name | Release 8 value |
|---|---|
| APP_ORIGIN | `https://lumonautica.vercel.app` |
| GAME_NETWORK | `testnet` |
| TESTNET_CONTRACT | `CCQHA2X7WSQVNLMWJD7V3P5U3K5UNV24RBIVJ5E7KQQPVPTUQDCDXIPD` |
| TESTNET_WASM_HASH | `de05369cdf24486ebaebc056a29b42dfd2af7d6b9f23276aef0517cf006f3e69` |
| TESTNET_FIRST_LEDGER | `6474287` |

For the release 7 to 8 transition, update only `TESTNET_WASM_HASH` in Production and deploy the matching frontend and API. Keep the existing verifier, database and original deployment ledger. The exact origin has no trailing slash. Check these values against the approved deployment record on each release. An empty deployment configuration returns visitor mode. A partial configuration fails closed.

Use **Secret** (formerly **Sensitive**) for all secrets. Enter them privately in the dashboard. Never put secrets in chat, screenshots, command arguments, Git, the frontend, or `VITE_*`. Never upload the deployer, administrator, fee recipient or any player's secret.

| Name | Purpose |
|---|---|
| CRON_SECRET | Required for the daily job. Use a password manager to generate a dedicated random 64-character hexadecimal value. |
| TESTNET_RECEIPT_SECRET | Required for S01–S03, SW01–SW02 and A01–A02. Use only the dedicated verifier seed whose public key matches the active on-chain verifier. Keep this identity separate from SEP-10. A new key requires separate on-chain authorization. |
| AUTH_SECRET | Optional contacts. A fresh, dedicated, unfunded SEP-10 Ed25519 Stellar secret seed. |
| CONTACT_KEY | Optional contacts. Independent 32 random bytes in standard padded base64. Back it up separately from Neon. |

The shared game uses all four secrets. In a separate environment without contacts, omit both `AUTH_SECRET` and `CONTACT_KEY`. Setting just one fails initialization. Never replace the encryption key without a migration. No secret is needed for visiting the map. The verifier signs public evidence only and rechecks the approved code and current verifier on each request. The game still checks the claim.

## 3. Publish and verify

1. Run `npm run check`, `npm run lint`, `npm run build:api`, `npm run build`, `bash tools/ledger-test.sh`, `npm run browser`, and `bash tools/security.sh` with the [local prerequisites](../README.md). The hosted install uses the pinned TypeScript compiler to build the function into `target/hosted` before Vercel traces its JavaScript entry. Only `web/dist` is published as static content. Preserve all scanner results. The existing Testnet-only exception does not open the general release gate.
2. After reviewing the exact changes and approving publication, push the reviewed commit to `main` yourself. Avoid the CLI signed into another account. Check the deployment's Git revision, function region and build log. When changing only files outside `web`, check whether Vercel skipped that commit. Redeploying a previous revision uses its old source. Confirm the production domain opens in a private window without Vercel login. No Preview environment needs credentials.
3. Check [public configuration](https://lumonautica.vercel.app/api/config). Compare `contract`, `hash` and `first` with the release table. Expect `contacts: true` and `soroban: true` for the shared game. These flags describe service configuration. This request does not sync the journal or test a receipt. A null response means visitor mode. Check Production scope, build revision and the API rewrite. For a 403 check the exact production hostname and HTTPS. For a 503 open the invocation in Runtime Logs and check the stage in parentheses. `Fastify routing` and `HTTP response` mean the function already passed its startup checks. Share only the stage label when troubleshooting.
4. In Vercel's Cron Jobs page run the maintenance job once after publication. Alternatively, open the leaderboard and refresh it while the initial journal catches up. The [player leaderboard](https://lumonautica.vercel.app/api/rank/players) should reach `stale: false` and a recent ledger. Check that player rows display both `level` and total XP (`score`). Compare guild levels, member counts and unique visitors with Testnet. If the required ledger has expired, stop and follow [journal recovery](OPERATIONS.md#monitoring-backups-and-restoration). Never advance a checkpoint manually.
5. With local processes stopped, verify a Testnet wallet reconnects to its existing progress. Check a roster, mentorship notifications, a recent eligible Soroban proof if enabled, and opt-in guild contacts with two test wallets if enabled. Confirm a signed-out browser cannot read contacts. No wallet action should require the operator's laptop.

## Runtime and recovery

[One Node function](https://vercel.com/docs/functions/runtimes/node-js) handles `/api/*`. The [hosted entry](../web/api/game.js) forwards requests to the [Fastify adapter](../api/hosted.ts), which routes the original HTTP streams. The function checks the deployment and database on startup and leaves schema changes to the operator. Each instance reuses a pool of at most three clients. Indexed reads can process one range of up to 4,000 ledgers. A shared PostgreSQL lease prevents overlapping workers and throttles completed runs for five seconds. Incomplete ranges stay stale. A failed instance's lease expires after 195 seconds. The local continuous indexer should keep its own database.

The [daily schedule](https://vercel.com/docs/cron-jobs/manage-cron-jobs) targets 03:15 UTC. Vercel supplies the bearer secret. A run processes up to 32 ranges, stops starting ranges after 75 seconds, clears expired sessions and samples totals when caught up. Watch failed runs, retention gaps, slow or stale responses and free usage limits. Idle periods can produce a delayed first read. Do not enable paid features to compensate.

To pause public gameplay, remove the three Testnet deployment coordinates together and the service secrets from Production, then redeploy the reviewed revision. Confirm `/api/config` returns null. Protect old deployments, revoke exposed credentials, and retain the database and protected backups. A website rollback does not revert Stellar transactions. Do not roll back to an older game hash.
