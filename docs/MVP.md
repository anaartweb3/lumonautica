# Lumonautica · Stellar game MVP specification

*Discover Stellar Together.*

This document describes the current game and its acceptance criteria. See the [hosted walkthrough](../README.md#judge-walkthrough), [deployment settings](VERCEL.md#2-configure-production-only) and [release status](SECURITY.md). [POST_MVP.md](POST_MVP.md) records ideas outside this release.

Use **Lumonaut** for one participant and **Lumonauts** for the community throughout the interface, onboarding and documentation. Keep the slogan exactly as written above.

## 1. Read before building

Build a responsive multiplayer web game where a Lumonaut explores a fixed galaxy, discovers Stellar applications, earns permanent XP and contributes to a guild. The galaxy itself is the progression screen. A beginner should understand where they are, what they can do next and how their action helps their guild within a minute.

These decisions define the scope of the MVP.

- Use Celestial Atlas with original textured planets, atmospheric lighting, restrained depth and parallax, smooth spacecraft travel, minimal controls and elegant typography. Prefer SVG and CSS. Discuss additional rendering dependencies before adding them.
- Use React, TypeScript, Vite, Fastify, PostgreSQL, a dedicated Stellar RPC indexer and SEP-10. Prioritize Varial desktop (formerly Freighter) with the official @stellar/varial-sdk. Offer Stellar Wallets Kit below Varial for compatible Scopuly, Noir, Cactus Link and D'CENT providers. WalletConnect is deferred. Serve development tools only on localhost, restrict filesystem access, keep secrets out of client environment variables and serve production builds independently of Vite. Review Vite advisories including GHSA-p4f5-76q4-ffq7 before installing and before deployment.
- The shared Testnet game runs release 7 with nine planets, six Genesis quests, six Blend quests, three Soroban quests and two Meridian quests. The unconfigured preview marks only G02, G03, G07, M01 and M02 active and cannot record progress. Use local fixtures for development.
- Default to Testnet with Mainnet signing disabled. Require separate explicit approval for each deployment, public administrator and recipient addresses, and any paid service. Keep the hosting budget at $0. No fabricated public activity or real spending.
- Keep CI and the general release gate strict. A manual Testnet deployment may use the [reviewed native RustSec exception](SECURITY.md#testnet-only-exception) for the exact locked build. This does not authorize deployment.
- Allow the administrator to upgrade contract code. Require versioned storage, guarded migrations, upgrade events and two-step ownership transfer. The guild creation fee starts at 50 XLM and may range from 0 to 100 XLM inclusive. Send it directly to the configured administration address.

### Success criteria

- A newcomer can register, travel, complete verified exploration quests, claim XP, reach level 2 and join a guild without paying the guild creation fee. Network fees can still apply.
- A founder can create a guild immediately at level 1 for the displayed fee. Lumonauts can progress independently before joining.
- A guild benefits when members level up. Leaving or switching never erases personal progress. Someone inspecting an achievement can understand which action earned it.
- The full multiplayer loop runs on Stellar Testnet. Mainnet displays an offline map only. Keep deployments, data and credentials isolated if a future Mainnet release is approved.
- No investment, trading volume, wallet balance or transaction speed multiplier. Prefer low-cost, useful actions. Never present game exploration as verified DApp adoption. Do not encourage repeated unnecessary transactions, borrowing, leverage or speculative activity to progress.

## 2. First session and interface

### Galaxy

The eleven worlds on the local map have distinct palettes. Genesis has blue oceans, Soroswap violet lava, Blend green rings, Aquarius pink storm bands, XOXNO multicolored ice and Reflx copper rings. Soroban is a technical world with blue circuitry. Meridian is a diplomatic world with golden cities. Curve has a rainbow current and a curved grid over cobalt seas. Reflector has facets of silver and turquoise ice. Orange streaks race across Thruput. Use local surface maps on rotating globes, orbiting moons, star parallax and directional highlights. Allow pausing ambient motion. Provide static views for reduced motion and manual rotation in the planet detail view.

Hover or focus a world to see the route. Select **Preview flight** to follow the ship through every hop. Keep the route visibly marked as a preview. This is a local visualization with no signing, spending, visit credit or changes to the confirmed location. Show confirmed travel only after ledger confirmation.

During Testnet startup, keep the map and flight previews available. Wait for the live catalog before showing quest counts and XP totals. Only an explicit `null` configuration selects the local preview. Give the configuration request 15 seconds. Retry failed startup reads with increasing delays up to one minute, pause retries in hidden tabs or offline, and recheck when the tab becomes visible or connectivity returns. Offer **Retry now** in the open panel and update it in place on recovery.

After startup, background refreshes run independently of flight previews. Retry a transient background read once. If data remains unavailable, keep the last confirmed state visible, indicate delayed sync and clear that notice on recovery. Show explicit errors for failed manual refreshes. Never automatically repeat a signature request or transaction submission.

Open directly on a full-screen interactive star map. Visitors can inspect public planets, routes, quest descriptions and real standings before connecting a wallet. A read-only visitor cannot submit actions. Start registered Lumonauts at Genesis. No fog of war, procedurally changing geography, planet level locks, mandatory guild membership or guild travel approvals.

Use a dark, legible sky, distinctive planet silhouettes, restrained animation and a visible ship at the confirmed Lumonaut location. Keep labels readable at different zoom levels. Use a fixed authored layout per network. Decorative stars have no gameplay meaning. Show newly added planets with a short reveal on first observation, with a static alternative for reduced motion.

- Persistent controls show network, wallet, Lumonaut level, progress toward next level, energy, current planet and guild where applicable.
- Pan, zoom, recenter and select. Highlight the shortest route, intermediate stops, hop count, energy cost and remaining energy. Display the exact transaction action and estimated network fee separately.
- A planet opens a side panel on desktop or a bottom sheet on mobile. Show status, description, verified destination domain, travel control and quests ordered by availability and difficulty. Inactive planets stay visible and traversable.
- Each live Testnet planet panel shows public unique visitors, counted once per wallet and planet from indexed first visits for this deployment. Registration counts at Genesis. Only confirmed arrivals count elsewhere. Map clicks, preview flights, intermediate hops and repeat landings add nothing. Label delayed totals and distinguish missing data from zero. Keep Testnet counts out of the static and Mainnet previews.
- Show a quest's objective, evidence criteria, minimum level, XP, energy, activity window if any and explanation for each unavailable state. Distinguish travel, viewing a preview and claiming. Opening a URL awards nothing.
- The mission log opens from Genesis or the map shortcut. The **Hide completed** switch defaults to off and remembers the preference in this browser. Hide only quests recorded as claimed in the player’s profile. Keep unclaimed rewards, other quest states and the full active quest progress visible.
- Highlight eligible rewards with **Ready to claim** and show where to land when away. Keep the claim button on the quest’s home planet. Count completion by permanent quest ID against the current active catalog. Show **Completed** in the planet list and on the map when every active quest on that world is claimed. On the map, the current location and route preview take priority. Worlds with no active quests do not earn a completion badge.
- Show the maximum network fee at review, including the Testnet inclusion bid. Use the recent 90th percentile of Soroban inclusion fees, bounded between 100 and 2,000 stroops (0.0002 test XLM maximum). Fall back to the base fee if the estimate is unavailable. The simulated contract resource fee is separate from this cap.
- Keep transaction progress visible in the open panel or on the map. Show account and contract checks, fee estimation, wallet approval, submission and Testnet confirmation separately. Show elapsed time for the current step and link slow confirmations to Stellar Expert. Retry status reads only. Keep the pending hash until the ledger confirms success, failure or a missing transaction past its signed deadline. Wallet approval alone never counts as success.
- Animate movement after confirmation. A confirmed XP claim opens a dismissible reward dialog showing the quest, XP gained, level progress and any level increase or guild contribution. Show **Galaxy complete!** when the confirmed claim finishes the last active quest. If the profile read lags, show the confirmed reward while waiting for the updated totals. Reconnecting and routine refreshes must not replay old rewards. Present pending, rejected, expired, failed, indexer-delayed and offline states. Never imply success while a transaction is unresolved.
- Provide list-based navigation equivalent to the map, keyboard controls, visible focus, screen-reader status announcements, sufficient contrast, touch targets and reduced motion. Target WCAG 2.2 AA. Never rely solely on color. Pause expensive animation in background tabs. Test a narrow mobile viewport and desktop.

### Other views

| View | Required behavior |
|---|---|
| Guild | Search active guilds, inspect roster, level and application mode, create, join, manage requests and roles, leave or transfer leadership. Open a member's or applicant's profile and use Back to return to the same guild, scroll position and selected player. Preserve the directory search and page. Show archived guilds only by history or direct link. |
| Leaderboard | Show rank, name, level and total XP for Lumonauts. Show rank, name, guild level and member count for guilds. Display the viewer’s rank when available, the indexed ledger and paging controls. Use real standings from the selected deployment. |
| Profile | Generated avatar, username, wallet, XP, level, next threshold, energy, location, visits, completed quests, achievements, current guild and role, previous guilds and leadership history. Show direct mentorship links, incoming and outgoing requests on the owner’s profile, and opt-in guild contacts with an unverified warning. |
| Administration | Provide documented, authenticated contract commands or a minimal restricted interface. All authority is enforced by the contract. A graphical admin dashboard is optional. |

Keep navigation to Galaxy, Guild, Leaderboard and Profile. Use plain English by default. Keep the visual focus on the map. No generic marketing page, dead buttons or references to unimplemented features. Show a deliberate preview state for future planets.

## 3. Networks and identity

Use one game contract deployment per network from the same reviewed code. Namespace every database record, cache key, verifier, RPC configuration and session by network and deployment. Use an explicit trusted network passphrase and contract ID. Never derive them solely from untrusted client parameters. Testnet has its own currency, progression, names, guilds and leaderboard. Never transfer achievements between networks.

Start on Testnet. The homepage network selector displays the active map and checks the selected wallet’s network only for connected players. Visitors can switch maps without contacting a wallet. If a player tries to connect on another network, guide them to Testnet in their wallet and recheck the network passphrase while the prompt is open. Wait for the player to select their wallet again before requesting access. The Mainnet option is an explicitly read-only local preview. Live Mainnet data, account access and signing remain disabled. Switching wallet, network or deployment cancels stale prompts, clears private data, invalidates the session and reloads the appropriate map. Reject wallet/network mismatches before any game action.

One Lumonaut per authenticated wallet address per deployment. Registration is atomic, requires wallet authorization and initializes Genesis, level 1, 0 XP, 100 energy, no guild and Genesis visited. Reject repeated registration. Do not request private keys, seed phrases or custody.

After Testnet confirms registration, welcome the Lumonaut by name in a dismissible dialog. Show level, XP and energy from the confirmed profile and offer a direct link to Genesis quests. If the profile read lags, allow a refresh without asking the player to register again.

On reconnect, return registered players to the galaxy once Testnet confirms their profile. Keep the wallet open for new players to register. Opening the wallet manually always gives access to account details and the profile without replaying the welcome.

| Data | Rule |
|---|---|
| Username | Permanent and unique per deployment. Allow 3–30 ASCII letters, digits or underscores. Show the rules and explain invalid input beside the field. Offer an optional correction for spaces. Reserve admin, administrator, support, lumonautica, stellar, system and moderator. Check uniqueness and reserved names without regard to case while preserving the original spelling. Reserve the normalized key atomically on-chain. |
| Avatar | Deterministically generate locally from the wallet address using a stable versioned algorithm and original or licensed visual assets. No upload or external avatar request. |
| Public | Wallet address, username, generated avatar, guild membership and roles, membership history, achievements, XP and level. Disclose that on-chain locations and activity are public before registration. |
| Guild contacts | Players may enter Telegram and Discord usernames by hand in Profile and explicitly share them with their current guild. Both the editor and readers see an unverified username warning. Lumonautica cannot confirm accuracy or account ownership. No social login or external account connection is required. |

Store contacts off-chain only. Show the guild number before sharing. Only the owner can edit, stop sharing or delete contacts. Stopping sharing keeps the names private. Leaving or being removed ends sharing until the owner opts in again, including after rejoining the same guild. An old form cannot authorize sharing after a wallet or membership change. A mentorship link alone gives no access.

Private contacts require a fresh authenticated session. Verify a wallet-signed, one-use, short-lived challenge bound to domain, network, wallet and session using a reviewed Stellar authentication flow. Validate current membership of both viewer and subject on every private read. Deny when freshness cannot be established. Never return contacts through public profiles, events, HTML caches, analytics, logs or search. Use private no-store responses. Former viewers could retain what they previously saw. Explain this before opt-in.

## 4. Progression and energy

Store authoritative integer XP on-chain. Level is the greatest integer L ≥ 1 for which **50 × L × (L − 1) ≤ XP**. Use bounded integer arithmetic, checked intermediates and integer search. No floating-point level logic. The table illustrates early progression, not a level cap.

| Level | Total XP | XP to next level |
|---:|---:|---:|
| 1 | 0 | 100 |
| 2 | 100 | 200 |
| 3 | 300 | 300 |
| 4 | 600 | 400 |
| 5 | 1,000 | 500 |
| 6 | 1,500 | 600 |
| 7 | 2,100 | 700 |
| 8 | 2,800 | 800 |
| 9 | 3,600 | 900 |
| 10 | 4,500 | 1,000 |

At 2,450 XP show level 7, 350/700 toward level 8. Award XP once per quest ID. Retain all XP, claims and achievements through guild changes and content edits.

| Energy rule | Value |
|---|---:|
| Starting and maximum | 100 |
| Regeneration | 1 per 360 elapsed seconds, 10 per hour |
| Full refill from zero | 10 hours |
| Each adjacent jump | 5 |
| Maximum consecutive jumps from full | 20 |
| Quest cost | Integer 0–100 per quest, charged once at successful claim |

No energy purchases, transfers or background regeneration jobs. Use ledger time. On a write, calculate whole ticks since the stored timestamp and clamp to 100. If full, set the timestamp to now before spending to discard excess banked time. Otherwise advance the timestamp by exactly the consumed whole ticks, preserving partial intervals. Then subtract the requested cost if affordable. Reads preview the same calculation without mutating state. Failed actions leave game state unchanged. Network fees may still be incurred.

## 5. Guild rules

| Property | Requirement |
|---|---|
| Create | Level 1 or higher, no existing membership, initial 50 XLM creation fee configurable by game admin from 0 to 100 XLM inclusive |
| Join | Level 2 or higher, no existing membership, no game fee, no cooldown |
| Capacity | 1–50 current members including leader and moderators. One active guild per Lumonaut per deployment. |
| Roster | Show each member’s name, role and level. Sort by highest level first, then by name A–Z ignoring case. Show members awaiting level data last. Keep member actions collapsed by default. Leaders and moderators can expand one eligible member’s actions at a time using a separate button. Selecting the member still opens their profile. |
| Pending applications | Leaders and moderators see a count on Guild and a list ordered oldest first. Show the applicant’s current indexed level and the time of the latest pending request in the viewer’s local time. Refresh every 20 seconds while the game is visible and online. Hide the badge when no requests are pending or updates are delayed. |
| Leadership offers | Show a gold crown on Guild only for the intended member or moderator, separately from any application count. Use the same refresh and freshness rules. Clear the crown on cancellation, reassignment, acceptance or membership loss. Check the current contract offer before showing Accept leadership. |
| Recruitment | The creation form starts with “By application”. The leader or a moderator approves or rejects each application. With “Open”, eligible players join immediately. The leader can change the mode later. |
| Public identity | Unique numeric ID, unique active name, creation date, optional description, generated emblem. Archiving releases the name for reuse with a new permanent ID. |
| Roles | Exactly one leader. Leader appoints/demotes moderators. Members can leave voluntarily. |
| Level | Sum of all current members' Lumonaut levels. No averaging, tenure adjustments or automatic guild achievement rewards. |

### Creation and fees

Guild names use the same 3–30 ASCII letters, digits, underscores and reserved names as Lumonaut names, with single spaces also allowed between words. Check active guild names for uniqueness without regard to capitalization. Descriptions allow up to 160 printable ASCII characters excluding angle brackets. Use a text area with a live count and explain invalid characters before submission.

Show the 50-member limit, recruitment rules and configured Testnet fee in the form. Explain that the nonrefundable fee discourages spam when the fee is positive. Show the full payment address at transaction review. Outside clicks must leave the creation form and its review open. Cancel, Close and Escape remain available. Closing the review or rejecting the transaction preserves the draft.

Display the network, creation fee, fee recipient and estimated network fee before signing. Pass expected fee and recipient into the authorized creation action. Reject stale values and request a new confirmation. Transfer the exact configured native XLM amount from the creator directly to the configured administration address within the same invocation as creation. Use the network's verified native asset contract and integer units. Never accept a client-selected token. Confirm the recipient is valid and distinct from the game contract. Reject negative amounts and out-of-policy fee changes. Publish fee changes.

Creation, payment, name reservation, leadership, membership and level initialization either all succeed or all roll back. No guild or pooled game balance. No automatic fee refund on exit or archival. Joining a guild is free apart from possible network fees. The creation fee does not establish unique human identity.

### Membership and history

- Check membership, capacity, role, guild status and level at execution, including application approval. Prevent stale requests from rejoining a Lumonaut after a membership change. Allow withdrawal of pending requests. Use a membership generation number to invalidate stale approvals.
- Moderators may process applicants and remove ordinary members. Only the leader manages moderators, recruitment settings and leadership transfer. Prevent self-promotion, moderator escalation and removal of the leader. Require the successor's acceptance.
- A leader with others remaining must transfer leadership before leaving. The final member's exit automatically archives the guild, clears its active name reservation, sets level to zero and closes recruitment. Archived guilds are read-only and cannot be reactivated. Preserve IDs and history.
- Update cached guild level atomically. Add the joining member's full level, subtract their current level on exit or removal, and add new level minus old level on XP changes. Never charge old guilds or credit two guilds. A late claim affects the Lumonaut's current guild only.
- Record membership and leadership events for the timeline. Do not rely on an unbounded on-chain history array. Preserve snapshots of names and dates even if a name is reused.
- Rank Lumonauts by descending total XP and active guilds by descending guild level. Equal scores share a rank. Order ties by wallet address or numeric guild ID and show 20 entries per page. The MVP has no monetary prizes. A founder still contributes level 1. Level gates and fees add friction but do not prevent coordinated multi-wallet play.

## 6. Galaxy configuration and travel

Store a predefined graph in Soroban. A planet has a permanent ID, name, description, DApp URL where applicable, adjacent IDs, active flag, version and visual metadata or a content-addressed metadata reference. Quests reference their planet ID. Keep large artwork off-chain. Use bounded strings and bounded adjacency lists. Validate metadata and HTTPS links against approved origins before publication and again when rendering.

The seed map is adjustable by the administrator. Each line is a two-way edge. Genesis is the permanent starting node.

```text
Genesis  — Soroswap
Genesis  — Aquarius
Soroswap — Blend
Blend    — Aquarius
Aquarius — XOXNO
Aquarius — Reflx
Genesis  — Soroban
Soroban  — Meridian
Meridian — Aquarius
Blend    — Curve
Curve    — XOXNO
XOXNO    — Reflector
Reflector — Reflx
Soroswap — Thruput
Thruput  — Soroban
```

Curve (ID 8) represents [Curve Finance’s Stellar StableSwap deployment](https://news.curve.finance/curve-is-live-on-stellar/). Its panel links to the [Curve Stellar overview on DefiLlama](https://defillama.com/protocol/curve-stellar). The release 4 map edit connected Curve to Blend and XOXNO. Signed landings count toward unique visitors and G07. The **Preview** label means that Curve has no swap or liquidity quests. Only the original eight-planet map uses a display-only Curve.

[Reflector](https://reflector.network/) (ID 9) represents a price oracle. [Stellar Project Thruput](https://stellar.org/blog/foundation-news/introducing-stellar-project-thruput) (ID 10) explores parallel execution. Both support landings on the eleven-planet map. On earlier standard maps, each missing destination is available for flight previews only. These cost no energy and record no visits.

All Lumonauts may visit every planet, including inactive or preview locations. No Lumonaut or guild level gates on travel. Deactivation suspends new qualifying quest activity only. Keep the planet, connections, visit history and existing valid claims. No hard deletion or ID reuse.

Use breadth-first search in the frontend for the shortest path with stable tie-breaking. Include inactive planets. Display the complete route and require one wallet confirmation for the journey. The submitted route includes origin and destination. Require 2–21 nodes, matching origin, known IDs, distinct adjacent edges and sufficient energy. Reject repeated nodes, self-loops and invalid paths. Charge 5 × (node count − 1). Validate against current edges even if the frontend preview is stale. No on-chain pathfinding. Reject journeys over 20 hops, and offer a reachable intermediate stop.

Update location, energy and destination visit flag atomically. Only the final destination counts as visited. Passing through a planet does not qualify as being stationed there. Emit origin, destination, Lumonaut, cost and route or route reference. Example Genesis → Aquarius → Reflx takes 75 energy to 65 in one transaction. If an edge disappears before execution, fail without moving or consuming game energy.

Require admin graph updates to preserve connectivity to Genesis, including inactive nodes. Use bounded graph sizes and validate atomic graph edits against network resource limits. Test that every configured node can be reached, including by separate journeys with refills.

## 7. Quest system and playable launch content

**Current scope.** The shared release 7 map accepts nine destinations. New local contracts accept eleven. Genesis and Meridian award game milestones. Blend checks current Testnet v2.1 positions on-chain. Soroban uses signed receipts for recent successful Testnet transactions. The local Soroswap and Aquarius quests share that verifier. XOXNO, Reflx, Curve, Reflector and Thruput have no protocol quests. Count visits as game activity only. Clearly label previews and avoid implying endorsement. Use verified official links or the reviewed Curve information page.

### Quest definition

Each quest has a never-reused ID, version, planet ID, name, description, difficulty (easy, medium, hard), minimum level ≥ 1, positive integer XP reward, energy cost 0–100, active flag, typed objective with bounded parameters, and optional metadata reference. Difficulty does not hard-code the level or reward. Do not execute arbitrary admin-supplied code. Validate objective types, references, bounds and reachability before enabling content.

### Genesis and Meridian catalog

Genesis hosts G02–G07. Meridian hosts M01 and M02. The mission log counts active quests across all planets and shows the remaining destinations for G07. Until G07 is claimed, registered players can select the progress shortcut near the top of Genesis to jump to the quest. It also links to Blend, Soroban and Meridian for their rewards. A connected game uses the catalog returned by its contract. The shared game uses schema 2.

| ID | Quest | Difficulty | Min level | XP | Energy | Launch condition |
|---|---|---|---:|---:|---:|---|
| M01 | Create or join a guild | Easy | 1 | 50 | 0 | First successful creation or admission. Joining itself requires level 2. |
| M02 | Find your mentor | Easy | 1 | 50 | 0 | A mentor accepts the learner’s first successful request. Only the learner earns this award. |
| G02 | Visit your first external planet | Easy | 1 | 50 | 0 | First arrival at any destination other than Genesis, including previews. |
| G03 | Visit five different planets | Easy | 1 | 50 | 0 | Any five distinct non-Genesis final destinations on the deployed map. |
| G04 | Complete your first external DApp quest | Easy | 1 | 50 | 0 | Claim a Blend quest or, in the local pilot, a Soroswap or Aquarius quest. Existing verified claims count. |
| G05 | Complete quests on three different planets | Medium | 3 | 150 | 0 | On Testnet, claim XP for quests on Genesis and two distinct other planets. |
| G06 | Complete five medium quests | Hard | 5 | 300 | 0 | On Testnet, claim five different Medium quests. Release 7 includes G05, G07, B03, B06 and S01. The local build adds SW02 and A02. |
| G07 | Visit all planets | Medium | 1 | 100 | 0 | Register at Genesis and land on every other planet on the contract map. |

G04 is a Testnet-only milestone. Version 2 in release 7 uses the earliest recorded B01–B06 claim on the same game contract and wallet. Local version 3 also accepts SW01, SW02, A01 and A02 and preserves earlier awards. A visit, a position, or an external link alone never qualifies. The player can claim the Genesis bonus once on Genesis, even after closing the position. Meridian quests and Soroban receipts, including S02, do not qualify. Never show a claim button without the game's entitlement.

Release 7 activates G05 and G06 as fixed version 2 milestones on Testnet. The contract reads lifetime claim counters on status and claim, so earlier achievements qualify without a migration. Claim either reward once on Genesis. G05 uses the home recorded with each award. A legacy G01 award counts toward Genesis even though ID 1 now appears as M01 on Meridian. The two other planets must be distinct from each other and Genesis. Five visits to preview locations do not qualify. For G06 use the difficulty recorded at award time. Never let a quest count itself.

G07 counts each final destination once. Genesis counts on registration. Release 7 requires eight additional landings, including Curve. The expanded map also requires Reflector and Thruput. Flying through a planet, previewing a route or opening a planet panel gives no credit. Claim the one-time reward on Genesis with no guild requirement. Only a contract entitlement enables the claim. Players who already covered the map at migration qualify immediately. Later map additions expand the target for unfinished players and preserve earned and claimed rewards.

**Free route on the eleven-planet map.** Register at Genesis with 100 energy. Land on Soroswap, Blend, Aquarius, XOXNO, Reflector and Reflx in separate journeys. Fly back through Aquarius to Genesis. Claim G02 and G03 there for level 2 with 60 energy left. Join a guild for free, land on Meridian via Aquarius and claim M01. Land on Soroban and Thruput, fly via Soroswap and Blend to Curve, then return to Genesis through Blend and Soroswap. Claim G07 for 250 total XP with 10 energy left before regeneration. If another Lumonaut accepts a mentor request, fly to Meridian via Aquarius to claim M02 and reach level 3.

**Founder route.** At level 1 create a guild, visit Soroswap and fly back to Genesis for G02. Continue via Soroban to Meridian and claim M01. The founder reaches level 2 and contributes two levels to the guild.

The five core quests (G02, G03, G07, M01 and M02) offer 300 XP. The shared Testnet game offers **1,500 XP across 17 quests**. On release 7, skipping B06 also rules out G06, leaving 1,100 XP. With verification active the local [exchange pilot](../README.md#soroswap-and-aquarius-testnet-pilot) brings the total to **1,800 XP across 21 quests**. Skipping B06 still allows G06, leaving 1,700 XP and level 6. Never seed fake achievements on a public deployment. Recheck reachability after map or quest edits, including a route to level 2 without a guild creation fee.

### Meridian and mentorship

M01 retains G01’s numeric ID 1. Preserve claimed snapshots and prior XP. Route unclaimed guild awards to Meridian on maps containing it, retaining their original terms. Maps without Meridian keep the original guild objective on Genesis until the planet is added. M02 uses ID 15. Either milestone can be earned elsewhere. Claim each on Meridian.

A registered Lumonaut can request mentorship from another registered player in any guild or none. Each learner has three slots shared by active links and pending requests. Only the named mentor can accept or decline. The learner can cancel before acceptance. Either participant can end a link. Leaving a guild or ending a link preserves M02 eligibility and earned XP. Reject self-links, duplicates, direct reciprocal pairs and stale decisions. Longer cycles confer no benefit. Do not award XP to mentors.

Warn before signing that requests, decisions and removals are permanently public in ledger history, even after cancellation or refusal. Keep contact details out of these records. Show pending requests in Profile and a count on the Profile menu. Poll while visible every 20 seconds and hide stale counts. Only accepted direct links appear in the interactive profile graph. Page incoming requests five at a time and mentees three at a time. A signed link establishes mutual consent only.

### Blend v2.1 quests

All six use home planet 2. B04 and B05 have used version 2 since release 3. Their permanent IDs and one-time rewards stay unchanged. The UI follows the individual quest versions in the contract’s atlas. Other quests remain at version 1. The mission log links to Blend. Only active quests in the connected contract's atlas offer XP. Other objectives appear as previews with unsigned position checks. The mission log and planet panels share the **Hide completed** preference. The unconfigured visitor site and Mainnet map do not query Blend.

| Quest | Permanent ID | Difficulty | Min level | XP | Energy | Current Testnet v2.1 position |
|---|---|---|---|---|---|---|
| B01 · Blend supplier | 8 | Easy | 1 | 50 | 5 | Supply test XLM. |
| B02 · USDC supplier | 9 | Easy | 1 | 50 | 5 | Supply [Blend’s test USDC](../README.md#blend-v21-verification) (issuer `GATA…5V56`) until claim. Circle’s test USDC won’t count. |
| B03 · Diversified supplier | 10 | Medium | 2 | 100 | 10 | Supply at least three different assets at once from XLM, USDC, wETH and wBTC. |
| B04 · First withdrawal | 11 | Easy | 1 | 50 | 5 | Claim B01 (XLM) or B02 (USDC). On a later ledger hold neither supply nor collateral in at least one matching asset. Pool debt does not affect version 2. |
| B05 · Collateral ready | 12 | Easy | 1 | 50 | 5 | Hold positive collateral in at least two distinct reviewed reserves at once. Ordinary supply and debt do not count. |
| B06 · First loan | 13 | Medium | 2 | 100 | 10 | Hold debt in a reviewed reserve. Claim before repayment. |

Use the connected account on [Blend Testnet](https://testnet.blend.capital/) in **Testnet v2.1**. Opening Blend, returning to the tab and pressing **Refresh from Testnet** each trigger a position check. Use **Check position** or **Recheck loan** on B06 after borrowing. The position summary shows remaining debt by asset. Where rate data is available, round the estimate up to the smallest token unit so tiny balances remain visible. The browser only reads public state. Players manage test assets on Blend and can use existing positions. Among Blend quests, only B06 requires a loan. Warn players that withdrawing collateral while a loan is open can lead to liquidation. Show which claimed assets remain supplied. For legacy B04 version 1, explain the zero-debt requirement. If one matching supply is already closed, confirm the asset by name and make clear that no further withdrawal is needed. Never treat a small loan as zero. All borrowing objectives are Testnet only.

Claim on the active Blend planet. The contract checks the player's position and issues each one-time award atomically in an authorized `claim_xp`. For B01–B03, each pinned reserve with positive supply or collateral shares counts once. For B05, only collateral shares count. The same position can contribute to multiple objectives. B04 uses a previous XLM or USDC claim, including a B01 claim from release 1. A zero balance alone never qualifies. B04 verifies a change in position and cannot identify the transaction that caused it. There is no holding period or size bonus. After confirmation the reward is permanent. The claim records the Blend planet bit as evidence. Eligibility never depends on indexer availability.

**Retired reward.** B07 (Debt free, ID 14) is excluded from all mission lists, previews, progress and available XP, even when release 2 still advertises it. A repayment can leave a small debt that the player lacks the test asset to clear. The release 3 upgrade rejects new claims. Keep the ID reserved and preserve prior awards, XP and profile history.

### Soroswap and Aquarius quests

The [pilot walkthrough](../README.md#soroswap-and-aquarius-testnet-pilot) lists rewards and spending limits. Planet 1 hosts SW01 and SW02 (IDs 19 and 20). Planet 3 hosts A01 and A02 (IDs 21 and 22). Both use the same test USDC as Blend. Each quest accepts an independent transaction. No prerequisite swap is needed if the wallet already holds the tokens.

Swaps require a direct positive XLM to USDC trade paid by and settled to the player. Liquidity deposits require positive net contributions of both tokens and new shares minted to the player. Only the pinned pool and method for each quest qualify. Registration and verifier activation must precede the action. Check level, location and energy at claim time. The shared receipt and replay rules below apply. No Mainnet transactions, arbitrary routing, approvals for future spending or withdrawals.

### Soroban technical quests

S01–S03 are active on Soroban (planet 6) in the shared game. Release 6 introduced the pilot. Fresh deployments omit these quests until the administrator activates a dedicated verification key. The API needs the corresponding signer to issue receipts.

| Quest | Permanent ID | Difficulty | Min level | XP | Energy | Successful action |
|---|---:|---|---:|---:|---:|---|
| S01 · First Deployment | 16 | Medium | 2 | 100 | 10 | Deploy Wasm with a direct `CreateContractV2` from your wallet and salt. Uploads and factory deployments do not qualify. |
| S02 · Contract Explorer | 17 | Easy | 1 | 50 | 5 | Call `submit` directly on the reviewed Blend v2.1 Testnet pool. A positive supply, collateral supply, withdrawal, collateral withdrawal, borrow or repayment event must identify your wallet. Supplying test XLM is sufficient. |
| S03 · Contract Architect | 18 | Hard | 3 | 150 | 15 | Claim S01. Submit an upgrade of that same address from the same wallet, on a later ledger than deployment. The executable must change to different Wasm. |

Use the registered wallet to perform the external action after registration and activation. Land on Soroban, paste the recent transaction hash and choose **Verify transaction**. Only a successful verification enables the claim. Review the action, target address, ledger, XP, energy and network fee and approve the game transaction in your wallet. The claim makes the association with the original transaction public. No private key, seed, signed envelope, manual contract address or custom RPC endpoint belongs in this form.

The pilot accepts one direct, source-authorized operation per transaction. It excludes fee bumps, source overrides, nested actions and Lumonautica calls. S02 covers a historical action. B01–B06 still check current Blend positions independently. Only a Blend quest claim unlocks G04. Each Soroban quest awards XP once per wallet. Each transaction can support at most one Soroban reward across the game.

The API looks up the transaction by hash in recent Stellar Testnet RPC history. The receipt expires 120 ledgers after issuance. A player can verify again while the transaction remains available and meets the current rules. Unavailable or ambiguous evidence cannot be verified. No global historical scan or additional indexer is needed. See [verifier trust](SECURITY.md#soroban-receipt-verifier) and [activation](OPERATIONS.md#soroban-quest-activation).

### Manual Claim XP

1. Show inactive, locked (with reason), available, in progress, claimable and claimed states. A previously earned unclaimed entitlement takes priority over later edits or deactivation.
2. Record eligible game milestones such as first visits, guild admission and accepted mentorship by wallet and permanent quest ID. Save the earned version, XP, energy, home, difficulty and evidence. Players can earn milestones away from their home planet. Blend eligibility depends on the position at claim time. Soroban claims require a valid, unexpired receipt.
3. Derive G04 from permanent qualifying claims under its current version. When reading status or claiming G05 or G06, check lifetime counters and the player’s current level. G05 and G06 v2 also include earlier claims, excluding retired B07. The evidence records a planet mask for G05 and a Medium quest count for G06. For expansion beyond Genesis, specify versioned counters or baselines for newly enabled objectives. Repeated visits to an already counted location never add another distinct visit.
4. The Lumonaut explicitly clicks **Claim XP** and authorizes one transaction per quest. Read the stored or derived entitlement, verify the Lumonaut and one-time status, refresh energy and check affordability. Derive all XP and cost values from contract state. Atomically consume energy, mark claimed, update totals and counters, credit XP, apply the current guild level delta, evaluate any newly earned milestones and emit events. No automatic XP or recursive payment of dependent awards.
5. A stored game entitlement survives travel, guild changes, quest edits and deactivation. A changed reward applies only to future earnings. Every claim requires the stored location to match the quest’s home planet. A preview or an intermediate hop cannot satisfy this check. Show eligibility and the required destination in the log while away. Failed or duplicate claims cannot spend game energy or grant additional XP. Version edits never create a second claim on the same ID.
6. Show the estimated ready time if energy is insufficient. Stored game entitlements have no claim deadline. A position preview or an expired receipt cannot guarantee a reward. After an ambiguous submission, reconcile on-chain state before offering retry. A second tab or indexer replay must not produce another award.

Quest state is distinct from travel. A Lumonaut can visit and leave an inactive planet. An inactive destination cannot issue new local quest entitlements. Genesis travel awards concern the active Genesis objective, including visits to preview planets. Keep Genesis active for onboarding.

## 8. Implementation architecture

Use Rust and Soroban with one deployable game contract per network and four domain areas. Use the approved stack in section 1 and SDF public Testnet RPC for the shared game. The optional technical and exchange quests share one off-chain verification key. No separate token, custody or post-quantum component for this release.

| Module | Owns | Representative interface |
|---|---|---|
| Players and mentorship | Registration, name reservation, total XP, level, energy clock and mentor links | `register`, `player`, `status`, `memberships`, `mentors`, `request_mentor`, `answer_mentor`, `cancel_mentor`, `end_mentorship` |
| Guilds | Public identity, roles, membership, applications, fees, cached guild level, archival | `guild`, `create_guild`, `join`, `apply`, `approve`, `reject`, `withdraw_request`, `recruitment`, `change_role`, `remove`, `offer_leadership`, `accept_leadership`, `leave` |
| Galaxy | Planets, graph, location and destination visits | `atlas`, `status`, `travel`, `configure_planet`, `edit_edges` |
| Quests | Definitions, eligibility, claims, counters and receipt verification | `atlas`, `status`, `claim_xp`, `configure_quest`, `proof_context`, `set_verifier`, `claim_soroban` |

Keep entry points and orchestration in a thin contract facade. Shared authorization, admin configuration, errors, storage keys and event types can be separate files. Each domain owns its writes. The facade coordinates internal calls in one atomic invocation. No public raw setter for XP, energy, membership totals or claims. Design explicit error codes and human-readable UI mappings.

### State and indexing

The shared Testnet website uses one same-origin Vercel Function and a private Neon PostgreSQL database. The dedicated RPC indexer runs in bounded batches on indexed reads and on an authenticated daily schedule. During catch-up, incomplete results stay marked stale. An empty index replays public events from the original deployment ledger. Session revocation and one-time SEP-10 challenges work across instances. Keep the continuous local worker for development. See the [hosting procedure](VERCEL.md).

- Store persistent records per Lumonaut, normalized name, guild, active guild name, member, request, location, planet, visit, quest, entitlement and completion. Use a single authoritative current guild pointer per Lumonaut. Enforce consistency with the roster. Bound collections, key lengths and per-call operations. Avoid reading every Lumonaut or every quest to process one action.
- Separate game-level guild archival from Soroban storage archival. Maintain TTL for instance, code and durable data. Estimate costs, define renewal thresholds, monitor and test restoration. An archived key must never be treated as an unused username, new wallet or unclaimed quest. Do not use temporary storage for permanent progress.
- Publish versioned events for registration, membership/role changes, leadership transfer, guild creation/archival, fee/configuration changes, travel, first visits, entitlement, claims and level changes. Include stable IDs, relevant deltas and versions. Do not emit private handles or secrets.
- Start indexing at deployment. Persist ordered events and checkpoints transactionally. Deduplicate by network, deployment, transaction hash and event index. Replaying a range is safe. Monitor lag and gaps, retain durable history and back up the index. RPC event history is bounded. Document a backfill source or backup procedure before production. Mark incomplete timelines and stale rankings visibly.
- Read current profiles and claims from contract `status`. Derive guild history, rosters, mentorship lists, visitor counts and standings from the indexed event journal. Read current contract state for authorization and pending transaction reconciliation. Periodically compare indexed totals with on-chain values. Test a rebuild from saved events.
- Off-chain services also handle authentication and private contacts. Document API request/response shapes, pagination, data retention and deletion. Keep private contacts out of public indexes.

### Administration

Require explicit admin authorization for every privileged invocation. Initialize atomically with the intended admin and network configuration. Require two-step admin transfer with acceptance by the new address. Separate the fee destination from permission checks. Record old/new configuration and version. Keep keys outside the application. No arbitrary admin XP grants, Lumonaut impersonation, balance edits or deletion of earned records. Document the reviewed upgrade and migration procedure and its trust assumptions before deployment.

## 9. Security and supply-chain requirements

Apply these controls during development, CI and release. A passing checklist is not a security guarantee.

### Contract and transaction safety

- Define a threat model covering untrusted browsers and indexers, duplicate claims, stale transactions, compromised dependencies, private contact disclosure, malicious metadata, admin misuse and accidental mainnet actions. Treat wallet count as distinct addresses only. The preview route is automatable. Do not claim bot resistance beyond the stated caps and validation.
- Require the acting address's authorization for every mutation affecting a Lumonaut. Check exact role, target and associated guild on-chain. Bind authorizations to the actual arguments. Reject cross-network configuration and stale fee quotes. Use the official SDK for serialization and signing. Never ask users to sign opaque arbitrary payloads.
- Build transactions from approved contract IDs, methods and displayed arguments. Simulate, validate the resulting calls and authorization entries, show expected effects and fees, obtain explicit wallet consent, submit and verify confirmed success. Never trust a client-supplied success flag. Reject unexpected transfers or authorization scope. Distinguish fee payment from the action's authority.
- Use checked integer arithmetic, validation before side effects, bounded loops, unique immutable IDs and atomic updates. Treat external contract calls as trust boundaries. Only use the configured native asset contract for guild fees. Do not incorporate unreviewed generic contract execution.
- Cap repetitive rewards with permanent one-time keys. No per-click, volume or speed bonuses. Rate-limit application endpoints without relying on them for contract correctness. A Lumonaut can call Soroban directly. Do not add activation filters, hidden penalties or cooldowns to the published level and ranking rules.

### Application and operations

- Apply least privilege, TLS, secure session storage, short lifetimes, logout/revocation, CSRF defenses for cookie-based writes, strict origin checks, restrictive CORS and CSP, anti-framing, input schemas and output escaping. Never render untrusted HTML or fetch arbitrary metadata URLs on the server. Validate links and reject unsafe schemes.
- Minimize personal data. Encrypt private records and backups, restrict operator access and redact logs. No third-party analytics, advertising, tracking scripts or external AI services without approval. Use separate credentials for local, testnet and production. Keep secrets in a managed secret store or protected local development environment. Never commit secrets, log signing material or place administrative keys in browser code.
- Document incident response, key rotation, backups, restore drills, monitoring and a safe deployment rollback plan. Require explicit human approval for production credentials, paid services and mainnet deployment. Independent contract review is recommended before accepting real fees.

### Dependencies and builds

1. Prefer native capabilities and official, well-known, actively maintained packages. Justify every direct dependency, including wallet adapters, build tools and CI helpers. Review canonical publisher/repository, maintainers, release history, licensing, advisories, provenance and transitive additions. Reject unknown forks and lookalike packages.
2. Select current, compatible, reviewed releases at implementation time. Pin exact direct versions, including Rust dependencies with exact requirements, development dependencies, Rust toolchain, Stellar CLI, package manager, runtime and build images by digest. No floating branches, latest tags, wildcards or broad ranges. Document compatibility and pin dates. Do not invent unverified version numbers in this brief.
3. Commit Cargo.lock and the approved web stack's lockfile. Enforce locked builds and tests, such as cargo build --locked and cargo test --locked, plus the official Stellar contract build with a verified locked resolution. Fail on unexpected manifest or lockfile drift. Use frozen clean installs, for example npm ci if npm is selected. Verify package integrity and registry origin.
4. Disable dependency lifecycle scripts by default where supported. Explicitly review and allow only necessary scripts. Treat Rust build scripts, procedural macros and tooling as executable code. Isolate builds from deployment credentials, restrict network access after dependency resolution and avoid remote shell installers. Separate private and public package namespaces.
5. Pin CI actions to reviewed immutable full commit SHAs or equivalent verified locked resolutions. Use read-only default tokens, protected branches, reviewed dependency changes, isolated untrusted pull requests and separately approved release jobs. Never expose signing credentials to untrusted builds.
6. Scan direct and transitive dependencies and secrets on changes and on a schedule. Block unresolved exploitable high/critical findings. Review updates in separate changes, including transitive diffs, and patch promptly. Pinning does not replace maintenance.
7. Produce a dependency inventory, build provenance and release hashes. Rebuild in a clean environment, verify the Wasm hash and record the network, contract ID, configuration version and source revision. Verify deployed artifacts against the approved release. Serve reviewed assets locally where feasible.

## 10. Release and acceptance

1. Review changes to the design, stack, wallet, operating costs and configuration. Confirm that level 2 is reachable through travel alone and verify the exact guild creation fee and recipient.
2. Run deterministic contract tests for the two onboarding paths, role rules, fee atomicity and one-time XP.
3. For each approved Testnet release, verify the on-chain atlas against the intended map and catalog. The release 7 baseline has nine planets and G02–G07, M01–M02, B01–B06 and S01–S03 active. Check wallet prompts, confirmation states and map updates. Record confirmed Testnet transaction references.
4. Verify indexed guild history, rankings and restricted contacts. Test privacy after membership changes and recovery from indexer interruptions.
5. Run the acceptance suite below. Keep the setup reproducible and the [Testnet walkthrough](../README.md#judge-walkthrough) current. Mainnet requires separate authorization and security review.

### Minimum acceptance tests

| Area | Expected result |
|---|---|
| Identity | Duplicate wallet and case-folded names fail atomically. Invalid names rejected. Avatar stable. No cross-network progress. |
| Exploration | New Lumonaut begins at Genesis with 100 energy. Unaffiliated Lumonaut can travel to previews. Invalid edge, forged origin, repeated node or insufficient energy leaves location and energy unchanged. |
| Time | 359 seconds adds zero, 360 adds one, partial time survives spending, 10 hours refills an empty tank. No credit banked past cap. |
| Routes | Two adjacent hops cost 10 in one transaction. Only the final destination increments distinct visits. Deactivating a node still permits entry, transit and exit. Disconnected edits fail. |
| Progression | Both walkthroughs produce the stated XP and guild levels. Test every threshold immediately below, at and above. Test multi-level awards and overflow rejection. |
| Claims | Unauthorized, duplicate and concurrent claims cannot double-credit. Earn then travel, change guild, edit reward or deactivate. Original entitlement remains claimable once. Energy shortfall allows retry. |
| Content | Previews never claim external use. G04 accepts earlier and new verified Blend claims and the four local exchange claims once per wallet. G05 requires Genesis plus two distinct others. G06 requires five qualifying claims. S01–S03 reject reused, expired or mismatched proofs. S02 alone cannot unlock G04. G07 pays 100 XP once for a complete map, including verified pre-upgrade completions. Disabled and impossible quests do not block level 2. |
| Fees | Level 1 can create but cannot join. Payment goes directly to displayed recipient. Stale fee, wrong recipient, insufficient funds or duplicate name rolls back all game changes and creation payment. |
| Guilds | Capacity race admits only one 50th Lumonaut. No dual membership. Kicks, voluntary exits, transfers and rejoining maintain exact totals. Last exit archives once. Archived identity survives name reuse. |
| Permissions | Unprivileged changes, cross-guild moderation and invalid promotions fail. Former members lose access to contacts. Unauthenticated reads and stale sessions fail closed. |
| Indexing | Duplicate events, restart, lag, missing ranges and restoration do not invent completions or overwrite authoritative state. Verify player levels and XP, guild totals and member counts, rank ties, pagination and history reconstruction. |
| UX | Keyboard and touch navigation, reduced motion, narrow mobile and desktop, rejected wallet prompts, timeout, retry, network switch and empty states all work. Check ready rewards, per-planet completion and the final celebration. A refresh must not replay a reward. No fake live data or dead controls. |
| Release | Clean locked builds, formatting, lint, type checks, contract and integration tests, dependency review, artifact checks and documented remaining risks. |

Use property tests for arbitrary legal membership sequences and energy updates. Assert the cached guild sum matches an independent recomputation, every active guild has one leader, no Lumonaut receives the same quest twice, and personal XP never decreases. Exercise genuine authorization in integration tests. Mocked authorization alone is insufficient.

### Deliverables

Include source, tests, lockfiles, seed configuration, deployment scripts, sample environment without secrets and documentation for local setup, network selection, configuration, fee changes, admin transfer, indexing, backups, privacy, adding planets and quests, and extending verification. Provide a short judge walkthrough requiring no video. Clearly disclose the Testnet scope, preview worlds, level limits, disabled Mainnet actions and untested behavior. Do not report unrun checks as passed.

### Primary implementation references

Recheck these when selecting pinned versions. They document platform behavior. Game mechanics and policy choices are defined above.

- [Stellar authorization](https://developers.stellar.org/docs/learn/fundamentals/contract-development/authorization)
- [Stellar transactions and operations](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions)
- [Stellar RPC event retention](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents)
- [Soroban storage maintenance](https://developers.stellar.org/docs/build/guides/archival/keep-data-alive)
- [Cargo locked builds](https://doc.rust-lang.org/cargo/commands/cargo-build.html)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
- [npm clean installs, if selected](https://docs.npmjs.com/cli/commands/npm-ci/)
