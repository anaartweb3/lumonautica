import {
	Account,
	Address,
	BASE_FEE,
	Contract,
	Keypair,
	Networks,
	StrKey,
	TransactionBuilder,
	hash,
	nativeToScVal,
	rpc,
	scValToNative,
	xdr,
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
export function verify(n: Network): Promise<undefined>;
export function verify(n: Network, address: string): Promise<Account>;
export async function verify(
	n: Network,
	address?: string,
): Promise<undefined | Account> {
	if (!StrKey.isValidContract(n.contract) || !/^[a-f0-9]{64}$/.test(n.hash))
		notice("Invalid deployment.");
	// The approved hash lets us fetch the instance, its code and (for a quote)
	// the source sequence in one ledger snapshot. Never cache approval across signing.
	const instance = new Contract(n.contract).getFootprint();
	const code = xdr.LedgerKey.contractCode(
		new xdr.LedgerKeyContractCode({ hash: n.hash }),
	);
	const source =
		address !== undefined
			? new xdr.LedgerKeyAccount({
					accountId: Keypair.fromPublicKey(address).xdrPublicKey(),
				})
			: null;
	const { entries } = await server.getLedgerEntries(
		instance,
		code,
		...(source ? [xdr.LedgerKey.account(source)] : []),
	);
	const lookup = (key: xdr.LedgerKey) =>
		entries.find((entry) => entry.key.equals(key))?.val;
	const data = lookup(instance);
	const wasm = lookup(code);
	if (
		data?.type !== "contractData" ||
		data.contractData.val.type !== "scvContractInstance" ||
		data.contractData.val.value.executable.type !== "contractExecutableWasm" ||
		data.contractData.val.value.executable.wasmHash.toString() !== n.hash ||
		wasm?.type !== "contractCode" ||
		hex(hash(wasm.contractCode.code)) !== n.hash
	)
		notice("Deployment changed. Waiting for review.");
	if (source && address !== undefined) {
		const account = lookup(xdr.LedgerKey.account(source));
		if (
			account?.type !== "account" ||
			!account.account.accountId.equals(source.accountId)
		)
			notice("Account not found. Check your Testnet address and funding.");
		return new Account(address, account.account.seqNum.toString());
	}
}
export function builder(
	a: Account,
	contract: string,
	method: string,
	args: xdr.ScVal[],
	fee: string = BASE_FEE,
) {
	return new TransactionBuilder(a, { fee, networkPassphrase: pass })
		.addOperation(new Contract(contract).call(method, ...args))
		.setTimeout(90)
		.build();
}
export async function read<T>(
	n: Network,
	method: "atlas" | "status" | "player" | "guild",
	key?: string | number,
): Promise<T> {
	const args =
		key === undefined ? [] : [typeof key === "string" ? addr(key) : u32(key)];
	const value = await simulateRead(n.contract, method, args);
	return JSON.parse(asJson(value) ?? "null");
}

export async function simulateRead(
	contract: string,
	method: string,
	args: xdr.ScVal[],
): Promise<unknown> {
	const source = new Account(
		StrKey.encodeEd25519PublicKey(new Uint8Array(32)),
		"0",
	);
	const sim = await server.simulateTransaction(
		builder(source, contract, method, args),
	);
	if (
		!rpc.Api.isSimulationSuccess(sim) ||
		!sim.result ||
		rpc.Api.isSimulationRestore(sim)
	)
		notice("State unavailable. Check the deployment and storage.");
	return scValToNative(sim.result.retval);
}
