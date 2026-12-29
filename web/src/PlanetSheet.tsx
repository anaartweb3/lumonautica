import { useEffect, useState, type ReactNode } from "react";
import {
	type Act,
	type Network,
	type Status,
	type Planet,
	type Atlas,
	shortest,
	CURVE_PLANET,
	REFLECTOR_PLANET,
	THRUPUT_PLANET,
	MERIDIAN,
	origins,
	numberOfVisits,
	milestoneProgress,
	explorationProgress,
	claimState,
	BLEND_PLANET,
	isBlendQuest,
	SOROBAN,
	isSorobanQuest,
	dexHome,
	isDexQuest,
	type DexId,
	questCode,
} from "./game.ts";
import { SorobanQuest } from "./SorobanQuest.tsx";
import { BlendQuest } from "./BlendQuest.tsx";
import {
	ClaimDestination,
	QuestClaim,
	QuestLabel,
	useQuestFilter,
} from "./QuestClaim.tsx";
import { Icon } from "./Art.tsx";
import { Globe, theme } from "./Globe.tsx";
import { useSky } from "./artwork.ts";

type Count = { visitors: number; stale: boolean };

function VisitorCount({ p, network }: { p: Planet; network: Network | null }) {
	const [count, setCount] = useState<Count | string>("Loading…");
	useEffect(() => {
		if (!network) return;
		const controller = new AbortController();
		async function load() {
			const response = await fetch(`/api/planets/${p.id}/visitors`, {
				cache: "no-store",
				signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
			});
			if (!response.ok) throw Error();
			const data: Count | null = await response.json();
			if (controller.signal.aborted) return;
			if (data === null) return setCount("Waiting for the first update.");
			if (
				!Number.isSafeInteger(data.visitors) ||
				data.visitors < 0 ||
				typeof data.stale !== "boolean"
			)
				throw Error();
			setCount(data);
		}
		void load().catch(() => {
			if (!controller.signal.aborted) setCount("Count unavailable.");
		});
		return () => controller.abort();
	}, [network, p.id]);

	if (!network) return null;
	return (
		<div
			className="planet-visitors"
			style={theme(p.art)}
			role="status"
			aria-atomic="true"
		>
			<Icon name="visitors" size={21} />
			<div>
				Unique visitors
				<span className="visitor-detail">
					{typeof count === "string"
						? count
						: count.stale
							? "Testnet updates delayed"
							: "Each Testnet wallet counts once."}
				</span>
			</div>
			<strong>
				{typeof count === "string" ? "—" : count.visitors.toLocaleString()}
			</strong>
		</div>
	);
}

type Props = {
	manualRefresh: number;
	loadingTestnet: boolean;
	readOnly: boolean;
	moving: boolean;
	preview: () => void;
	p: Planet;
	atlas: Atlas;
	chart: Atlas;
	status: Status | null;
	network: Network | null;
	wallet: string;
	select: (id: number) => void;
	navigate: (page: "Guild" | "Leaderboard" | "Profile") => void;
	act: Act;
	trade: (id: DexId) => void;
	playable: boolean;
	syncingClaim?: number;
	pending: ReactNode;
	start: ReactNode;
};
export function PlanetSheet({
	manualRefresh,
	loadingTestnet,
	readOnly,
	moving,
	preview,
	p,
	atlas,
	chart,
	status,
	network,
	wallet,
	select,
	navigate,
	act,
	trade,
	playable,
	syncingClaim,
	pending,
	start,
}: Props) {
	const previewOnly = !atlas.planets[p.id];
	const route = shortest(
		previewOnly ? chart.paths : atlas.paths,
		status?.location.planet ?? 0,
		p.id,
	);
	const sky = useSky();
	const dex =
		!readOnly &&
		p.active &&
		atlas.quests.some(
			(q) =>
				isDexQuest(q.id) &&
				q.active &&
				q.home === p.id &&
				dexHome(q.id) === p.id,
		)
			? p
			: null;
	const blend = !readOnly && network && p.id === BLEND_PLANET && p.active;
	const soroban =
		!readOnly &&
		p.id === SOROBAN &&
		p.active &&
		atlas.quests.some(
			(q) => isSorobanQuest(q.id) && q.active && q.home === SOROBAN,
		);
	const meridian =
		p.id === MERIDIAN && atlas.quests.some((q) => q.home === MERIDIAN);
	const quests = atlas.quests.filter(
		(q) => isBlendQuest(q.id) && q.home === BLEND_PLANET && q.active,
	);
	const exploration =
		p.id === 0 && !readOnly && atlas.quests.find((q) => q.id === 7 && q.active);
	const progress =
		exploration && status
			? explorationProgress(atlas, chart, status.location.visited)
			: null;
	const hops = route.length - 1,
		energy = status?.player.energy ?? 100;
	function subtitle() {
		if (readOnly) return "Mainnet · Map preview only";
		if (loadingTestnet) return "Testnet · Flight preview";
		if (dex) return `Exchange · ${dex.name} missions`;
		if (blend)
			return quests.length
				? "Lending · Blend missions"
				: "Lending · Testnet preview";
		if (p.id === 0) return "Home port · Genesis quests";
		if (meridian) return "Diplomatic · Meridian missions";
		if (p.id === SOROBAN)
			return soroban ? "Technical · Soroban missions" : "Technical · Preview";
		if (p.id === 7) return "Diplomatic · Preview";
		const category = {
			[CURVE_PLANET]: "StableSwap",
			[REFLECTOR_PLANET]: "Price oracle",
			[THRUPUT_PLANET]: "Parallel execution",
		}[p.id];
		if (category)
			return `${category} · ${previewOnly ? "Flight preview only" : "Preview"}`;
		return "Preview · travel available · no DApp quests yet";
	}
	return (
		<>
			<div className="hero" style={{ ...theme(p.art), ...sky }}>
				<div className="portrait">
					<Globe art={p.art} diameter={132} moving={moving} interactive />
				</div>
			</div>
			<small style={theme(p.art)}>{subtitle()}</small>
			{exploration &&
			status &&
			progress &&
			!status.claimed.some((c) => c.rule.id === 7) ? (
				<button
					type="button"
					className="exploration-track"
					onClick={() => {
						const card = document.getElementById("all-planets-quest");
						card?.focus({ preventScroll: true });
						card?.scrollIntoView({
							block: "center",
							behavior: moving ? "smooth" : "instant",
						});
					}}
				>
					<Icon name="flag" />
					<span>
						<strong>G07 · {exploration.name}</strong>
						<span>
							{status.earned.some((c) => c.rule.id === 7)
								? status?.location.planet === 0
									? "Ready to claim"
									: "Return to Genesis"
								: `${progress.count} / ${progress.total} visited`}{" "}
							· +{exploration.xp} XP
						</span>
					</span>
					<Icon name="chevron" />
				</button>
			) : (
				<p>{p.description}</p>
			)}
			{previewOnly ? (
				<p className="meta">
					Travel to {p.name} isn’t enabled on this Testnet map yet. A preview
					flight won’t record a landing.
				</p>
			) : (
				!readOnly && <VisitorCount key={p.id} p={p} network={network} />
			)}
			{!p.active && <p>Inactive · Travel remains available.</p>}
			{!blend && p.url && p.url === origins[p.id] && (
				<a href={p.url} target="_blank" rel="noopener noreferrer">
					{p.id === CURVE_PLANET
						? "Curve Stellar on DefiLlama"
						: `Visit ${new URL(p.url).hostname}`}
					<Icon name="external" size={15} />
				</a>
			)}
			{hops > 0 && (
				<div className="box itinerary" style={theme(p.art)}>
					<h3>{route.map((i) => chart.planets[i].name).join(" → ")}</h3>
					{!previewOnly && (
						<p>
							{hops} {hops === 1 ? "hop" : "hops"} · {5 * hops} energy ·{" "}
							{energy >= 5 * hops
								? `${energy - 5 * hops} remaining${status ? "" : " from full"}`
								: "Insufficient energy"}
						</p>
					)}
					<button type="button" className="simulate" onClick={preview}>
						<Icon name={moving ? "play" : "route"} /> Preview flight
					</button>
					<div className="meta">No energy spent or visits recorded.</div>
					{hops > 20 && (
						<button
							type="button"
							onClick={() => select(route[Math.max(1, Math.floor(energy / 5))])}
						>
							Choose intermediate stop
						</button>
					)}
					{status && !previewOnly && (
						<button
							type="button"
							className="primary"
							disabled={!playable || energy < 5 * hops}
							onClick={() => act("travel", route)}
						>
							Travel to {p.name}
						</button>
					)}
				</div>
			)}
			{!network && pending}
			{!previewOnly && !status && (!wallet || network) && start}
			{blend && (
				<BlendQuest
					key={`${wallet}:${manualRefresh}`}
					{...{ wallet, status, quests, playable, syncingClaim, act }}
				/>
			)}
			{!loadingTestnet && (p.id === 0 || meridian || soroban || dex) && (
				<MissionLog
					dex={dex}
					trade={trade}
					progress={progress}
					soroban={soroban}
					wallet={wallet}
					network={network}
					{...{
						atlas,
						status,
						readOnly,
						act,
						playable,
						syncingClaim,
						select,
						meridian,
						navigate,
					}}
				/>
			)}
			{p.id !== 0 && (
				<button type="button" onClick={() => select(0)}>
					View Genesis quests <Icon name="arrow" />
				</button>
			)}
		</>
	);
}

function PlanetProgress({
	total,
	count,
	remaining,
	previews,
}: ReturnType<typeof explorationProgress>) {
	return (
		<div className="planet-progress">
			<strong>
				{count} / {total} planets visited
			</strong>
			<progress aria-label="Planets visited" value={count} max={total} />
			{remaining.length > 0 && (
				<span className="meta">Still to visit · {remaining.join(", ")}</span>
			)}
			{previews.length > 0 && (
				<span className="meta">
					Preview only · {previews.join(", ")}. For now, landing on every
					reachable planet unlocks G07.
				</span>
			)}
		</div>
	);
}

function MissionLog({
	dex,
	trade,
	soroban,
	wallet,
	network,
	atlas,
	meridian,
	navigate,
	progress,
	select,
	status,
	readOnly,
	act,
	playable,
	syncingClaim,
}: Pick<
	Props,
	| "atlas"
	| "network"
	| "wallet"
	| "status"
	| "readOnly"
	| "act"
	| "trade"
	| "playable"
	| "syncingClaim"
	| "select"
	| "navigate"
> & {
	meridian: boolean;
	dex: Planet | null;
	soroban: boolean;
	progress: ReturnType<typeof explorationProgress> | null;
}) {
	const { hideCompleted, filter } = useQuestFilter();
	const quests = dex
		? atlas.quests.filter(
				(q) =>
					q.home === dex.id && isDexQuest(q.id) && dexHome(q.id) === dex.id,
			)
		: soroban
			? atlas.quests.filter((q) => q.home === SOROBAN && isSorobanQuest(q.id))
			: meridian
				? atlas.quests.filter((q) => q.home === MERIDIAN)
				: atlas.quests;
	const active = quests.filter((q) => q.active);
	const completed = active.filter((q) =>
		status?.claimed.some((c) => c.rule.id === q.id),
	).length;
	const inactiveBonus = status?.claimed.some(
		({ rule }) => rule.home === BLEND_PLANET && isBlendQuest(rule.id),
	)
		? "Your Blend claim is recorded. This contract hasn’t enabled the Genesis bonus yet. No need to repeat the quest."
		: "The Genesis bonus for claiming a Blend quest is unavailable on this map.";
	return (
		<>
			<div className="mission-heading">
				<div>
					<h3>
						{dex
							? `${dex.name} quests`
							: soroban
								? "Soroban quests"
								: meridian
									? "Meridian quests"
									: "Mission log"}
					</h3>
					<div className="mission-progress">
						{status
							? `${completed} of ${active.length} completed`
							: `${active.length} active quests`}
					</div>
				</div>
				{filter}
			</div>
			{dex && completed < active.length && (
				<p className="meta">
					Testnet only · Use the same USDC as Blend (GATA…5V56). Review each
					transaction in your wallet. Claims link your transaction publicly.
					This device remembers the confirmed hash until you claim or forget it.
				</p>
			)}
			{soroban && completed < active.length && (
				<p className="meta">
					Use a recent transaction from this wallet after registration and quest
					activation. Copy its hash from your wallet history. Claims make the
					link public. Never paste a secret key.
				</p>
			)}
			{active.length > 0 && completed === active.length && (
				<p>
					{dex
						? `You’ve claimed both ${dex.name} rewards.`
						: meridian
							? "You’ve claimed both Meridian rewards."
							: soroban
								? "You’ve claimed all Soroban rewards."
								: "Exploration complete. You’ve claimed all active quests."}
				</p>
			)}
			{quests
				.map((q) => claimState(q, status))
				.filter(({ claimed }) => !hideCompleted || !claimed)
				.sort(
					(a, b) =>
						Number(!!b.earned) - Number(!!a.earned) ||
						Number(b.rule.active) - Number(a.rule.active) ||
						Number(!!a.claimed) - Number(!!b.claimed) ||
						a.rule.difficulty - b.rule.difficulty,
				)
				.map(({ stage, rule: q, claimed, earned, guidance, needsBlend }) => (
					<article
						key={q.id}
						className="box"
						id={q.id === 7 ? "all-planets-quest" : undefined}
						tabIndex={q.id === 7 ? -1 : undefined}
					>
						<QuestLabel
							quest={q}
							stage={
								readOnly && q.active
									? "Preview"
									: syncingClaim === q.id
										? "Claimed"
										: stage
							}
							ready={!!earned && !claimed && !readOnly && syncingClaim !== q.id}
						/>
						<h3>{q.name}</h3>
						<p>
							{q.id === 4 && !q.active
								? inactiveBonus
								: q.id === 4 && earned
									? `${q.version >= 3 ? "Protocol" : "Blend"} quest verified. Claim your bonus on Genesis.`
									: (guidance ?? q.description)}{" "}
							{q.id === 1
								? "Joining requires level 2. Founding is available at level 1."
								: q.id === 3 && status
									? `${Math.min(5, numberOfVisits(status))} / 5 destinations.`
									: ""}
						</p>
						{q.id === 7 && progress && !claimed && !earned && (
							<PlanetProgress {...progress} />
						)}
						{(q.id === 5 || q.id === 6) &&
							q.active &&
							status &&
							!claimed &&
							!earned && <p>{milestoneProgress(q.id, status.claimed)}</p>}
						<div className="meta">
							Level {q.min_level} · +{q.xp} XP · {q.energy} energy
						</div>
						{isDexQuest(q.id) &&
							q.home === dexHome(q.id) &&
							q.active &&
							!claimed &&
							!readOnly &&
							(!dex ? (
								<button type="button" onClick={() => select(q.home)}>
									View {atlas.planets[q.home].name} quest · {questCode(q.id)}{" "}
									<Icon name="arrow" />
								</button>
							) : (
								status &&
								network &&
								stage === "Available" && (
									<SorobanQuest
										key={`${wallet}:${network.contract}:${q.id}`}
										quest={q}
										enabled={!!network.soroban}
										exchange={{
											id: q.id,
											game: network.contract,
											trade,
											name: dex.name,
										}}
										{...{ wallet, status, playable, act, syncingClaim }}
									/>
								)
							))}
						{isSorobanQuest(q.id) &&
							q.active &&
							!claimed &&
							!readOnly &&
							(!soroban ? (
								<button type="button" onClick={() => select(SOROBAN)}>
									View Soroban quest · {questCode(q.id)} <Icon name="arrow" />
								</button>
							) : (
								status &&
								stage === "Available" && (
									<SorobanQuest
										key={`${wallet}:${network?.contract}:${q.id}`}
										quest={q}
										enabled={!!network?.soroban}
										{...{ wallet, status, playable, act, syncingClaim }}
									/>
								)
							))}
						{needsBlend && !readOnly && (
							<button type="button" onClick={() => select(BLEND_PLANET)}>
								View Blend quests <Icon name="arrow" />
							</button>
						)}
						{isBlendQuest(q.id) && q.active && !claimed && !readOnly && (
							<button type="button" onClick={() => select(BLEND_PLANET)}>
								View Blend quest · {questCode(q.id)} <Icon name="arrow" />
							</button>
						)}
						{q.home === MERIDIAN && !claimed && !meridian && !readOnly && (
							<button type="button" onClick={() => select(MERIDIAN)}>
								View Meridian quest · {questCode(q.id, q.home)}{" "}
								<Icon name="arrow" />
							</button>
						)}
						{meridian && !claimed && !earned && status && q.active && (
							<button
								type="button"
								onClick={() => navigate(q.id === 1 ? "Guild" : "Leaderboard")}
							>
								{q.id === 1 ? "Browse guilds" : "Find a mentor"}{" "}
								<Icon name="arrow" />
							</button>
						)}
						{claimed && (
							<p>
								Earned{" "}
								{new Date(Number(claimed.at) * 1000).toLocaleDateString()} ·{" "}
								{q.id === 1
									? `Guild #${claimed.evidence}`
									: q.id === 6
										? `${claimed.evidence} Medium quests claimed`
										: isSorobanQuest(q.id) || isDexQuest(q.id)
											? `Testnet ledger ${claimed.evidence}`
											: atlas.planets
													.filter((world) => (1 << world.id) & claimed.evidence)
													.map((world) => world.name)
													.join(", ")}
							</p>
						)}
						{earned &&
							!claimed &&
							!readOnly &&
							syncingClaim !== q.id &&
							status &&
							status.location.planet !== q.home && (
								<ClaimDestination planet={atlas.planets[q.home].name} />
							)}
						{earned &&
							status &&
							status.location.planet === q.home &&
							q.home === (meridian ? MERIDIAN : 0) &&
							!readOnly && (
								<QuestClaim
									quest={q}
									{...{ status, playable, act, syncingClaim }}
								/>
							)}
					</article>
				))}
		</>
	);
}
