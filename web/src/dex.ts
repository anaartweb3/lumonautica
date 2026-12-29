import {
	Address,
	Asset,
	Contract,
	StrKey,
	nativeToScVal,
	scValToNative,
	xdr,
} from "@stellar/stellar-sdk";
import { addr, hex, pass, server, simulateRead, u32 } from "./chain.ts";
import {
	A01,
	A02,
	SW01,
	SW02,
	type DexId,
	dexHome,
	isDeposit,
	notice,
} from "./game.ts";

// One directed XLM → USDC route and one two-sided pool per venue. Never
// accept a user-supplied token, recipient, path, contract or executable.
export const issuer =
	"GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56";
export const asset = new Asset("USDC", issuer);
export const native = Asset.native().contractId(pass);
export const usdc = asset.contractId(pass);
export const router =
	"CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD";
export const pair = "CBR76WMT6J733CCVBP23M2EL5QGP5HXLPEFNFZGZ7IB6QHOJAHP7YM3V";
const factory = "CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY";
const aquaRouter = "CBCFTQSPDBAIZ6R6PJQKSQWKNKWH2QIV3I4J72SHWBIK3ADRRAM5A6GD";
export const aquaPool =
	"CBXVVJ5BOTUVRPXUY54LXFILWC4ZTJWRP2GIVHBMOEAOPHSLGHBG3NNP";
export const aquaShares =
	"CDAK6QXHAL4GOBK4YTZGRXHDPOG7YOL7X3Y4S7EHWO675BSAUC5IF5EC";
const registry = "CDD3G6M2JSJLXBYLY4N6WLWVU2LB5UGPSKFO5ZV4M6BMYQY555Q6FA46";
const soroswapPins = [
	[factory, "86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993"],
	[router, "4b95bbf9caec2c6e00c786f53c5f392c2fcdb8435ac0a862ab5e0645eb65824c"],
	[pair, "8447525edd62f72ffaf52136358034657ea0511a8fec1cd0ebde649f86cca464"],
] as const;
const aquariusPins = [
	[
		aquaRouter,
		"820868745cb6e8738ce98e15bea140b3037015ab33a9b4c09561eb0b4df10439",
	],
	[
		registry,
		"54b9edb520116473fc1b6f33e9775259aae1f4fb4f092c7980fee007a510e24e",
	],
	[
		aquaPool,
		"46be48a3a3767b2f3e5fd8e5aba2f89a7f3d83ce6304ab5cf237ffebd5350657",
		"amm.constant",
	],
	[
		aquaShares,
		"b4f3f4681410c48df94bd788d5536d2c61f886c373938d4a68defe076c260097",
		"amm.lp_token",
	],
] as const;
export const dexTarget = (id: DexId) => (dexHome(id) === 1 ? router : aquaPool);
export const dexPool = (id: DexId) => (dexHome(id) === 1 ? pair : aquaPool);
export const methods = {
	[SW01]: "swap_exact_tokens_for_tokens",
	[SW02]: "add_liquidity",
	[A01]: "swap",
	[A02]: "deposit",
};
export const vec = (...args: xdr.ScVal[]) => xdr.ScVal.scvVec(args);
export const int = (v: bigint) => nativeToScVal(v, { type: "i128" });
export const uint = (v: bigint) => nativeToScVal(v, { type: "u128" });
export const path = () => vec(addr(native), addr(usdc));

export async function verifyDex(id: DexId, evidenceLedger?: number) {
	const soro = dexHome(id) === 1;
	const pins: readonly (readonly [string, string, string?])[] = soro
		? soroswapPins
		: aquariusPins;
	const instances = pins.map(([c]) => new Contract(c).getFootprint());
	// Aquarius uses Stellar shared executables. Pin the owner, tags AND each
	// resolved code hash, all in the same ledger snapshot.
	const tags = pins.flatMap(([, , tag]) =>
		tag
			? [
					xdr.LedgerKey.contractData(
						new xdr.LedgerKeyContractData({
							contract: new Address(registry).toScAddress(),
							key: xdr.ScVal.scvExecutableTag(tag),
							durability: xdr.ContractDataDurability.persistent,
						}),
					),
				]
			: [],
	);
	const { entries, latestLedger } = await server.getLedgerEntries(
		...instances,
		...tags,
	);
	const fail = () =>
		notice(
			"Testnet pool or contract changed. Transactions are paused for review.",
		);
	let j = 0;
	for (const [i, [, digest, tag]] of pins.entries()) {
		const instance = entries.find((e) => e.key.equals(instances[i]))?.val;
		if (
			instance?.type !== "contractData" ||
			instance.contractData.val.type !== "scvContractInstance"
		)
			return fail();
		const executable = instance.contractData.val.value.executable;
		if (tag) {
			const key = tags[j++];
			const entry = entries.find((e) => e.key.equals(key));
			if (
				executable.type !== "contractExecutableExternalRef" ||
				!executable.value.executableOwner.equals(
					new Address(registry).toScAddress(),
				) ||
				executable.value.tag.toString() !== tag ||
				entry?.val.type !== "contractData" ||
				entry.val.contractData.val.type !== "scvBytes" ||
				hex(scValToNative(entry.val.contractData.val)) !== digest ||
				(evidenceLedger !== undefined &&
					(entry.lastModifiedLedgerSeq ?? Infinity) >= evidenceLedger)
			)
				return fail();
		} else if (
			executable.type !== "contractExecutableWasm" ||
			executable.wasmHash.toString() !== digest
		)
			return fail();
	}
	// Keep read-only simulations in small batches to avoid filling the public
	// Testnet preflight queue. Check executable pins before invoking any method.
	if (soro) {
		const [owner, pool] = await Promise.all([
			simulateRead(router, "get_factory", []),
			simulateRead(factory, "get_pair", [addr(usdc), addr(native)]),
		]);
		if (owner !== factory || pool !== pair) return fail();
		const [first, second] = await Promise.all([
			simulateRead(pair, "token_0", []),
			simulateRead(pair, "token_1", []),
		]);
		if (first !== usdc || second !== native) return fail();
	} else {
		const pools = await simulateRead(aquaRouter, "get_pools", [
			vec(addr(usdc), addr(native)),
		]);
		if (!pools || !Object.values(pools).includes(aquaPool)) return fail();
		const [shares, tokens] = await Promise.all([
			simulateRead(aquaPool, "share_id", []),
			simulateRead(aquaPool, "get_tokens", []),
		]);
		if (
			shares !== aquaShares ||
			!Array.isArray(tokens) ||
			tokens.length !== 2 ||
			tokens[0] !== usdc ||
			tokens[1] !== native
		)
			return fail();
	}
	return { contracts: pins.map(([c]) => c), latestLedger };
}

// Match the committed return value to the exact authorization tree. Aquarius
// can refund excess deposit tokens. Its transfers authorize the full maxima.
function valid(ok: unknown): asserts ok {
	if (!ok) throw Error("Unexpected exchange operation");
}
function positive(value: xdr.ScVal | undefined, type: "scvI128" | "scvU128") {
	valid(value?.type === type);
	const v: bigint = scValToNative(value);
	valid(v > 0n);
	return v;
}
function tuple(value: xdr.ScVal | undefined, count: number) {
	valid(value?.type === "scvVec" && value.value?.length === count);
	return value.value;
}
export function checkExchange(
	id: DexId,
	wallet: string,
	call: xdr.InvokeContractArgs,
	auth: xdr.SorobanAuthorizationEntry[],
	result: xdr.ScVal | undefined,
	events?: xdr.ContractEvent[],
) {
	const root = auth[0]?.rootInvocation;
	const a = call.args,
		pool = dexPool(id),
		user = addr(wallet);
	valid(
		call.contractAddress.equals(new Address(dexTarget(id)).toScAddress()) &&
			call.functionName.toString() === methods[id] &&
			auth.length === 1 &&
			auth[0].credentials.type === "sorobanCredentialsSourceAccount" &&
			root.function.type === "sorobanAuthorizedFunctionTypeContractFn" &&
			root.function.value.equals(call),
	);
	const deposit = isDeposit(id);
	let xlm: bigint,
		usd: bigint,
		shares = 0n;
	let maxXlm: bigint, maxUsd: bigint;
	if (id === SW01) {
		const out = tuple(result, 2);
		xlm = positive(a[0], "scvI128");
		usd = positive(out[1], "scvI128");
		valid(
			a.length === 5 &&
				out[0].equals(a[0]) &&
				usd >= positive(a[1], "scvI128") &&
				a[2].equals(path()) &&
				a[3].equals(user) &&
				a[4].type === "scvU64",
		);
	} else if (id === A01) {
		xlm = positive(a[3], "scvU128");
		usd = positive(result, "scvU128");
		valid(
			a.length === 5 &&
				a[0].equals(user) &&
				a[1].equals(u32(1)) &&
				a[2].equals(u32(0)) &&
				usd >= positive(a[4], "scvU128"),
		);
	} else if (id === SW02) {
		const out = tuple(result, 3);
		usd = positive(out[0], "scvI128");
		xlm = positive(out[1], "scvI128");
		shares = positive(out[2], "scvI128");
		valid(
			a.length === 8 &&
				a[0].equals(addr(usdc)) &&
				a[1].equals(addr(native)) &&
				a[6].equals(user) &&
				a[7].type === "scvU64" &&
				usd <= positive(a[2], "scvI128") &&
				xlm <= positive(a[3], "scvI128") &&
				usd >= positive(a[4], "scvI128") &&
				xlm >= positive(a[5], "scvI128"),
		);
	} else {
		const out = tuple(result, 2),
			used = tuple(out[0], 2);
		usd = positive(used[0], "scvU128");
		xlm = positive(used[1], "scvU128");
		shares = positive(out[1], "scvU128");
		valid(
			a.length === 3 &&
				a[0].equals(user) &&
				shares >= positive(a[2], "scvU128"),
		);
	}
	if (id === A02) {
		const requested = tuple(a[1], 2);
		maxUsd = positive(requested[0], "scvU128");
		maxXlm = positive(requested[1], "scvU128");
		valid(maxUsd >= usd && maxXlm >= xlm);
	} else {
		maxUsd = usd;
		maxXlm = xlm;
	}
	const payments: [string, bigint][] = [[native, maxXlm]];
	if (deposit) payments.unshift([usdc, maxUsd]);
	valid(root.subInvocations.length === payments.length);
	for (const [index, [token, amount]] of payments.entries()) {
		const sub = root.subInvocations[index],
			fn = sub.function;
		valid(
			!sub.subInvocations.length &&
				fn.type === "sorobanAuthorizedFunctionTypeContractFn" &&
				fn.value.contractAddress.equals(new Address(token).toScAddress()) &&
				fn.value.functionName.toString() === "transfer" &&
				fn.value.args.length === 3 &&
				fn.value.args[0].equals(user) &&
				fn.value.args[1].equals(addr(pool)) &&
				fn.value.args[2].equals(int(amount)),
		);
	}
	if (events) {
		const effect = (
			token: string,
			kind: string,
			from: string,
			to: string,
			amount: bigint,
		) => {
			const found = events.filter((e) => {
				if (
					e.type.name !== "contract" ||
					!e.contractId ||
					StrKey.encodeContract(e.contractId.toXDR()) !== token
				)
					return false;
				const { topics, data } = e.body.value;
				return (
					topics[0]?.equals(xdr.ScVal.scvSymbol(kind)) &&
					topics[1]?.equals(addr(from)) &&
					topics[2]?.equals(addr(to)) &&
					data.equals(int(amount))
				);
			});
			valid(found.length === 1);
		};
		for (const [token, amount] of payments)
			effect(token, "transfer", wallet, pool, amount);
		if (deposit) {
			if (maxUsd > usd) effect(usdc, "transfer", pool, wallet, maxUsd - usd);
			if (maxXlm > xlm) effect(native, "transfer", pool, wallet, maxXlm - xlm);
			effect(id === SW02 ? pair : aquaShares, "mint", pool, wallet, shares);
		} else effect(usdc, "transfer", pool, wallet, usd);
	}
	return { xlm, usd, shares, maxXlm, maxUsd };
}
