import {
	Account,
	Address,
	BASE_FEE,
	Contract,
	Networks,
	StrKey,
	TransactionBuilder,
	hash,
	nativeToScVal,
	rpc,
	scValToNative,
	type xdr,
} from "@stellar/stellar-sdk";
import { notice, type Network } from "./game.ts";
export const pass = Networks.TESTNET;
export const server = new rpc.Server("https://soroban-testnet.stellar.org", {
	timeout: 12000,
});
export const hex = (x: Uint8Array) =>
	Array.from(x, (c) => c.toString(16).padStart(2, "0")).join("");
export const addr = (s: string) => new Address(s).toScVal();
export const u32 = (x: number) => nativeToScVal(x, { type: "u32" });
export const asJson = (x: unknown) =>
	JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));
export async function verify(n: Network) {
	if (!StrKey.isValidContract(n.contract) || !/^[a-f0-9]{64}$/.test(n.hash))
		notice("Invalid deployment.");
	const wasm = await server.getContractWasmByContractId(n.contract);
	if (hex(hash(wasm)) !== n.hash)
		notice("Deployment changed. Waiting for review.");
}
export function builder(
	a: Account,
	contract: string,
	method: string,
	args: xdr.ScVal[],
) {
	return new TransactionBuilder(a, { fee: BASE_FEE, networkPassphrase: pass })
		.addOperation(new Contract(contract).call(method, ...args))
		.setTimeout(90)
		.build();
}
export async function read<T>(
	n: Network,
	method: "atlas" | "status" | "player" | "guild",
	key?: string | number,
): Promise<T> {
	const source = new Account(
		StrKey.encodeEd25519PublicKey(new Uint8Array(32)),
		"0",
	);
	const args =
		key === undefined ? [] : [typeof key === "string" ? addr(key) : u32(key)];
	const sim = await server.simulateTransaction(
		builder(source, n.contract, method, args),
	);
	if (
		!rpc.Api.isSimulationSuccess(sim) ||
		!sim.result ||
		rpc.Api.isSimulationRestore(sim)
	)
		notice("State unavailable. Check the deployment and storage.");
	return JSON.parse(asJson(scValToNative(sim.result.retval)) ?? "null");
}
