import { useEffect, useState, type ReactNode } from "react";
import {
	type Act,
	type Network,
	type Status,
	type Planet,
	type Atlas,
	shortest,
	origins,
	numberOfVisits,
	claimState,
	BLEND_PLANET,
	isBlendQuest,
	questCode,
} from "./game.ts";
import { BlendQuest } from "./BlendQuest.tsx";
import { QuestClaim, useQuestFilter } from "./QuestClaim.tsx";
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
	readOnly: boolean;
	moving: boolean;
	preview: () => void;
	p: Planet;
	atlas: Atlas;
	status: Status | null;
	network: Network | null;
	wallet: string;
	select: (id: number) => void;
	act: Act;
	playable: boolean;
	syncingClaim?: number;
	pending: ReactNode;
	start: ReactNode;
};
export function PlanetSheet({
	manualRefresh,
	readOnly,
	moving,
	preview,
	p,
	atlas,
	status,
	network,
	wallet,
	select,
	act,
	playable,
	syncingClaim,
	pending,
	start,
}: Props) {
	const route = shortest(atlas.paths, status?.location.planet ?? 0, p.id);
	const sky = useSky();
	const blend = !readOnly && network && p.id === BLEND_PLANET && p.active;
	const quests = atlas.quests.filter(
		(q) => isBlendQuest(q.id) && q.home === BLEND_PLANET && q.active,
	);
	const exploration =
		p.id === 0 && !readOnly && atlas.quests.find((q) => q.id === 7 && q.active);
	const hops = route.length - 1,
		energy = status?.player.energy ?? 100;
	return (
		<>
			<div className="hero" style={{ ...theme(p.art), ...sky }}>
				<div className="portrait">
					<Globe art={p.art} diameter={132} moving={moving} interactive />
				</div>
			</div>
			<small style={theme(p.art)}>
				{readOnly
					? "Mainnet · Map preview only"
					: blend
						? quests.length
							? "Lending · Blend missions"
							: "Lending · Testnet preview"
						: p.id
							? p.id === 6
								? "Technical · Preview"
								: p.id === 7
									? "Diplomatic · Preview"
									: "Preview · travel available · no DApp quests yet"
							: "Home port · Genesis quests"}
			</small>
			{exploration && status && !status.claimed.some((c) => c.rule.id === 7) ? (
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
								? "Ready to claim"
								: `${numberOfVisits(status) + 1} / ${atlas.planets.length} visited`}{" "}
							· +{exploration.xp} XP
						</span>
					</span>
					<Icon name="chevron" />
				</button>
			) : (
				<p>{p.description}</p>
			)}
			{!readOnly && <VisitorCount key={p.id} p={p} network={network} />}
			{!p.active && <p>Inactive · Travel remains available.</p>}
			{!blend && p.url && p.url === origins[p.id] && (
				<a href={p.url} target="_blank" rel="noopener noreferrer">
					Visit {new URL(p.url).hostname}
					<Icon name="external" size={15} />
				</a>
			)}
			{hops > 0 && (
				<div className="box itinerary" style={theme(p.art)}>
					<h3>{route.map((i) => atlas.planets[i].name).join(" → ")}</h3>
					<p>
						{hops} {hops === 1 ? "hop" : "hops"} · {5 * hops} energy ·{" "}
						{energy >= 5 * hops
							? `${energy - 5 * hops} remaining${status ? "" : " from full"}`
							: "Insufficient energy"}
					</p>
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
					{status && (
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
			{!status && (!wallet || network) && start}
			{blend && (
				<BlendQuest
					key={`${wallet}:${manualRefresh}`}
					{...{ wallet, status, quests, playable, syncingClaim, act }}
				/>
			)}
			{p.id === 0 ? (
				<MissionLog
					{...{ atlas, status, readOnly, act, playable, syncingClaim, select }}
				/>
			) : (
				<button type="button" onClick={() => select(0)}>
					View Genesis quests <Icon name="arrow" />
				</button>
			)}
		</>
	);
}

function PlanetProgress({
	planets,
	visited,
}: {
	planets: Planet[];
	visited: number;
}) {
	const remaining = planets.filter((p) => !(visited & (1 << p.id)));
	const count = planets.length - remaining.length;
	return (
		<div className="planet-progress">
			<strong>
				{count} / {planets.length} planets visited
			</strong>
			<progress
				aria-label="Planets visited"
				value={count}
				max={planets.length}
			/>
			{remaining.length > 0 && (
				<span className="meta">
					Still to visit · {remaining.map((p) => p.name).join(", ")}
				</span>
			)}
		</div>
	);
}

function MissionLog({
	atlas,
	select,
	status,
	readOnly,
	act,
	playable,
	syncingClaim,
}: Pick<
	Props,
	| "atlas"
	| "status"
	| "readOnly"
	| "act"
	| "playable"
	| "syncingClaim"
	| "select"
>) {
	const { hideCompleted, filter } = useQuestFilter();
	const active = atlas.quests.filter((q) => q.active);
	const completed = active.filter((q) =>
		status?.claimed.some((c) => c.rule.id === q.id),
	).length;
	return (
		<>
			<div className="mission-heading">
				<div>
					<h3>Mission log</h3>
					<div className="mission-progress">
						{status
							? `${completed} of ${active.length} completed`
							: `${active.length} active quests`}
					</div>
				</div>
				{filter}
			</div>
			{active.length > 0 && completed === active.length && (
				<p>Exploration complete. You’ve claimed all active quests.</p>
			)}
			{atlas.quests
				.map((q) => claimState(q, status))
				.filter(({ claimed }) => !hideCompleted || !claimed)
				.sort(
					(a, b) =>
						Number(!!b.earned) - Number(!!a.earned) ||
						Number(b.rule.active) - Number(a.rule.active) ||
						Number(!!a.claimed) - Number(!!b.claimed) ||
						a.rule.difficulty - b.rule.difficulty,
				)
				.map(({ stage, rule: q, claimed, earned }) => (
					<article
						key={q.id}
						className="box"
						id={q.id === 7 ? "all-planets-quest" : undefined}
						tabIndex={q.id === 7 ? -1 : undefined}
					>
						<small>
							{questCode(q.id)} · {["", "Easy", "Medium", "Hard"][q.difficulty]}{" "}
							· {readOnly && q.active ? "Preview" : stage}
						</small>
						<h3>{q.name}</h3>
						<p>
							{q.description}{" "}
							{q.id === 1
								? "Joining requires level 2. Founding is available at level 1."
								: q.id === 3 && status
									? `${Math.min(5, numberOfVisits(status))} / 5 destinations.`
									: ""}
						</p>
						{q.id === 7 && q.active && status && !claimed && !earned && (
							<PlanetProgress
								planets={atlas.planets}
								visited={status.location.visited}
							/>
						)}
						<div className="meta">
							Level {q.min_level} · +{q.xp} XP · {q.energy} energy
						</div>
						{isBlendQuest(q.id) && q.active && !claimed && !readOnly && (
							<button type="button" onClick={() => select(BLEND_PLANET)}>
								View Blend quest · {questCode(q.id)} <Icon name="arrow" />
							</button>
						)}
						{claimed && (
							<p>
								Earned{" "}
								{new Date(Number(claimed.at) * 1000).toLocaleDateString()} ·{" "}
								{q.id === 1
									? `Guild #${claimed.evidence}`
									: atlas.planets
											.filter((world) => (1 << world.id) & claimed.evidence)
											.map((world) => world.name)
											.join(", ")}
							</p>
						)}
						{earned && status && (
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
