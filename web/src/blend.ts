import { Asset, Contract, scValToNative, StrKey } from "@stellar/stellar-sdk";
import { addr, pass, server, simulateRead } from "./chain.ts";

// Testnet v2 and v2.1 use the same pool code. Bind the entire deployment.
const pool = "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q";
const factory = "CBZXXYZKUENGUY3BZMA57Z4IZSV2DFT32NDXIHCGCG76677HPWSJ73PS";
const backstop = "CBGSFY6NR5TSCQJH5EGVMCFTHLZBCAO7YPIW426WSD46V3TESPA3U6DI";
const pins = [
	[pool, "a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e"],
	[factory, "31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9"],
	[
		backstop,
		"c1f4502a757e25c611f5a159bc1ab0eef64085adac6c68123dca66e87faffbc2",
	],
] as const;

async function checkDeployment() {
	const keys = pins.map(([address]) => new Contract(address).getFootprint());
	const { entries } = await server.getLedgerEntries(...keys);
	for (const [i, [address, hash]] of pins.entries()) {
		const data = entries.find((entry) => entry.key.equals(keys[i]))?.val;
		if (
			data?.type !== "contractData" ||
			data.contractData.val.type !== "scvContractInstance"
		)
			throw Error("Blend unavailable");
		const { executable, storage } = data.contractData.val.value;
		if (
			executable.type !== "contractExecutableWasm" ||
			executable.wasmHash.toString() !== hash
		)
			throw Error("Blend deployment changed");
		const matches = (key: string, value: string) =>
			storage?.some(
				(item) =>
					scValToNative(item.key) === key && scValToNative(item.val) === value,
			);
		if (
			(address === pool && !matches("Backstop", backstop)) ||
			(address === backstop && !matches("PoolFact", factory))
		)
			throw Error("Unexpected Blend deployment");
	}
}

export function hasXlmSupply(positions: unknown): boolean {
	function shares(map: unknown) {
		if (!map || typeof map !== "object" || Array.isArray(map))
			throw Error("Invalid position");
		if (!Object.hasOwn(map, "0")) return 0n;
		const value = (map as Record<string, unknown>)[0];
		if (typeof value !== "bigint" || value < 0n) throw Error("Invalid balance");
		return value;
	}
	if (
		!positions ||
		typeof positions !== "object" ||
		!("collateral" in positions) ||
		!("supply" in positions)
	)
		throw Error("Invalid positions");
	const supplied = shares(positions.supply);
	const collateral = shares(positions.collateral);
	return supplied > 0n || collateral > 0n;
}

// An advisory read works before B01 is deployed. Only claim_xp can award XP.
export async function checkBlend(wallet: string) {
	if (!StrKey.isValidEd25519PublicKey(wallet))
		throw Error("Expected a Stellar account");
	const [registered, reserves, positions] = await Promise.all([
		simulateRead(factory, "is_pool", [addr(pool)]),
		simulateRead(pool, "get_reserve_list", []),
		simulateRead(pool, "get_positions", [addr(wallet)]),
		checkDeployment(),
	]);
	if (
		registered !== true ||
		!Array.isArray(reserves) ||
		reserves[0] !== Asset.native().contractId(pass)
	)
		throw Error("Unexpected Blend pool");
	return hasXlmSupply(positions);
}
