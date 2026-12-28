import { Asset, Contract, scValToNative, StrKey } from "@stellar/stellar-sdk";
import { addr, pass, server, simulateRead } from "./chain.ts";

// Testnet v2 and v2.1 use the same pool code. Bind the entire deployment.
export const pool = "CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q";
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

export async function checkDeployment() {
	const keys = pins.map(([address]) => new Contract(address).getFootprint());
	const [{ entries }, registered] = await Promise.all([
		server.getLedgerEntries(...keys),
		simulateRead(factory, "is_pool", [addr(pool)]),
	]);
	if (registered !== true) throw Error("Unexpected Blend pool");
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

// Reserve order in the reviewed Testnet v2.1 pool. Symbols are display labels only.
const assets = [
	["XLM", Asset.native().contractId(pass)],
	["wETH", "CAZAQB3D7KSLSNOSQKYD2V4JP5V2Y3B4RDJZRLBFCCIXDCTE3WHSY3UE"],
	["wBTC", "CAP5AMC2OHNVREO66DFIN6DHJMPOBAJ2KCDDIMFBR7WWJH5RZBFM3UEI"],
	["USDC", "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU"],
] as const;
export type BlendAsset = (typeof assets)[number][0];

export type BlendPosition = {
	supplied: BlendAsset[];
	collateral: BlendAsset[];
	borrowed: { asset: BlendAsset; shares: bigint; amount?: string }[];
	debtFree: boolean;
};

export function blendPosition(
	reserves: unknown,
	positions: unknown,
): BlendPosition {
	function balances(map: unknown): Record<number, bigint> {
		if (
			!map ||
			typeof map !== "object" ||
			Array.isArray(map) ||
			!Object.entries(map).every(
				([key, amount]) =>
					/^(0|[1-9]\d*)$/.test(key) &&
					typeof amount === "bigint" &&
					amount >= 0n,
			)
		)
			throw Error("Invalid balance map");
		return map as Record<number, bigint>;
	}
	function shares(map: Record<number, bigint>, index: number) {
		if (!Object.hasOwn(map, index)) return 0n;
		return map[index];
	}
	if (
		!Array.isArray(reserves) ||
		!assets.every(([, address], i) => reserves[i] === address) ||
		!positions ||
		typeof positions !== "object" ||
		!("collateral" in positions) ||
		!("supply" in positions) ||
		!("liabilities" in positions)
	)
		throw Error("Invalid positions");
	const supply = balances(positions.supply);
	const collateral = balances(positions.collateral);
	const liabilities = balances(positions.liabilities);
	const result: BlendPosition = {
		supplied: [],
		collateral: [],
		borrowed: [],
		debtFree: Object.keys(liabilities).length === 0,
	};
	for (const [index, [symbol]] of assets.entries()) {
		const pledged = shares(collateral, index) > 0n;
		if (shares(supply, index) > 0n || pledged) result.supplied.push(symbol);
		if (pledged) result.collateral.push(symbol);
		const debt = shares(liabilities, index);
		if (debt > 0n) result.borrowed.push({ asset: symbol, shares: debt });
	}
	return result;
}

// Match Blend v2's to_asset_from_d_token. Round up to the smallest token
// unit before formatting, so a single outstanding debt share never reads as 0.
export function formatBlendDebt(
	shares: bigint,
	rate: bigint,
	decimals: number,
) {
	if (
		typeof shares !== "bigint" ||
		shares <= 0n ||
		typeof rate !== "bigint" ||
		rate <= 0n ||
		!Number.isInteger(decimals) ||
		decimals < 0 ||
		decimals > 18
	)
		throw Error("Invalid Blend debt data");
	const scale = 1_000_000_000_000n;
	const amount = (shares * rate + scale - 1n) / scale;
	const unit = 10n ** BigInt(decimals);
	const fraction = (amount % unit)
		.toString()
		.padStart(decimals, "0")
		.replace(/0+$/, "");
	return String(amount / unit) + (fraction ? `.${fraction}` : "");
}

// Rates are advisory. A failed rate lookup must never alter eligibility.
export async function estimateBlendDebt(loans: BlendPosition["borrowed"]) {
	return Promise.all(
		loans.map(async (loan) => {
			const i = assets.findIndex(([symbol]) => symbol === loan.asset);
			try {
				const reserve = (await simulateRead(pool, "get_reserve", [
					addr(assets[i][1]),
				])) as {
					config: { index: number; decimals: number };
					data: { d_rate: bigint };
				};
				if (reserve.config.index !== i) return loan;
				return {
					...loan,
					amount: formatBlendDebt(
						loan.shares,
						reserve.data.d_rate,
						reserve.config.decimals,
					),
				};
			} catch {
				return loan;
			}
		}),
	);
}

// One advisory position read covers all quests. Only claim_xp can award XP.
export async function checkBlend(wallet: string) {
	if (!StrKey.isValidEd25519PublicKey(wallet))
		throw Error("Expected a Stellar account");
	const [reserves, positions] = await Promise.all([
		simulateRead(pool, "get_reserve_list", []),
		simulateRead(pool, "get_positions", [addr(wallet)]),
		checkDeployment(),
	]);
	return blendPosition(reserves, positions);
}
