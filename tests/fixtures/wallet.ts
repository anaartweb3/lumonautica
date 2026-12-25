import { Account, Asset, Networks, xdr } from "@stellar/stellar-sdk";
import { builder } from "../../web/src/chain.ts";
import { explainRejection } from "../../web/src/wallet.ts";
import {
	type Action,
	type Arg,
	local,
	type Network,
} from "../../web/src/game.ts";
export * from "../../web/src/wallet.ts";

// Keep the real connection flow with the Varial fixture, but never contact RPC.
export async function read(_: Network, method: string) {
	if (method === "atlas") return local;
	if (method === "status") return null;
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
	if (args[0] === "FirstLumonaut") {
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

// No wallet prompt or broadcast. Exercise the real rejection mapper.
export async function submit() {
	explainRejection({
		status: "ERROR",
		errorResult: new xdr.TransactionResult({
			feeCharged: 0n,
			result: xdr.TransactionResultResult.txBadSeq(),
			ext: xdr.TransactionResultExt.v0(),
		}),
	});
}
