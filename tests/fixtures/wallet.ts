import { Account, Asset, Networks, StrKey, xdr } from "@stellar/stellar-sdk";
import { builder } from "../../web/src/chain.ts";
import {
	explainRejection,
	fields,
	type Quote,
	type TransactionStage,
} from "../../web/src/wallet.ts";
import {
	type Action,
	type Arg,
	local,
	type Network,
	type Status,
	threshold,
} from "../../web/src/game.ts";
export * from "../../web/src/wallet.ts";

// Keep the simulated player across reloads in this test tab only.
const playerKey = "fixture-player";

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
	if (method === "atlas")
		return {
			...local,
			settings: {
				fee: document.body.dataset.guildFee ?? "500000000",
				recipient: StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(2)),
				release: 1,
				revision: 1,
			},
		};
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
	report: (stage: TransactionStage) => void,
) {
	if (document.body.dataset.stepTransaction) {
		await nextStage();
		report("simulating");
		await nextStage();
	}
	if (
		method !== "register" &&
		method !== "claim_xp" &&
		method !== "create_guild"
	)
		throw Error("Unexpected action");
	if (method === "register")
		document.body.dataset.registration = String(args[0]);
	if (
		method === "claim_xp" ||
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
		};
	}
	throw Error("Error(Contract, #2)");
}

// No wallet prompt or broadcast. Only the in-memory test bundle uses this fixture.
export async function submit(
	_: Network,
	address: string,
	quote: Quote,
	_current: () => boolean,
	report: (stage: TransactionStage) => void,
) {
	if (document.body.dataset.stepTransaction) {
		for (const stage of [
			"approval",
			"verifying",
			"submitting",
			"confirming",
		] as const) {
			report(stage);
			await nextStage();
		}
	}
	if (quote.method === "create_guild" && document.body.dataset.confirmGuild) {
		// Hold the next profile refresh after a successful submission.
		document.body.dataset.holdRead = address;
		return;
	}
	if (quote.method === "claim_xp" && document.body.dataset.confirmClaim) {
		const saved = sessionStorage.getItem(playerKey);
		if (!saved) throw Error("Missing test player");
		const status: Status = JSON.parse(saved);
		const award = status.earned.find((c) => c.rule.id === quote.args[0]);
		if (!award) throw Error("Missing test reward");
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
