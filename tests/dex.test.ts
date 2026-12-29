import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import {
	Account,
	hash,
	Keypair,
	nativeToScVal,
	type Transaction,
	scValToNative,
	TransactionBuilder,
	xdr,
	type rpc,
} from "@stellar/stellar-sdk";
import { attestor, evidence, receiptMessage } from "../api/soroban.ts";
import { addr, hex, pass, server, u32 } from "../web/src/chain.ts";
import { dexIds, isDeposit, questCode, type DexId } from "../web/src/game.ts";
import {
	asset,
	checkExchange,
	dexTarget,
	int,
	native,
	pair,
	uint,
	usdc,
	vec,
} from "../web/src/dex.ts";
import { buildTrade, tradeCall, checkTrade } from "../web/src/dexTrade.ts";

const [contract, wallet] = readFileSync(
	"tests/fixtures/soroban-vectors.txt",
	"utf8",
).split("\n");
const [key, ...signatures] = readFileSync(
	"tests/fixtures/dex-vectors.txt",
	"utf8",
).split("\n");
const ctx = {
	active: true,
	registered: 100n,
	verifier: { epoch: 2, key, since: 10 },
	release: 1,
	ledger: 30,
	deployed_at: 0,
};
const game = { contract, hash: "00".repeat(32), first: 1 };
// Anonymous unsigned calls and simulated transfer / mint events. No
// signatures from players or externally submitted transactions.
const fixtures: { id: DexId; op: string; result: string; events: string[] }[] =
	JSON.parse(readFileSync("tests/fixtures/dex-operations.json", "utf8"));
function sample(id: DexId) {
	const f = fixtures.find((x) => x.id === id);
	assert.ok(f);
	const op = xdr.Operation.fromXDR(f.op, "base64");
	assert.ok(op.body.type === "invokeHostFunction");
	const { hostFunction, auth } = op.body.value;
	assert.ok(hostFunction.type === "hostFunctionTypeInvokeContract");
	const call = hostFunction.value;
	const result = xdr.ScVal.fromXDR(f.result, "base64");
	const events = f.events.map((e) => xdr.ContractEvent.fromXDR(e, "base64"));
	const tx = new TransactionBuilder(new Account(wallet, "0"), {
		fee: "100",
		networkPassphrase: pass,
		timebounds: { minTime: 0, maxTime: 0 },
	})
		.addOperation(op)
		.build();
	const body = { id, wallet, tx: hex(tx.hash()) };
	const response = {
		status: "SUCCESS",
		resultXdr: { result: { type: "txSuccess" } },
		resultMetaXdr: {
			type: "v4",
			value: { operations: [{ events, changes: [] }] },
		},
		envelopeXdr: tx.toEnvelope(),
		feeBump: false,
		txHash: body.tx,
		ledger: id,
		createdAt: 100 + id,
		returnValue: result,
	};
	const verify = () =>
		evidence(
			game,
			body,
			ctx,
			response as unknown as rpc.Api.GetTransactionResponse,
		);
	return { body, auth, call, events, result, response, verify };
}
for (const [index, id] of dexIds.entries()) {
	test(
		questCode(id) +
			" matches the on-chain proof and requires positive, wallet-bound settlement",
		() => {
			const { body, auth, call, events, result, verify } = sample(id);
			const proof = verify();
			assert.equal(proof.target, dexTarget(id));
			assert.equal(proof.tx, body.tx);
			const publicVector = { ...proof, tx: id.toString(16).repeat(32) };
			assert.ok(
				Keypair.fromPublicKey(key).verify(
					receiptMessage(contract, ctx, wallet, id, publicVector),
					Buffer.from(signatures[index], "hex"),
				),
			);
			const amounts = checkExchange(id, wallet, call, auth, result, events);
			assert.equal(amounts.shares > 0n, isDeposit(id));
			assert.equal(amounts.xlm, isDeposit(id) ? 2_500_000n : 10_000_000n);
			assert.ok(amounts.usd > 0n);
			for (const other of dexIds.filter((other) => other !== id)) {
				body.id = other;
				assert.throws(verify);
			}
			body.id = id;
			body.wallet = key;
			assert.throws(verify);
			body.wallet = wallet;
			// Removing a payment, refund or LP mint must invalidate the receipt.
			for (let i = 0; i < events.length; i++) {
				const [event] = events.splice(i, 1);
				assert.throws(verify, /matching in-game/);
				events.splice(i, 0, event);
			}
			const sub = auth[0].rootInvocation.subInvocations[0];
			const fn = sub.function;
			assert.ok(fn.type === "sorobanAuthorizedFunctionTypeContractFn");
			const check = () => checkExchange(id, wallet, call, auth, result);
			const original = fn.value.args[1];
			fn.value.args[1] = addr(usdc);
			assert.throws(check);
			fn.value.args[1] = original;
			assert.doesNotThrow(check);
			fn.value.args[2] = int(1n);
			assert.throws(check);
		},
	);
}
test("exchange receipts reject missing returns, wrong account, failed operations and unconfirmed results", () => {
	for (const id of dexIds) {
		const { response, verify } = sample(id);
		response.status = "NOT_FOUND";
		assert.throws(verify);
		response.status = "FAILED";
		assert.throws(verify);
		response.status = "SUCCESS";
		response.feeBump = true;
		assert.throws(verify);
		response.feeBump = false;
		response.returnValue = int(0n);
		assert.throws(verify);
	}
});

test("in-game quotes use fixed Testnet amounts, positive minimums and a USDC ceiling", async (t) => {
	let price = 1_000_000n;
	t.mock.method(server, "simulateTransaction", async (tx: Transaction) => {
		const op = tx.operations[0];
		assert.ok(
			op.type === "invokeHostFunction" &&
				op.func.type === "hostFunctionTypeInvokeContract",
		);
		const method = op.func.value.functionName.toString();
		const result: Record<string, xdr.ScVal> = {
			router_get_amounts_out: vec(int(10_000_000n), int(price)),
			estimate_swap: uint(price),
			get_reserves: vec(uint(price), uint(10_000_000n)),
			get_total_shares: uint(100_000n),
		};
		assert.ok(result[method]);
		return { transactionData: {}, result: { retval: result[method] } };
	});
	const quote = (id: DexId) => tradeCall(id, wallet, 70n);
	for (const id of [19, 21] as const) {
		const q = await quote(id);
		assert.equal(scValToNative(q.args[id === 19 ? 0 : 3]), 10_000_000n);
		assert.equal(scValToNative(q.args[id === 19 ? 1 : 4]), 990_000n);
	}
	const sw = await quote(20);
	assert.deepEqual(
		sw.args.slice(2, 6).map((v) => scValToNative(v)),
		[250_000n, 2_500_000n, 247_500n, 2_475_000n],
	);
	const aqua = await quote(22);
	assert.deepEqual(scValToNative(aqua.args[1]), [250_000n, 2_500_000n]);
	assert.equal(scValToNative(aqua.args[2]), 24_750n);
	price = 4_000_001n;
	for (const id of [20, 22] as const)
		await assert.rejects(quote(id), /pilot limits/);
	price = 0n;
	for (const id of dexIds) await assert.rejects(quote(id), /pilot limits/);
});

function mockSoroswap(t: TestContext, verifier = key) {
	const wasm = new Uint8Array([0, 97, 115, 109]);
	const deployment = { ...game, hash: hex(hash(wasm)) };
	const hashes = [
		"86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993",
		"4b95bbf9caec2c6e00c786f53c5f392c2fcdb8435ac0a862ab5e0645eb65824c",
		"8447525edd62f72ffaf52136358034657ea0511a8fec1cd0ebde649f86cca464",
	];
	const links: Record<string, string> = {
		get_factory: "CDP3HMUH6SMS3S7NPGNDJLULCOXXEPSHY4JKUKMBNQMATHDHWXRRJTBY",
		get_pair: pair,
		token_0: usdc,
		token_1: native,
	};
	const line = { present: false };
	t.mock.method(
		server,
		"getLedgerEntries",
		async (...keys: xdr.LedgerKey[]) => {
			if (keys[0].type === "trustline")
				return {
					entries: line.present
						? [
								{
									key: keys[0],
									val: { type: "trustline", value: { flags: 1 } },
								},
							]
						: [],
				};
			const gameRead = keys[1].type === "contractCode";
			return {
				latestLedger: 31,
				entries: keys.map((key, i) =>
					key.type === "contractCode"
						? {
								key,
								val: { type: "contractCode", contractCode: { code: wasm } },
							}
						: {
								key,
								val: {
									type: "contractData",
									contractData: {
										val: {
											type: "scvContractInstance",
											value: {
												executable:
													xdr.ContractExecutable.contractExecutableWasm(
														gameRead ? deployment.hash : hashes[i],
													),
											},
										},
									},
								},
							},
				),
			};
		},
	);
	t.mock.method(server, "simulateTransaction", async (tx: Transaction) => {
		const op = tx.operations[0];
		assert.ok(
			op.type === "invokeHostFunction" &&
				op.func.type === "hostFunctionTypeInvokeContract",
		);
		const method = op.func.value.functionName.toString();
		const retval =
			method === "proof_context"
				? nativeToScVal({
						active: true,
						registered: nativeToScVal(ctx.registered, { type: "u64" }),
						ledger: u32(ctx.ledger),
						release: u32(ctx.release),
						deployed_at: u32(0),
						verifier: { epoch: u32(2), since: u32(10), key: addr(verifier) },
					})
				: addr(links[method]);
		return { transactionData: {}, result: { retval } };
	});
	return { deployment, line, hashes, links };
}

test("first swap reviews a separate trustline and pauses on a changed line or deployment", async (t) => {
	const { line, hashes, links } = mockSoroswap(t);
	const build = (id: DexId) => buildTrade(new Account(wallet, "0"), "100", id);
	const quote = await build(19);
	assert.ok(quote.trustline);
	assert.equal(quote.tx.operations.length, 1);
	const op = quote.tx.operations[0];
	assert.ok(op.type === "changeTrust");
	assert.equal(op.line.toString(), asset.toString());
	assert.equal(op.limit, "10000.0000000");
	await assert.rejects(build(20), /both test assets/);
	await checkTrade(19, wallet, true);
	line.present = true;
	await assert.rejects(checkTrade(19, wallet, true), /trustline changed/);
	await checkTrade(19, wallet, false);
	links.token_0 = native;
	await assert.rejects(
		checkTrade(19, wallet, false),
		/pool or contract changed/,
	);
	links.token_0 = usdc;
	hashes[1] = "f".repeat(64);
	await assert.rejects(
		checkTrade(19, wallet, false),
		/pool or contract changed/,
	);
});

test("exchange attestation requires uninterrupted system-event history through the deployment snapshot", async (t) => {
	const verifier = Keypair.random();
	const { deployment } = mockSoroswap(t, verifier.publicKey());
	const { body, response } = sample(20);
	t.mock.method(server, "getTransaction", async () => response);
	const history = {
		oldestLedger: 19,
		latestLedger: 31,
		events: [] as object[],
	};
	const events = t.mock.method(server, "getEvents", async () => history);
	const attest = attestor(deployment, {
		TESTNET_RECEIPT_SECRET: verifier.secret(),
	});
	assert.ok(attest);
	const receipt = await attest(body);
	assert.ok(
		verifier.verify(
			receiptMessage(deployment.contract, ctx, wallet, 20, receipt.proof),
			Buffer.from(receipt.signature, "hex"),
		),
	);
	assert.equal(events.mock.calls[0].arguments[0]?.startLedger, 20);
	history.latestLedger = 30;
	await assert.rejects(attest(body), /code history/);
	history.latestLedger = 31;
	history.oldestLedger = 21;
	await assert.rejects(attest(body), /code history/);
	history.oldestLedger = 19;
	history.events.push({});
	await assert.rejects(attest(body), /code history/);
});
