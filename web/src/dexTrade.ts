import {
	Keypair,
	Operation,
	TransactionBuilder,
	nativeToScVal,
	rpc,
	xdr,
	type Account,
	type Transaction,
} from "@stellar/stellar-sdk";
import { addr, builder, pass, server, simulateRead, u32 } from "./chain.ts";
import {
	A02,
	SW01,
	SW02,
	type DexId,
	dexHome,
	isDeposit,
	notice,
	questCode,
	xlm,
} from "./game.ts";
import {
	asset,
	issuer,
	native,
	usdc,
	checkExchange,
	dexPool,
	dexTarget,
	int,
	methods,
	path,
	uint,
	vec,
	verifyDex,
} from "./dex.ts";

export type DexQuote = {
	method: "exchange";
	args: [DexId];
	tx: Transaction;
	fee: string;
	inclusionFee: string;
	trustline: boolean;
	details: string[];
};
const swapAmount = 10_000_000n;
const depositAmount = 2_500_000n;
// Fixed amounts, one percent protection and a separate cap on the second
// asset. No user-provided transaction or quote is sent to the wallet.
const floor = (value: bigint) => (value * 99n) / 100n;
const display = (value: bigint) => xlm(String(value));
const noQuote = () =>
	notice(
		"The pool couldn’t quote this trade within the pilot limits. Try again later.",
	);
async function trustline(wallet: string) {
	const key = xdr.LedgerKey.trustline(
		new xdr.LedgerKeyTrustLine({
			accountId: Keypair.fromPublicKey(wallet).xdrAccountId(),
			asset: asset.toTrustLineXdrObject(),
		}),
	);
	const { entries } = await server.getLedgerEntries(key);
	if (entries.length === 0) return null;
	const line = entries[0];
	if (
		!line.key.equals(key) ||
		line.val.type !== "trustline" ||
		!(line.val.value.flags & 1)
	)
		return notice("Check the Testnet USDC trustline in your wallet.");
	return line.val.value;
}
export async function checkTrade(id: DexId, wallet: string, adding: boolean) {
	const [, line] = await Promise.all([verifyDex(id), trustline(wallet)]);
	if (adding !== !line)
		notice("Your trustline changed. Review the transaction again.");
}

export async function tradeCall(id: DexId, wallet: string, deadline: bigint) {
	const target = dexTarget(id),
		to = addr(wallet),
		expiry = nativeToScVal(deadline, { type: "u64" });
	if (!isDeposit(id)) {
		const x = swapAmount;
		const quote =
			id === SW01
				? await simulateRead(target, "router_get_amounts_out", [int(x), path()])
				: await simulateRead(target, "estimate_swap", [
						u32(1),
						u32(0),
						uint(x),
					]);
		const output =
			id === SW01
				? Array.isArray(quote) && quote.length === 2 && quote[0] === x
					? quote[1]
					: null
				: quote;
		if (typeof output !== "bigint" || floor(output) <= 0n) return noQuote();
		const minimum = floor(output);
		const args =
			id === SW01
				? [int(x), int(minimum), path(), to, expiry]
				: [to, u32(1), u32(0), uint(x), uint(minimum)];
		return { args, minimum, usd: output };
	}
	const pool = dexPool(id);
	const [reserves, supply] = await Promise.all([
		simulateRead(pool, "get_reserves", []),
		id === A02 ? simulateRead(pool, "get_total_shares", []) : undefined,
	]);
	if (
		!Array.isArray(reserves) ||
		reserves.length !== 2 ||
		!reserves.every((r) => typeof r === "bigint" && r > 0n)
	)
		return noQuote();
	const [d, n] = reserves as bigint[],
		x = depositAmount;
	const usd = (d * x + n - 1n) / n;
	if (usd > 1_000_000n || floor(usd) < 2n) return noQuote();
	if (id === SW02)
		return {
			args: [
				addr(usdc),
				addr(native),
				int(usd),
				int(x),
				int(floor(usd)),
				int(floor(x)),
				to,
				expiry,
			],
			minimum: floor(usd),
			usd,
		};
	if (typeof supply !== "bigint" || floor((supply * x) / n) <= 0n)
		return noQuote();
	const minimum = floor((supply * x) / n);
	return { args: [to, vec(uint(usd), uint(x)), uint(minimum)], minimum, usd };
}

export async function buildTrade(
	source: Account,
	inclusionFee: string,
	id: DexId,
): Promise<DexQuote> {
	const wallet = source.accountId(),
		deposit = isDeposit(id);
	const [, line] = await Promise.all([verifyDex(id), trustline(wallet)]);
	const args: [DexId] = [id];
	const label = `${dexHome(id) === 1 ? "Soroswap" : "Aquarius"} · ${questCode(id)}`;
	const token = `Test USDC issuer · ${issuer}`;
	if (!line) {
		if (deposit)
			return notice(
				"You need both test assets. Complete the swap first to add the USDC trustline and receive test USDC.",
			);
		const tx = new TransactionBuilder(source, {
			networkPassphrase: pass,
			fee: inclusionFee,
		})
			.addOperation(Operation.changeTrust({ asset, limit: "10000" }))
			.setTimeout(90)
			.build();
		return {
			method: "exchange",
			args,
			trustline: true,
			tx,
			fee: tx.fee,
			inclusionFee,
			details: [
				`${label} · Add USDC trustline`,
				token,
				"Allow up to 10,000 test USDC. This increases the account’s XLM reserve. No tokens will be swapped.",
				"After confirmation, review the swap separately.",
			],
		};
	}
	const quote = await tradeCall(
		id,
		wallet,
		BigInt(Math.floor(Date.now() / 1000) + 90),
	);
	if (deposit && line.balance < quote.usd)
		return notice(
			`You need ${display(quote.usd)} Blend test USDC. Complete a swap first.`,
		);
	if (!deposit && line.limit - line.balance < quote.usd)
		return notice(
			"Your existing USDC trustline has too little capacity. Check the limit in your wallet.",
		);
	const target = dexTarget(id);
	const raw = builder(source, target, methods[id], quote.args, inclusionFee);
	const sim = await server.simulateTransaction(raw);
	if (
		!rpc.Api.isSimulationSuccess(sim) ||
		!sim.result ||
		rpc.Api.isSimulationRestore(sim)
	)
		return notice(
			"Couldn’t simulate the exchange. Check spendable test balances and try a fresh quote. Nothing was sent.",
		);
	const tx = rpc.assembleTransaction(raw, sim).build();
	const envelope = tx.toEnvelope();
	if (
		envelope.type !== "envelopeTypeTx" ||
		envelope.value.tx.ext.type !== "sorobanData" ||
		BigInt(tx.fee) - envelope.value.tx.ext.value.resourceFee !==
			BigInt(inclusionFee) ||
		BigInt(tx.fee) > 10_000_000n
	)
		return notice("Exchange fee outside the pilot limits. Nothing was sent.");
	const op = envelope.value.tx.operations[0].body;
	if (
		op.type !== "invokeHostFunction" ||
		op.value.hostFunction.type !== "hostFunctionTypeInvokeContract"
	)
		return noQuote();
	const effect = checkExchange(
		id,
		wallet,
		op.value.hostFunction.value,
		op.value.auth,
		sim.result.retval,
	);
	const details = [`${label} · ${deposit ? "Add liquidity" : "Swap"}`, token];
	if (deposit) {
		details.push(
			`Up to 0.25 test XLM and ${display(quote.usd)} test USDC.`,
			`Estimated pool shares · ${display(effect.shares)}`,
			id === A02
				? `Minimum shares · ${display(quote.minimum)}`
				: `Minimum deposit · ${display(floor(depositAmount))} XLM and ${display(quote.minimum)} USDC.`,
			"Liquidity stays in the pool. Token prices can change. Withdrawal is outside this pilot.",
		);
	} else
		details.push(
			`Spend 1 test XLM to receive about ${display(effect.usd)} test USDC.`,
			`Minimum received · ${display(quote.minimum)} test USDC`,
		);
	details.push("Quote tolerance · 1%", `Pool · ${dexPool(id)}`);
	if (target !== dexPool(id)) details.push(`Router · ${target}`);
	details.push("You’ll review the XP claim separately after confirmation.");
	return {
		method: "exchange",
		args,
		trustline: false,
		tx,
		fee: tx.fee,
		inclusionFee,
		details,
	};
}
