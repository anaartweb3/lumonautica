# Lumonautica · Post-MVP features

*Discover Stellar Together.*

Companion to [the MVP specification](MVP.md). The [shared Testnet game](../README.md#judge-walkthrough) is the baseline. Future ideas here have no approved economics or delivery dates. Keep unfinished controls, tables, fees and permissions out of the MVP.

## 1. Guild achievement collection

Meridian hosts guild and mentorship missions. The active [Soroban Testnet pilot](MVP.md#soroban-technical-quests) covers direct deployment, an approved Blend interaction and a subsequent code upgrade. Factory deployments, fee bumps, delegated authorization, additional protocols, durable historical evidence and reducing reliance on a single verifier remain future work. Guild diplomacy and live events also remain future ideas.

Start here if guilds need a shared goal. Derive a read-only collection from indexed events. Show the remaining contributions and who helped, without creating a second currency.

| Example | Qualifying condition |
|---|---|
| First Contact | Five current members have reached level 2 |
| Explorers | Members collectively visited every planet in the published set |
| Specialists | Ten distinct members earned a quest on the same planet |
| Scholars | Five members reached level 5 |
| Veterans | Ten different members claimed a hard quest |
| United Galaxy | The guild collectively completed the published set of permanent quests |

Decide whether to display live progress or award permanent dated badges. Freeze the eligible planet and quest sets for each edition. Require membership when the contribution occurred for competitive awards. Never recycle a contribution through a kick and reinvite. Keep these achievements out of individual XP unless separately balanced.

## 2. Coordinated guild play

### Relay missions

A possible relay lasts 72 hours and requires five different members, three DApps and at least one beginner. One Lumonaut completes an eligible objective and passes the baton to the next. The UI shows the current holder, remaining tasks, deadline and eligible teammates. The guild coordinates externally.

- Freeze the participants, network, beginner definition, mission versions and rules when accepting the relay. Define how to replace an absent participant without resetting the clock.
- Bind each step to a distinct eligible contribution after the previous step. Prevent reuse across competing runs. Require an objective way to check order, membership and completion.
- Decide what happens on withdrawal, removal, deadline, planet deactivation or DApp outage. Preserve personal achievements regardless of the outcome.
- Measure participation and coordination. Avoid ranking by subsecond completion speed.

### Expeditions, raids and world bosses

Allow several simultaneous five-member expeditions per guild, with at most one active expedition per Lumonaut. Use complementary assignments and a shared completion condition. Test small-guild accessibility and fairness for people in different time zones.

World bosses can aggregate contributions across guilds at Meridian or during a DApp launch. Deduplicate contributors across guild changes. Consider a shared board of objectives as an alternative to sequential play. Preserve the fixed map and genuine network-specific objectives. Simulations belong in a clearly separate learning experience.

## 3. Mentorship and community

- Meridian already supports three mentor slots, cross-guild requests and approved profile links. Consider blocking, reporting and anti-spam controls before wider rollout.
- Keep profiles limited to direct links unless multi-hop graphs have safe bounds and cycle handling. Never publish private handles in graph metadata.
- Consider a request-for-help signal on a quest. Continue conversations in external channels. Built-in chat has no planned release.
- Measure independent follow-up by learners. A signed interaction alone cannot establish that teaching occurred.
- Potential later marketplace for free or fixed-price lessons, duration, optional tips and sponsored learning. Before taking payments define mutually confirmed completion, cancellations, timeouts, disputes and refunds. Keep recordings and private conversations off-chain. Require explicit permission for any recording.

## 4. DApp sponsorship and new planets

The MVP administrator can already add a planet. A sponsor portal, campaigns and paid incentives are separate work.

Plan at least one dedicated quest each for Reflector and Thruput. Define a verifiable completion rule for each before enabling rewards. Opening an external link or previewing a flight earns no XP.

Let verified DApp teams propose missions with a limited time window, contract allowlist, target audience, measurable outcome and capped budget. Publish only after review. Consider coordinated launches when a new integration appears, special Meridian events and follow-up visits rather than payment for transaction volume.

Pilot with recognition only. Compare unique activated wallets, returning wallets and completion rates using published denominators. Treat these as wallet metrics. Do not equate them with unique humans. Require consent and data minimization before introducing analytics.

Before real rewards, define who funds them, eligibility, caps, anti-abuse review, settlement, expiry, unclaimed funds and dispute handling. Keep sponsor balances segregated from guild and platform funds. Review applicable legal and security obligations before launch.

## 5. Seasons, competition and recognition

- Consider 30-day seasons, medals, planetary standings and permanent season history. Personal XP and achievements survive every reset.
- Define roster snapshots, contribution eligibility, tie handling and protection against last-minute transfers. Keep seasonal scoring separate from the current sum of member levels. Consider size divisions.
- Explore alliances, joint missions, banners and a permanent gallery of past winners. Planetary prestige must never block other Lumonauts from visiting a DApp.
- Optional cosmetics, artifacts and collectible provenance can commemorate achievements. Avoid paid randomized drops, XP purchases or financial advantages. Evaluate cosmetic distribution and ownership before tokenizing anything.
- Earlier ideas about construction, fuel economies, research trees and colonies remain exploratory. Revisit only if testing shows a clear need. Do not introduce fog of war, procedural maps or travel approvals by default.

## 6. Guild finance and governance

The MVP's one-time creation fee starts at 50 XLM, is bounded to 0–100 XLM and goes directly to the configured administration address. It creates no guild treasury, refundable deposit or membership entitlement.

A future release could support a shared treasury, multisig signers, spending proposals, optional weekly or monthly dues, leadership succession for inactive leaders, votes and formal dissolution. Keep routine travel under individual control.

Before enabling custody, document admission, signer rotation, approval thresholds, recovery, member exits and dissolution. Distinguish refundable contributions, earned dues, donations, restricted sponsor balances, vested individual rewards and unrestricted surplus. Resolve liabilities and restricted balances before any distribution. The last member must never be able to archive a funded guild and strand assets.

The original XP-proportional dissolution idea is unresolved. Permanent personal XP can come from previous guilds. Boosts such as a guild-funded double-XP week make treasury shares manipulable. If distributions are ever introduced, use separately measured, eligible, non-boostable contributions and define the zero-contribution case. Require independent review before handling real funds.

## 7. Identity, cryptography and verification

- **Profile → Guild contacts** already supports manual Discord and Telegram usernames, marked as unverified. Consider optional account ownership verification later. Preserve guild-only visibility, explicit consent and revocation.

- Evaluate privacy-preserving uniqueness credentials before valuable competitions. Specify who attests uniqueness, what data is disclosed, revocation, recovery, accessibility and appeals. Do not treat account age, payments or social handles as proof of humanity.
- Evaluate ML-DSA verification for quest receipts only after measuring signature sizes, fees, SDK compatibility, key rotation and migration. A stronger signature does not establish that the issuer interpreted a transaction correctly.
- Consider multiple independent verifiers, direct on-chain adapters, batch claims or sponsored submission if operational data justifies them. Never allow a relay to spend Lumonaut energy without consent.
- The MVP includes administrator-authorized upgrades, versioned storage, guarded migrations and upgrade events. Evaluate additional multisignature or time-delayed governance later.

## 8. Suggested order for evaluation

1. Test whether new Lumonauts can find their first quest, understand the wallet confirmation and join a guild.
2. Trial guild achievements from existing data, then a single relay without monetary rewards.
3. Compare participation, retention and moderation burden before adding seasons or campaign administration.
4. Evaluate paid features only after separate threat modeling, security review and abuse testing.

The standalone invariant bounty marketplace remains a separate project idea. It has no dependency on this game's launch.

## 9. First external DApp integrations

The [Blend Testnet pilot](MVP.md#blend-v21-quests) covers v2.1 supplies, collateral, borrowing and withdrawals. Consider a rewards quest only after confirming emissions and reliable event attribution. The [Soroswap and Aquarius pilot](../README.md#soroswap-and-aquarius-testnet-pilot) covers one swap and one liquidity deposit per venue. Additional routes, withdrawal support, XOXNO and Reflx are possible later integrations. Players can already land on Curve, earn G07 visit credit and see unique visitors. Its protocol integration remains a preview. Any StableSwap missions would require a separately verified Stellar Testnet deployment and reliable evidence of completion. Review official deployments, actual operation semantics, risks and network support before enabling a new integration. Never infer testnet support from mainnet availability.

**Blend hackathon pilot · v2.1 only.** Use the same reviewed v2.1 pool for transactions and quest verification. Reject legacy v2 activity, including in tests where both pools use the same Wasm hash. The [migration reuses the v2 code](https://github.com/blend-capital/blend-contracts-v2/discussions/64), so the hash alone cannot identify the deployment.

At Stellar Testnet ledger 6,456,336, the [v2.1 pool](https://stellar.expert/explorer/testnet/contract/CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q) referenced the [v2.1 backstop published by Blend](https://github.com/blend-capital/blend-ui/blob/eea41c0cedc734ac23e7746c691b6633d9acd166/.env.testnet). Before upgrades and after each reset, recheck the pool's backstop and confirm membership with that backstop's factory using `is_pool`. Keep the quest disabled if these checks fail.

B04 compares a previously verified XLM or USDC supply with the current position. Its second version checks only the matching supply and collateral. It cannot establish why a position closed or whether withdrawing would be safe. B07 is retired. A small balance can remain after repayment and require more test tokens than the player has. S02 can already verify a qualifying direct repayment as one possible Blend interaction. A future repayment-specific quest would need its own evidence rules and a decision on whether the same action can count twice. Avoid requiring a zero balance or a manual token swap. Keep ID 14 reserved for old awards. A current position cannot establish whether a specific supply, withdrawal, borrow or repayment occurred. Before extending verification beyond recent RPC history, review Blend events and the indexer's retention, replay and gap handling. Avoid encouraging borrowing, circular trades, artificial volume or deposits based on size.
- Require a network-specific allowlist, reviewed contract versions and successful ledger evidence attributable to the registered participant. A URL click, a transaction hash alone or a shared router address is insufficient. Ensure the actual participant, ledger order, destination, operation and outcome match the rule.
- The Soroban pilot checks location and level at claim time. For future rules that require eligibility at the external action, index historical location, level, rules and activation state, including ordering inside a ledger. Define deduplication by action and quest. Allow deliberate milestone overlap only when specified.
- The [Soroban pilot](SECURITY.md#soroban-receipt-verifier) uses Ed25519 receipts with canonical XDR and short expiry. Future integrations that promise long-lived entitlements must retain reviewed evidence beyond the RPC window, preserve earned terms across rule changes and support renewal without duplicate rewards. Keep the signer isolated from administration and CI.
- G04 v2 was Blend-only on release 7. Version 3 in release 8 includes verified Soroswap and Aquarius claims. Recheck the Genesis catalog after enabling new content. G05 requires Genesis plus two other planets with eligible claimed quests. G06 requires five available medium achievements and a reachable minimum level. Release 7 enables both on Testnet. Keep five Medium quests reachable when changing the catalog.
