import { Account, Asset, Networks, xdr } from "@stellar/stellar-sdk";
import { builder } from "../../web/src/chain.ts";
import { explainRejection } from "../../web/src/wallet.ts";
import {
	type Action,
	type Arg,
	local,
	type Network,
	type Status,
} from "../../web/src/game.ts";
export * from "../../web/src/wallet.ts";

// Keep the simulated player across reloads in this test tab only.
const playerKey = "fixture-player";

// Keep the real connection flow with the Varial fixture, but never contact RPC.
export async function read(_: Network, method: string) {
	if (method === "atlas") return local;
	if (method === "status") {
		const fixture = document.body.dataset;
		fixture.statusReads = String(Number(fixture.statusReads ?? 0) + 1);
		if (Number(fixture.failReads) > 0) {
			fixture.failReads = String(Number(fixture.failReads) - 1);
			throw new TypeError("Simulated RPC interruption");
		}
		const saved = sessionStorage.getItem(playerKey);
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
) {
	if (method !== "register") throw Error("Unexpected action");
	document.body.dataset.registration = String(args[0]);
	if (
		args[0] === "FirstLumonaut" ||
		document.body.dataset.confirmRegistration
	) {
		const tx = builder(
			new Account(address, "0"),
			Asset.native().contractId(Networks.TESTNET),
			method,
			[],
		);
		return { method, args, labels: ["Name"], tx, fee: tx.fee };
	}
	throw Error("Error(Contract, #2)");
}

// No wallet prompt or broadcast. Only the in-memory test bundle uses this fixture.
export async function submit() {
	if (document.body.dataset.confirmRegistration) {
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
