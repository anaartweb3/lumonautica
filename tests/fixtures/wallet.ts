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
	_address: string,
	method: Action,
	args: Arg[],
) {
	if (method !== "register") throw Error("Unexpected action");
	document.body.dataset.registration = String(args[0]);
	throw Error("Error(Contract, #2)");
}
