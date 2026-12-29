import { Account, Asset, Networks, StrKey, xdr } from "@stellar/stellar-sdk";
import { builder } from "../../web/src/chain.ts";
import type { DexQuote } from "../../web/src/dexTrade.ts";
import type { BlendPosition } from "../../web/src/blend.ts";
import { blendProgress } from "../../web/src/blendMissions.ts";
import {
	explainRejection,
	fields,
	type Quote,
	type Report,
} from "../../web/src/wallet.ts";
import {
	type Action,
	type Arg,
	type DexId,
	dexHashKey,
	local,
	type Network,
	type Status,
	threshold,
} from "../../web/src/game.ts";
export * from "../../web/src/wallet.ts";

// Keep the simulated player across reloads in this test tab only.
const playerKey = "fixture-player";
// Browser-only profile fixture. The PostgreSQL suite exercises signed SEP-10.
export async function authenticate(viewer: string) {
	if (viewer !== document.body.dataset.contactFixture)
		throw Error("Unexpected contact sign-in");
}
const blend = {
	id: 8,
	home: 2,
	active: true,
	min_level: 1,
	xp: 50,
	energy: 5,
	difficulty: 1,
	version: 1,
	name: "Blend supplier",
	description:
		"Hold a positive test XLM supply in Blend’s Testnet v2.1 pool and claim on Blend.",
};
const blendCatalog = [
	blend,
	{ ...blend, id: 9, name: "USDC supplier", description: "Supply test USDC." },
	{
		...blend,
		id: 10,
		name: "Diversified supplier",
		description: "Supply three different assets at once.",
		difficulty: 2,
		min_level: 2,
		xp: 100,
		energy: 10,
	},
	{
		...blend,
		id: 11,
		version: 2,
		name: "First withdrawal",
		description: "Close a previously claimed supply.",
	},
	{
		...blend,
		id: 12,
		version: 2,
		name: "Collateral ready",
		description: "Use test collateral.",
	},
	{
		...blend,
		id: 13,
		name: "First loan",
		description: "Have an open loan.",
		min_level: 2,
		difficulty: 2,
		xp: 100,
		energy: 10,
	},
];
function blendRules() {
	switch (document.body.dataset.blendActive) {
		case "release2":
			return [
				...blendCatalog.map((q) => ({
					...q,
					version: 1,
					description:
						q.id === 11
							? "Claim B01 or B02, then fully withdraw that asset from Blend. Clear all pool debt first."
							: q.description,
				})),
				{
					...blend,
					id: 14,
					name: "Debt free",
					description: "Clear all pool debt.",
					min_level: 2,
					difficulty: 2,
					xp: 100,
					energy: 10,
				},
			];
		case "all":
			return blendCatalog;
		case "yes":
			return [blend];
		default:
			return [];
	}
}
export async function checkBlend(): Promise<BlendPosition> {
	const state = document.body.dataset.blendPosition;
	if (state === "unavailable") throw Error("RPC unavailable");
	const result: BlendPosition = {
		supplied: [],
		collateral: [],
		borrowed: [],
		debtFree: true,
	};
	if (state === "supplied") result.supplied = ["XLM"];
	if (state === "pair") result.supplied = ["XLM", "USDC"];
	if (state === "diverse" || state === "loan" || state === "pledged") {
		result.supplied = ["XLM", "wETH", "USDC"];
		result.collateral = state === "diverse" ? ["XLM"] : ["XLM", "USDC"];
	}
	if (state === "closedWithLoan") {
		result.supplied = ["wETH", "USDC"];
		result.collateral = ["USDC"];
	}
	if (state === "loan" || state === "closedWithLoan") {
		result.borrowed = [{ asset: "wBTC", shares: 1n }];
		result.debtFree = false;
	}
	return result;
}

export async function estimateBlendDebt(loans: BlendPosition["borrowed"]) {
	return loans.map((loan) => ({ ...loan, amount: "0.0000002" }));
}

// Pause at real UI boundaries so the browser tests don't rely on wall-clock delays.
function nextStage() {
	return new Promise<void>((done) => {
		document.body.dataset.awaitingStage = "yes";
		window.addEventListener(
			"fixture-next-stage",
			() => {
				delete document.body.dataset.awaitingStage;
				done();
			},
			{ once: true },
		);
	});
}

// Keep the real connection flow with the Varial fixture, but never contact RPC.
export async function read(_: Network, method: string, key?: string | number) {
	if (key !== undefined && document.body.dataset.holdRead === String(key)) {
		delete document.body.dataset.holdRead;
		await nextStage();
	}
	if (method === "guild" && document.body.dataset.fixtureGuild)
		return JSON.parse(document.body.dataset.fixtureGuild);
	if (method === "atlas") {
		if (document.body.dataset.failAtlas) {
			delete document.body.dataset.failAtlas;
			throw new TypeError("Simulated atlas interruption");
		}
		const size = Number(document.body.dataset.worlds ?? local.planets.length);
		return {
			...local,
			paths: local.paths.slice(0, size).map((row) => row & ((1 << size) - 1)),
			planets: local.planets.slice(0, size),
			quests: [
				...local.quests
					.filter((q) => q.id !== 15 || document.body.dataset.meridian)
					.map((q) =>
						q.id === 1 && !document.body.dataset.meridian
							? { ...q, home: 0 }
							: q.id === 4 && document.body.dataset.externalBonus
								? JSON.parse(document.body.dataset.externalBonus)
								: q,
					),
				...blendRules(),
				...JSON.parse(document.body.dataset.pilotRules ?? "[]"),
			],
			settings: {
				fee: document.body.dataset.guildFee ?? "500000000",
				recipient: StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(2)),
				release: 1,
				revision: 1,
			},
		};
	}
	if (method === "status") {
		const fixture = document.body.dataset;
		fixture.statusReads = String(Number(fixture.statusReads ?? 0) + 1);
		if (Number(fixture.failReads) > 0) {
			fixture.failReads = String(Number(fixture.failReads) - 1);
			throw new TypeError("Simulated RPC interruption");
		}
		const saved = fixture.oldProfile ?? sessionStorage.getItem(playerKey);
		return saved && !document.body.dataset.delayProfile
			? (JSON.parse(saved) as Status)
			: null;
	}
	throw Error("Unexpected read");
}

export async function prepare(
	_: Network,
	address: string,
	method: Action,
	args: Arg[],
	report: Report,
) {
	if (document.body.dataset.stepTransaction) {
		await nextStage();
		report("simulating");
		await nextStage();
	}
	if (
		method !== "register" &&
		!method.includes("mentor") &&
		method !== "claim_xp" &&
		method !== "claim_soroban" &&
		method !== "create_guild"
	)
		throw Error("Unexpected action");
	if (method === "register")
		document.body.dataset.registration = String(args[0]);
	if (
		method === "claim_xp" ||
		method === "claim_soroban" ||
		method.includes("mentor") ||
		method === "create_guild" ||
		args[0] === "FirstLumonaut" ||
		document.body.dataset.confirmRegistration
	) {
		const tx = builder(
			new Account(address, "0"),
			Asset.native().contractId(Networks.TESTNET),
			method,
			[],
		);
		return {
			method,
			args,
			labels: fields[method],
			tx,
			fee: tx.fee,
			inclusionFee: tx.fee,
		};
	}
	throw Error("Error(Contract, #2)");
}

export async function prepareTrade(
	_: Network,
	address: string,
	id: DexId,
): Promise<DexQuote> {
	const tx = builder(
		new Account(address, "0"),
		Asset.native().contractId(Networks.TESTNET),
		"fixture",
		[],
	);
	const trustline = document.body.dataset.needsLine === "yes";
	return {
		method: "exchange",
		args: [id],
		trustline,
		tx,
		fee: tx.fee,
		inclusionFee: tx.fee,
		details: [trustline ? "Create USDC trustline" : "Trade with test assets"],
	};
}

// No wallet prompt or broadcast. Only the in-memory test bundle uses this fixture.
export async function submit(
	_: Network,
	address: string,
	quote: Quote | DexQuote,
	_current: () => boolean,
	report: Report,
) {
	if (quote.method === "exchange") {
		if (quote.trustline) delete document.body.dataset.needsLine;
		else
			localStorage.setItem(
				dexHashKey(_.contract, address, quote.args[0]),
				quote.args[0].toString(16).repeat(32),
			);
		return;
	}
	if (document.body.dataset.stepTransaction) {
		for (const stage of [
			"approval",
			"verifying",
			"submitting",
			"confirming",
		] as const) {
			report(stage, stage === "confirming" ? "ab".repeat(32) : undefined);
			await nextStage();
		}
	}
	if (quote.method === "create_guild" && document.body.dataset.confirmGuild) {
		// Hold the next profile refresh after a successful submission.
		document.body.dataset.holdRead = address;
		return;
	}
	if (
		(quote.method === "claim_xp" || quote.method === "claim_soroban") &&
		document.body.dataset.confirmClaim
	) {
		const saved = sessionStorage.getItem(playerKey);
		if (!saved) throw Error("Missing test player");
		const status: Status = JSON.parse(saved);
		const rule = blendRules().find((q) => q.id === quote.args[0]);
		const position = rule ? await checkBlend() : null;
		const award =
			quote.method === "claim_soroban"
				? {
						rule: JSON.parse(document.body.dataset.pilotRules ?? "[]").find(
							(q: { id: number }) => q.id === quote.args[0],
						),
						at: status.time,
						evidence: 17,
					}
				: rule &&
						status.location.planet === rule.home &&
						status.level >= rule.min_level &&
						!status.claimed.some((c) => c.rule.id === rule.id) &&
						blendProgress(rule.id, position, status, rule.version).ready
					? { rule, at: status.time, evidence: 1 << rule.home }
					: status.earned.find((c) => c.rule.id === quote.args[0]);
		if (!award) throw Error("Missing test reward");
		if (award.rule.home !== status.location.planet) throw Error("Wrong planet");
		status.player.energy -= award.rule.energy;
		if (document.body.dataset.confirmClaim === "delayed")
			document.body.dataset.oldProfile = saved;
		status.earned = status.earned.filter((c) => c !== award);
		status.claimed.push(award);
		const xp = BigInt(status.player.xp) + BigInt(award.rule.xp);
		status.player.xp = String(xp);
		while (xp >= threshold(status.level + 1)) status.level++;
		sessionStorage.setItem(playerKey, JSON.stringify(status));
		return;
	}
	if (
		quote.method === "register" &&
		document.body.dataset.confirmRegistration
	) {
		const registered: Status = {
			player: {
				name: String(document.body.dataset.registration),
				xp: "0",
				energy: 100,
				clock: 0,
				guild: 0,
				generation: 0,
			},
			level: 1,
			time: 0,
			role: 0,
			location: { planet: 0, visited: 1 },
			earned: [],
			claimed: [],
		};
		sessionStorage.setItem(playerKey, JSON.stringify(registered));
		return;
	}
	explainRejection({
		status: "ERROR",
		errorResult: new xdr.TransactionResult({
			feeCharged: 0n,
			result: xdr.TransactionResultResult.txBadSeq(),
			ext: xdr.TransactionResultExt.v0(),
		}),
	});
}
