import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	Account,
	hash,
	nativeToScVal,
	Keypair,
	TransactionBuilder,
	type rpc,
	xdr,
} from "@stellar/stellar-sdk";
import type { Pool } from "pg";
import { application } from "../api/app.ts";
import {
	attestor,
	type Context,
	evidence,
	receiptMessage,
} from "../api/soroban.ts";
import { pool } from "../web/src/blend.ts";
import { addr, hex, pass, server, u32 } from "../web/src/chain.ts";
import { S01, S02, S03 } from "../web/src/game.ts";
import { encode } from "../web/src/wallet.ts";

const [contract, wallet, verifier, target, ...signatures] = readFileSync(
	"tests/fixtures/soroban-vectors.txt",
	"utf8",
)
	.trim()
	.split("\n");
const n = { contract, hash: "00".repeat(32), first: 1 };
const ctx: Context = {
	active: true,
	registered: 100n,
	verifier: { epoch: 1, key: verifier, since: 10 },
	release: 1,
	ledger: 20,
	deployed_at: 16,
	deployed: "CCQHA2X7WSQVNLMWJD7V3P5U3K5UNV24RBIVJ5E7KQQPVPTUQDCDXIPD",
};

test("Soroban signatures and wallet arguments agree with the contract's public vectors", () => {
	const key = Keypair.fromPublicKey(verifier);
	for (const id of [S01, S02, S03]) {
		const proof = {
			target: id === S02 ? pool : target,
			salt: "00".repeat(32),
			tx: id.toString(16).repeat(32),
			issued: 20,
			expires: 140,
			ledger: id,
			at: 100 + id,
		};
		const sig = signatures[id - S01];
		const signature = Buffer.from(sig, "hex");
		const message = receiptMessage(contract, ctx, wallet, id, proof);
		assert.ok(key.verify(message, signature));
		for (const other of [
			receiptMessage(pool, ctx, wallet, id, proof),
			receiptMessage(contract, { ...ctx, release: 2 }, wallet, id, proof),
			receiptMessage(contract, ctx, verifier, id, proof),
			receiptMessage(contract, ctx, wallet, id + 1, proof),
			receiptMessage(contract, ctx, wallet, id, { ...proof, ledger: id - 1 }),
		])
			assert.ok(!key.verify(other, signature));
		const args = encode("claim_soroban", wallet, [id, proof, sig]);
		const tuple = xdr.ScVal.fromXDR(message);
		assert.equal(args.length, 4);
		assert.ok(tuple.type === "scvVec" && tuple.value?.[8].equals(args[2]));
		assert.throws(() =>
			encode("claim_soroban", wallet, [id, { ...proof, expires: 141 }, sig]),
		);
		assert.throws(() => encode("claim_soroban", wallet, [id, proof, "0"]));
	}
});

// Unsigned operations and only the relevant committed changes/events from
// public Testnet records. Rebuild deterministic envelopes. Never submit them.
const fixtures: {
	wallet: string;
	op: string;
	events: string[];
	changes: string[];
}[] = JSON.parse(
	readFileSync("tests/fixtures/soroban-operations.json", "utf8"),
);
function sample(id: number, omitAuth = false) {
	const f = fixtures[id - S01];
	const op = xdr.Operation.fromXDR(f.op, "base64");
	if (omitAuth && op.body.type === "invokeHostFunction")
		op.body.value.auth.length = 0;
	const tx = new TransactionBuilder(new Account(f.wallet, "0"), {
		fee: "100",
		networkPassphrase: pass,
		timebounds: { minTime: 0, maxTime: 0 },
	})
		.addOperation(op)
		.build();
	const body = { wallet: f.wallet, id, tx: hex(tx.hash()) };
	const meta = {
		events: f.events.map((e) => xdr.ContractEvent.fromXDR(e, "base64")),
		changes: f.changes.map((c) => xdr.LedgerEntryChange.fromXDR(c, "base64")),
	};
	const response = {
		status: "SUCCESS",
		resultXdr: { result: { type: "txSuccess" } },
		resultMetaXdr: { type: "v4", value: { operations: [meta] } },
		envelopeXdr: tx.toEnvelope(),
		feeBump: false,
		txHash: body.tx,
		ledger: id,
		createdAt: (100 + id) as number | string,
		returnValue: addr(ctx.deployed ?? ""),
	};
	function check(context = ctx, game = n) {
		return evidence(
			game,
			body,
			context,
			response as unknown as rpc.Api.GetTransactionResponse,
		);
	}
	return { response, body, meta, check };
}

test("decimal Testnet timestamps produce the same signed proof as numeric timestamps", () => {
	for (const id of [S01, S02, S03]) {
		const { body, response, check } = sample(id);
		const expected = check();
		response.createdAt = String(expected.at);
		const actual = check();
		assert.deepEqual(actual, expected);
		assert.deepEqual(
			receiptMessage(contract, ctx, body.wallet, id, actual),
			receiptMessage(contract, ctx, body.wallet, id, expected),
		);
		response.createdAt = "100";
		assert.throws(
			() => check(),
			/after both registration and quest activation/,
		);
	}
});

test("malformed or unsafe RPC timestamps cannot produce receipts", () => {
	const { response, check } = sample(S02);
	for (const at of [
		"",
		" 117",
		"+117",
		"0117",
		"117.0",
		"1e3",
		"0x75",
		"9007199254740993",
		117.5,
		Number.MAX_SAFE_INTEGER + 1,
		NaN,
		Infinity,
	]) {
		response.createdAt = at;
		assert.throws(() => check(), /Invalid Testnet transaction timestamp/);
	}
});

test("all three pilots require a successful recent direct player-authorized transaction after registration and activation", () => {
	for (const id of [S01, S02, S03]) {
		const { check, body, response } = sample(id);
		assert.equal(check().target, id === S02 ? pool : ctx.deployed);
		assert.throws(() => sample(id, true).check());
		assert.throws(() => check({ ...ctx, active: false }));
		assert.throws(() => check({ ...ctx, registered: BigInt(100 + id) }));
		assert.throws(() =>
			check({ ...ctx, verifier: { ...ctx.verifier, since: id } }),
		);
		assert.throws(() => check({ ...ctx, ledger: id - 1 }));
		assert.throws(() => check(ctx, { ...n, contract: check().target }));
		const original = { ...body };
		body.wallet = wallet;
		assert.throws(() => check());
		Object.assign(body, original);
		body.tx = n.hash;
		assert.throws(() => check());
		Object.assign(body, original);
		response.feeBump = true;
		assert.throws(() => check());
		response.feeBump = false;
		response.status = "FAILED";
		assert.throws(() => check());
		response.status = "NOT_FOUND";
		assert.throws(() => check());
	}
});
test("S01 ties the returned address to an actual Wasm creation", () => {
	const deploy = sample(S01);
	deploy.response.returnValue = addr(pool);
	assert.throws(() => deploy.check());
	deploy.response.returnValue = addr(ctx.deployed ?? "");
	deploy.meta.changes.length = 0;
	assert.throws(() => deploy.check());
	const invocation = sample(S02);
	invocation.body.id = S01;
	assert.throws(() => invocation.check());
});
test("S02 requires a matching pool effect and S03 a later system upgrade plus both instance hashes", () => {
	const call = sample(S02);
	call.meta.events.length = 0;
	assert.throws(() => call.check());
	const upgrade = sample(S03);
	assert.throws(() => upgrade.check({ ...ctx, deployed: pool }));
	assert.throws(() => upgrade.check({ ...ctx, deployed_at: S03 }));
	assert.throws(() => upgrade.check({ ...ctx, deployed: undefined }));
	upgrade.meta.changes.pop();
	assert.throws(() => upgrade.check());
	const missing = sample(S03);
	missing.meta.events = sample(S02).meta.events;
	assert.throws(() => missing.check());
	const duplicate = sample(S03);
	duplicate.meta.events.push(...duplicate.meta.events);
	assert.throws(() => duplicate.check());
});
test("the API signs only verified facts for the currently authorized key and pinned game", async (t) => {
	const key = Keypair.random();
	const code = Uint8Array.of(7, 8, 9);
	const game = { ...n, hash: hex(hash(code)) };
	const origin = "http://127.0.0.1:3100";
	const deploy = sample(S01);
	deploy.response.createdAt = "1798463901";
	let allowed = key.publicKey();
	t.mock.method(
		server,
		"getLedgerEntries",
		async (instance: xdr.LedgerKey, wasm: xdr.LedgerKey) => ({
			entries: [
				{
					key: instance,
					val: {
						type: "contractData",
						contractData: {
							val: {
								type: "scvContractInstance",
								value: {
									executable: {
										type: "contractExecutableWasm",
										wasmHash: game.hash,
									},
								},
							},
						},
					},
				},
				{ key: wasm, val: { type: "contractCode", contractCode: { code } } },
			],
		}),
	);
	t.mock.method(server, "getTransaction", async () => deploy.response);
	t.mock.method(server, "simulateTransaction", async () => ({
		transactionData: {},
		result: {
			retval: nativeToScVal({
				active: true,
				registered: nativeToScVal(100n, { type: "u64" }),
				ledger: u32(20),
				release: u32(1),
				deployed_at: u32(0),
				verifier: { epoch: u32(1), since: u32(10), key: addr(allowed) },
			}),
		},
	}));
	const attest = attestor(game, { TESTNET_RECEIPT_SECRET: key.secret() });
	assert.ok(attest);
	assert.deepEqual((await attest(deploy.body)).proof, deploy.check());
	const app = application(origin, { pool: {} as Pool, n: game, attest });
	const submit = (payload = deploy.body) =>
		app.inject({
			method: "POST",
			url: "/api/soroban/verify",
			headers: { origin, "x-game": "1" },
			payload,
		});
	try {
		const result = await submit();
		assert.equal(result.statusCode, 200);
		const { proof, signature } = result.json();
		assert.equal(proof.at, 1798463901);
		assert.deepEqual(proof, deploy.check());
		assert.ok(
			key.verify(
				receiptMessage(contract, ctx, deploy.body.wallet, S01, proof),
				Buffer.from(signature, "hex"),
			),
		);
		assert.equal((await submit({ ...deploy.body, wallet })).statusCode, 422);
		allowed = verifier;
		assert.equal((await submit()).statusCode, 503);
		allowed = key.publicKey();
		code[0] = 6;
		assert.equal((await submit()).statusCode, 503);
	} finally {
		await app.close();
	}
});
test("verifier is opt-in, Testnet only and fails closed at the API boundary", async () => {
	assert.equal(attestor(n, {}), undefined);
	assert.throws(() =>
		attestor(n, { GAME_NETWORK: "mainnet", TESTNET_RECEIPT_SECRET: "invalid" }),
	);
	const ephemeral = Keypair.random().secret();
	assert.throws(() =>
		attestor(n, {
			CONTACT_KEY: Buffer.from(
				Keypair.fromSecret(ephemeral).rawSecretKey(),
			).toString("base64"),
			TESTNET_RECEIPT_SECRET: ephemeral,
		}),
	);
	assert.throws(() =>
		attestor(n, { AUTH_SECRET: ephemeral, TESTNET_RECEIPT_SECRET: ephemeral }),
	);
	const origin = "http://127.0.0.1:3100";
	const headers = { origin, "x-game": "1" };
	const { body } = sample(S02);
	const url = "/api/soroban/verify";
	const live = { pool: {} as Pool, n };
	const off = application(origin, live);
	const app = application(origin, {
		...live,
		attest: async () => {
			throw Error("Internal verifier failure");
		},
	});
	try {
		assert.equal(
			(await off.inject({ method: "POST", headers, url, payload: body }))
				.statusCode,
			404,
		);
		assert.equal(
			(
				await app.inject({
					method: "POST",
					headers: { origin: "https://example.invalid" },
					url,
					payload: body,
				})
			).statusCode,
			403,
		);
		for (const payload of [
			{ ...body, tx: "invalid" },
			{ ...body, id: 4 },
			{ ...body, xp: 500 },
		]) {
			assert.equal(
				(await app.inject({ method: "POST", headers, url, payload }))
					.statusCode,
				400,
			);
		}
		const result = await app.inject({
			method: "POST",
			headers,
			url,
			payload: body,
		});
		assert.equal(result.statusCode, 503);
		assert.deepEqual(result.json(), { error: "Verification unavailable" });
		assert.deepEqual((await app.inject("/api/config")).json(), {
			...n,
			contacts: false,
			soroban: true,
		});
	} finally {
		await app.close();
		await off.close();
	}
});
