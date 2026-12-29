import type { Proof } from "./soroban.ts";
export type Planet = {
	id: number;
	name: string;
	description: string;
	url: string;
	active: boolean;
	art: number;
	version: number;
};
export type Quest = {
	id: number;
	name: string;
	description: string;
	version: number;
	home: number;
	difficulty: number;
	min_level: number;
	energy: number;
	xp: number;
	active: boolean;
};
export type Award = { rule: Quest; at: number; evidence: number };
export const BLEND_PLANET = 2;
export const MERIDIAN = 7;
export const SOROBAN = 6;
export const S01 = 16,
	S02 = 17,
	S03 = 18;
export const isSorobanQuest = (id: unknown): id is 16 | 17 | 18 =>
	id === S01 || id === S02 || id === S03;
export const SW01 = 19,
	SW02 = 20,
	A01 = 21,
	A02 = 22;
export const dexIds = [SW01, SW02, A01, A02] as const;
export type DexId = (typeof dexIds)[number];
export const isDexQuest = (id: unknown): id is DexId =>
	dexIds.some((quest) => id === quest);
export const dexHome = (id: DexId) => (id === SW01 || id === SW02 ? 1 : 3);
export const isDeposit = (id: DexId) => id === SW02 || id === A02;
export const dexHashKey = (game: string, wallet: string, id: DexId) =>
	`dex:testnet:${game}:${wallet}:${id}`;
export const MENTOR_QUEST = 15;
export const BLEND_XLM = 8;
export const BLEND_USDC = 9;
export const BLEND_DIVERSITY = 10;
export const BLEND_WITHDRAWAL = 11;
export const BLEND_COLLATERAL = 12;
export const BLEND_BORROW = 13;
// Release 2 still advertises B07. Its ID is reserved for past achievements.
export const RETIRED_B07 = 14;
export const isBlendQuest = (id: unknown) =>
	typeof id === "number" &&
	Number.isInteger(id) &&
	id >= BLEND_XLM &&
	id <= BLEND_BORROW;
export const questCode = (id: number, home?: number) =>
	isDexQuest(id)
		? (["SW01", "SW02", "A01", "A02"] as const)[id - SW01]
		: isSorobanQuest(id)
			? `S0${id - 15}`
			: id === MENTOR_QUEST
				? "M02"
				: id === 1 && home === MERIDIAN
					? "M01"
					: isBlendQuest(id) || id === RETIRED_B07
						? `B0${id - BLEND_XLM + 1}`
						: `G${String(id).padStart(2, "0")}`;
export type Player = {
	name: string;
	xp: string;
	energy: number;
	clock: number;
	guild: number;
	generation: number;
};
export type Status = {
	player: Player;
	level: number;
	time: number;
	role: number;
	location: { planet: number; visited: number };
	claimed: Award[];
	earned: Award[];
};
export type Guild = {
	id: number;
	name: string;
	description: string;
	open: boolean;
	leader: string;
	offer?: string;
	members: string[];
	score: string;
	archived: boolean;
	created: number;
};
export type Atlas = {
	paths: number[];
	planets: Planet[];
	quests: Quest[];
	settings?: {
		fee: string;
		recipient: string;
		release: number;
		revision: number;
	};
};
export type Network = {
	contract: string;
	hash: string;
	contacts?: boolean;
	soroban?: boolean;
};
export const CURVE_PLANET = 8;
export const REFLECTOR_PLANET = 9;
export const THRUPUT_PLANET = 10;
export const origins = [
	"",
	"https://soroswap.finance",
	"https://blend.capital",
	"https://aqua.network",
	"https://xoxno.com",
	"",
	"",
	"",
	"https://defillama.com/protocol/curve-stellar",
	"https://reflector.network",
	"https://www.thruput.network",
];
export const local: Atlas = {
	paths: [74, 1029, 266, 181, 776, 520, 1153, 72, 20, 48, 66],
	planets: [
		"Genesis",
		"Soroswap",
		"Blend",
		"Aquarius",
		"XOXNO",
		"Reflx",
		"Soroban",
		"Meridian",
		"Curve",
		"Reflector",
		"Thruput",
	].map((name, id) => ({
		id,
		name,
		art: id,
		url: origins[id],
		version: 1,
		active: true,
		description: [
			"Home port of the Lumonauts. Begin your first exploration here.",
			"A volcanic world representing the Stellar swap aggregator.",
			"A ringed giant representing the lending protocol on Stellar.",
			"A water world representing the decentralized exchange on Stellar.",
			"A glacial frontier representing the Stellar money market.",
			"An uncharted world at the edge of the constellation.",
			"The technical heart of the galaxy. Engineers build and test Stellar smart contracts beneath a lattice of electric blue light.",
			"The diplomatic hub of the galaxy. Delegates from distant worlds gather in golden cities along the equator.",
			"Rainbow currents weave through deep blue seas. This world is home to Curve Finance on Stellar, where StableSwap connects pools of closely priced assets.",
			"Mirrors of silver ice catch signals from distant markets. Reflector is a decentralized oracle that supplies price feeds to Stellar smart contracts.",
			"Streams of light race along parallel tracks. Stellar Project Thruput explores how to process many transactions at once on a separate experimental network.",
		][id],
	})),
	quests: [
		"Create or join a guild",
		"Visit your first external planet",
		"Visit five different planets",
		"Complete your first external DApp quest",
		"Complete quests on three different planets",
		"Complete five medium quests",
		"Visit all planets",
	]
		.map((name, i) => ({
			name,
			id: i + 1,
			version: 1,
			home: i === 0 ? MERIDIAN : 0,
			active: i < 3 || i === 6,
			min_level: [1, 1, 1, 1, 3, 5, 1][i],
			xp: [50, 50, 50, 50, 150, 300, 100][i],
			energy: 0,
			difficulty: [1, 1, 1, 1, 2, 3, 2][i],
			description: [
				"Create a guild or be admitted to one.",
				"Arrive at any planet beyond Genesis.",
				"Finish journeys at five distinct planets beyond Genesis.",
				"Requires a verified DApp integration.",
				"Claim on Genesis and two other quest worlds.",
				"Claim five different medium quests.",
				"Land on every planet. Genesis counts when you register.",
			][i],
		}))
		.concat({
			id: MENTOR_QUEST,
			home: MERIDIAN,
			name: "Find your mentor",
			version: 1,
			description:
				"Ask a Lumonaut to be your mentor. Your first accepted request earns this reward.",
			min_level: 1,
			difficulty: 1,
			energy: 0,
			xp: 50,
			active: true,
		}),
};
// Only extend known prefixes of the authored map for display. Signed travel
// and XP eligibility always come from the contract, including between edits.
export function previewMap(atlas: Atlas): Atlas {
	const size = atlas.planets.length;
	if (
		size < CURVE_PLANET ||
		size >= local.planets.length ||
		atlas.paths.length !== size ||
		!atlas.planets.every((p, i) => p.id === i) ||
		!atlas.paths.every((row, i) => row === (local.paths[i] & ((1 << size) - 1)))
	)
		return atlas;
	return {
		...atlas,
		paths: local.paths,
		planets: [...atlas.planets, ...local.planets.slice(size)],
	};
}
// G07 tracks the visible map, including Genesis. A flight preview cannot
// contribute a landing, even if a stale player record has an extra bit.
export function explorationProgress(
	atlas: Atlas,
	chart: Atlas,
	visited: number,
) {
	const remaining = chart.planets.filter(
		(p) => !atlas.planets[p.id] || !(visited & (1 << p.id)),
	);
	return {
		total: chart.planets.length,
		count: chart.planets.length - remaining.length,
		remaining: remaining.map((p) => p.name),
		previews: remaining.filter((p) => !atlas.planets[p.id]).map((p) => p.name),
	};
}
export function shortest(graph: number[], from: number, to: number) {
	const seen = new Set([from]),
		queue = [[from]];
	for (const path of queue) {
		const node = path[path.length - 1];
		if (node === to) return path;
		for (let i = 0; i < graph.length; i++)
			if (graph[node] & (1 << i) && !seen.has(i)) {
				seen.add(i);
				queue.push([...path, i]);
			}
	}
	return [];
}
export function threshold(level: number) {
	return 50n * BigInt(level) * BigInt(level - 1);
}
export const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-5)}`;
// Mirror normalize and text in contract/src/state.rs. Availability is checked on-chain.
const reservedNames = new Set([
	"admin",
	"administrator",
	"support",
	"lumonautica",
	"stellar",
	"system",
	"moderator",
]);
export const lumonautNameError = (name: string) => nameError(name, false);
export const guildNameError = (name: string) => nameError(name, true);
function nameError(name: string, guild: boolean) {
	if (!name) return guild ? "Enter a guild name." : "Enter a Lumonaut name.";
	if (!guild && /\s/.test(name))
		return "Spaces aren’t allowed. Remove them or use an underscore (_).";
	if (guild && name.trim() !== name)
		return "Remove spaces at the start or end of the guild name.";
	if (guild && (/ {2}/.test(name) || /[^\S ]/.test(name)))
		return "Use single spaces between words.";
	const invalid = name.match(guild ? /[^A-Za-z0-9_ ]/u : /[^A-Za-z0-9_]/u);
	if (invalid) {
		if (/\p{C}|\p{M}/u.test(invalid[0]))
			return "Remove hidden characters or accents.";
		return `“${invalid[0]}” isn’t allowed. Use a letter from A to Z, a digit or _.`;
	}
	if (name.length < 3) return "Use at least 3 characters.";
	if (name.length > 30) return "Shorten your name to 30 characters or fewer.";
	if (reservedNames.has(name.toLowerCase()))
		return "That name is reserved. Choose a different name.";
	return "";
}
export const guildCapacity = 50;
export const guildDescriptionLimit = 160;
export function guildDescriptionError(description: string) {
	if (description.length > guildDescriptionLimit)
		return `Shorten the description to ${guildDescriptionLimit} characters or fewer.`;
	if (/[\r\n\t]/.test(description))
		return "Use one paragraph without line breaks or tabs.";
	if (/[<>]/.test(description)) return "Remove the < and > symbols.";
	if (/[^ -~]/u.test(description))
		return "Use plain English letters, numbers, spaces and standard punctuation. Remove accents, emoji or hidden characters.";
	return "";
}
export const roles = ["Unaffiliated", "Member", "Moderator", "Leader"];
export const blendUsdcGoal =
	"Supply Blend’s test USDC (issuer GATA…5V56) in the v2.1 pool and keep it there until you claim on Blend. Circle’s test USDC won’t count.";
export function blendPrerequisite(id: number, status: Status | null) {
	const claimed = (quest: number) =>
		status?.claimed.some((c) => c.rule.id === quest);
	if (id === BLEND_WITHDRAWAL && !claimed(BLEND_XLM) && !claimed(BLEND_USDC))
		return "B01 or B02";
	return null;
}
export const numberOfVisits = (s: Status) =>
	s.location.visited.toString(2).split("1").length - 2;
// Use the current catalog for planet assignments. Older awards can have a
// different home (G01 moved to Meridian) or belong to a retired quest.
export function questProgress(quests: Quest[], claimed: Award[] = []) {
	const ids = new Set(claimed.map(({ rule }) => rule.id));
	const planets = new Map<number, "available" | "completed">();
	const active = quests.filter((q) => q.active);
	const remaining = active.filter((q) => !ids.has(q.id));
	for (const q of active) planets.set(q.home, "completed");
	for (const q of remaining) planets.set(q.home, "available");
	return {
		planets,
		active: active.length,
		complete: active.length > 0 && remaining.length === 0,
		finalQuest: remaining.length === 1 ? remaining[0].id : undefined,
	};
}

// This is progress only. The contract supplies all claimable rewards.
export function milestoneProgress(id: number, claimed: Award[]) {
	const claims = claimed.filter(({ rule }) => rule.id !== RETIRED_B07);
	if (id === 5) {
		const homes = new Set(claims.map(({ rule }) => rule.home));
		const genesis = homes.delete(0);
		return `Genesis ${genesis ? "complete" : "needed"} · ${Math.min(2, homes.size)} / 2 other planets`;
	}
	const medium = claims
		.filter(({ rule }) => rule.difficulty === 2)
		.map(({ rule }) => questCode(rule.id, rule.home));
	return [`${medium.length} / 5 Medium quests claimed`, ...medium].join(" · ");
}
export function claimState(q: Quest, s: Status | null) {
	const claimed = s?.claimed.find((x) => x.rule.id === q.id);
	const earned = s?.earned.find((x) => x.rule.id === q.id);
	const snapshot = (claimed || earned)?.rule ?? q;
	const rule =
		q.id === 1 && q.home === MERIDIAN
			? { ...snapshot, home: MERIDIAN }
			: snapshot;
	// G04 v2 only recognizes Blend. A past claim explains progress, but only
	// the game's entitlement can enable the Genesis reward.
	if (
		rule.id === 4 &&
		(rule.version === 2 || rule.version === 3) &&
		rule.active &&
		s &&
		!claimed &&
		!earned
	) {
		if (rule.version === 3) {
			const done = s.claimed.some(
				({ rule }) => isBlendQuest(rule.id) || isDexQuest(rule.id),
			);
			return {
				rule,
				claimed,
				earned,
				stage: done ? "Protocol XP recorded" : "Requires protocol XP",
				guidance: done
					? "Refresh from Testnet to check your Genesis bonus."
					: rule.description,
			};
		}
		const needsBlend = !s.claimed.some(
			({ rule }) => rule.home === BLEND_PLANET && isBlendQuest(rule.id),
		);
		return {
			rule,
			claimed,
			earned,
			needsBlend,
			stage: needsBlend ? "Requires Blend XP" : "Blend XP recorded",
			guidance: needsBlend
				? "Claim XP for any Blend quest (B01–B06) with this wallet, then return to Genesis. Meridian’s guild and mentorship quests don’t use an external DApp."
				: "Refresh from Testnet to check your Genesis bonus. You don’t need to repeat the Blend quest.",
		};
	}
	const count = s ? numberOfVisits(s) : 0;
	const prerequisite =
		q.id === S03 && !s?.claimed.some((c) => c.rule.id === S01)
			? "S01"
			: blendPrerequisite(q.id, s);
	const stage = claimed
		? "Claimed"
		: earned
			? "Claimable"
			: !rule.active
				? "Inactive"
				: !s
					? "Register to begin"
					: s.level < rule.min_level
						? `Requires level ${rule.min_level}`
						: prerequisite
							? `Requires ${prerequisite}`
							: q.id === 3 && count > 0
								? `${Math.min(5, count)} / 5 visited`
								: "Available";
	// The deployed B02 description omits the issuer. Preserve historical awards.
	const guidance =
		rule.id === BLEND_USDC && rule.version === 1 && !claimed
			? blendUsdcGoal
			: undefined;
	return { stage, rule, claimed, earned, guidance };
}
export const xlm = (fee: string) =>
	`${(BigInt(fee) / 10000000n).toString()}.${(BigInt(fee) % 10000000n).toString().padStart(7, "0").replace(/0+$/, "").padEnd(1, "0")}`;
export const guildFee = (fee: string) => `${xlm(fee).replace(/\.0$/, "")} XLM`;
export const actions = {
	request_mentor: ["a"],
	answer_mentor: ["a", "u", "b"],
	cancel_mentor: ["a", "u"],
	end_mentorship: ["a", "a", "u"],
	register: ["s"],
	travel: ["path"],
	claim_xp: ["u"],
	claim_soroban: ["u", "proof", "signature"],
	create_guild: ["s", "s", "b", "i", "a"],
	join: ["u"],
	apply: ["u"],
	approve: ["u", "a"],
	reject: ["u", "a"],
	withdraw_request: ["u"],
	change_role: ["u", "a", "b"],
	remove: ["u", "a"],
	leave: ["u"],
	recruitment: ["u", "b", "s"],
	offer_leadership: ["u", "opt"],
	accept_leadership: ["u"],
} as const;
export type Action = keyof typeof actions;
export type Arg = string | number | boolean | number[] | Proof | null;
export type Act = (method: Action, ...args: Arg[]) => void;
export const errors = [
	"",
	"Choose a valid, unreserved name.",
	"That name is taken. Choose a different name. Changing capitalization won’t make it unique.",
	"This wallet is registered.",
	"Record unavailable.",
	"Wait for more energy.",
	"Numeric limit exceeded.",
	"The route has changed.",
	"Disconnected map.",
	"Objective unavailable.",
	"Already claimed.",
	"Level 2 required.",
	"Check your membership.",
	"This guild is full.",
	"Role does not permit this action.",
	"The quote or request has changed. Refresh first.",
	"Guild archived.",
	"Invalid fee.",
	"Unsupported configuration.",
	"Version changed.",
	"Network mismatch.",
	"Invalid input.",
	"Travel to the quest’s home planet before claiming XP.",
	"Your three mentor slots are full. Cancel a request or end a link first.",
	"Choose a different Lumonaut. You can only have one link or request between two players.",
	"Receipt expired or no longer valid. Verify the transaction again on its quest planet.",
	"This transaction has already earned XP.",
];
export type Problem = { title: string; detail: string; code?: string };
export type Feedback = string | Problem;
class GameNotice extends Error {
	readonly title?: string;
	readonly code?: string;
	constructor(text: string, title?: string, code?: string) {
		super(text);
		this.name = "Notice";
		this.title = title;
		this.code = code;
	}
}
export function friendly(reason: unknown) {
	const m = String(reason).match(/Contract, #(\d+)/);
	if (m) return errors[Number(m[1])] ?? "Contract rejected the action.";
	return reason instanceof GameNotice
		? reason.message
		: "Request failed. Check your connection and refresh.";
}
export function problem(reason: unknown, fallback: string): Problem {
	const known = reason instanceof GameNotice ? reason : undefined;
	return {
		title: known?.title ?? fallback,
		detail: friendly(reason),
		code: known?.code,
	};
}
export function notice(text: string, title?: string, code?: string): never {
	throw new GameNotice(text, title, code);
}
