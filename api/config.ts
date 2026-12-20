import { StrKey } from "@stellar/stellar-sdk";
import type { Deployment } from "./store.ts";
export function deployment(env = process.env): Deployment | null {
	if (env.GAME_NETWORK && env.GAME_NETWORK !== "testnet")
		throw Error("Mainnet disabled");
	const contract = env.TESTNET_CONTRACT,
		hash = env.TESTNET_WASM_HASH,
		first = Number(env.TESTNET_FIRST_LEDGER);
	if (!contract && !hash && !first) return null;
	if (
		!contract ||
		!hash ||
		!StrKey.isValidContract(contract) ||
		!/^[a-f0-9]{64}$/.test(hash) ||
		!Number.isSafeInteger(first) ||
		first < 1
	)
		throw Error("Incomplete Testnet deployment");
	return { contract, hash, first };
}
