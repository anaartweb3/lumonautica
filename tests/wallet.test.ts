import { test } from "node:test";
import assert from "node:assert/strict";
import {
	Asset,
	Keypair,
	Networks,
	StrKey,
	hash,
	xdr,
} from "@stellar/stellar-sdk";
import {
	connect,
	explainRejection,
	testnetInclusionFee,
	waitForConfirmation,
	walletNetwork,
} from "../web/src/wallet.ts";
import { hex, server, verify } from "../web/src/chain.ts";
import { problem } from "../web/src/game.ts";

test("Testnet rejections include actionable, safe transaction or operation codes", () => {
	function rejection(result?: xdr.TransactionResultResult) {
		const errorResult =
			result &&
			new xdr.TransactionResult({
				feeCharged: 0n,
				result,
				ext: xdr.TransactionResultExt.v0(),
			});
		try {
			explainRejection({ status: "ERROR", errorResult });
		} catch (err) {
			return problem(err, "fallback");
		}
	}
	const tx = xdr.TransactionResultResult;
	for (const [result, hint] of [
		[tx.txTooLate(), /expired/],
		[tx.txBadSeq(), /Refresh from Testnet/],
		[tx.txBadAuth(), /Varial/],
		[tx.txInsufficientBalance(), /balance/],
		[tx.txInsufficientFee(), /fee/],
		[tx.txNoAccount(), /funding/],
		[tx.txSorobanInvalid(), /estimate/],
	] as const) {
		const failure = rejection(result);
		assert.equal(failure.title, "Testnet rejected the transaction");
		assert.equal(failure.code, result.type);
		assert.match(failure.detail, hint);
	}
	const inner =
		xdr.InvokeHostFunctionResult.invokeHostFunctionInsufficientRefundableFee();
	const op = xdr.OperationResult.opInner(
		xdr.OperationResultTr.invokeHostFunction(inner),
	);
	assert.equal(rejection(tx.txFailed([op])).code, inner.type);
	assert.match(rejection().detail, /no reason/);
	assert.throws(
		() => explainRejection({ status: "TRY_AGAIN_LATER" }),
		(err) => {
			const failure = problem(err, "fallback");
			assert.equal(failure.code, "TRY_AGAIN_LATER");
			assert.match(failure.detail, /Wait/);
			return true;
		},
	);
	assert.doesNotMatch(
		problem(Error("private diagnostic"), "Error").detail,
		/private diagnostic/,
	);
});

const address = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(1));
test("one ledger read binds the source, live executable and approved bytes", async (t) => {
	const bytes = new Uint8Array([0, 97, 115, 109]);
	const network = {
		contract: Asset.native().contractId(Networks.TESTNET),
		hash: hex(hash(bytes)),
	};
	let code = bytes;
	let executable = xdr.ContractExecutable.contractExecutableWasm(network.hash);
	let accountId = Keypair.fromPublicKey(address).xdrPublicKey();
	let omit = "";
	const reads = t.mock.method(
		server,
		"getLedgerEntries",
		async (...keys: xdr.LedgerKey[]) => ({
			// Ledger entries are not guaranteed to arrive in request order.
			entries: keys
				.reverse()
				.filter((key) => key.type !== omit)
				.map((key) => ({
					key,
					val: {
						type: key.type,
						account: { accountId, seqNum: 42n },
						contractData: {
							val: { type: "scvContractInstance", value: { executable } },
						},
						contractCode: { code },
					},
				})),
		}),
	);
	assert.equal((await verify(network, address)).sequenceNumber(), "42");
	assert.equal(reads.mock.callCount(), 1);
	assert.equal(reads.mock.calls[0].arguments.length, 3);
	await verify(network);
	assert.equal(reads.mock.calls[1].arguments.length, 2);
	accountId = Keypair.random().xdrPublicKey();
	await assert.rejects(verify(network, address), /Account not found/);
	omit = "account";
	await assert.rejects(verify(network, address), /Account not found/);
	omit = "contractData";
	await assert.rejects(verify(network), /Deployment changed/);
	omit = "contractCode";
	await assert.rejects(verify(network), /Deployment changed/);
	omit = "";
	code = new Uint8Array([1]);
	await assert.rejects(verify(network), /Deployment changed/);
	code = bytes;
	executable = xdr.ContractExecutable.contractExecutableWasm("f".repeat(64));
	await assert.rejects(verify(network), /Deployment changed/);
});

test("Testnet quotes use Soroban p90 with a 2,000 stroop ceiling and a bounded fallback", async (t) => {
	let p90: unknown;
	t.mock.method(server, "getFeeStats", async () => {
		if (p90 === "offline") throw Error("offline");
		if (p90 === "stalled") return new Promise(() => {});
		return { sorobanInclusionFee: { p90 }, inclusionFee: { p90: "1700" } };
	});
	for (const [value, expected] of [
		["1000", "1000"],
		["1", "100"],
		["0", "100"],
		["2000", "2000"],
		["999999999999", "2000"],
		["-1", "100"],
		[null, "100"],
		["1e6", "100"],
		["offline", "100"],
	]) {
		p90 = value;
		assert.equal(await testnetInclusionFee(), expected);
	}
	p90 = "stalled";
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const quote = testnetInclusionFee();
	t.mock.timers.tick(1500);
	assert.equal(await quote, "100");
});

test("confirmation checks early, retries only reads and stops when the session changes", async (t) => {
	const delays: number[] = [];
	let now = 0;
	t.mock.method(performance, "now", () => now);
	t.mock.method(globalThis, "setTimeout", (done: () => void, delay: number) => {
		delays.push(delay);
		now += delay;
		queueMicrotask(done);
	});
	const send = t.mock.method(server, "sendTransaction", () => {
		throw Error("Unexpected submission");
	});
	const outcomes = ["NOT_FOUND", "interrupted", "SUCCESS", "FAILED"];
	const read = t.mock.method(server, "getTransaction", async (id: string) => {
		assert.equal(id, "pending");
		now += 200;
		const status = outcomes.shift() ?? "NOT_FOUND";
		if (status === "interrupted") throw Error("RPC offline");
		return { status };
	});
	const check = (sent = now) =>
		waitForConfirmation("pending", () => true, sent, 100);
	assert.equal((await check())?.status, "SUCCESS");
	assert.deepEqual(delays, [500, 600, 900]);
	// A slow submission response already covered the first polling interval.
	assert.equal((await check(now - 750))?.status, "FAILED");
	assert.equal(delays.length, 3);
	let active = true;
	const cancelled = waitForConfirmation("pending", () => active, now, 100);
	active = false;
	assert.equal(await cancelled, undefined);
	assert.equal(read.mock.callCount(), 4);
	outcomes.push("interrupted", "interrupted", "interrupted");
	await assert.rejects(check(), { title: "Confirmation unavailable" });
	assert.equal(read.mock.callCount(), 7);
	await assert.rejects(check(), { title: "Waiting for confirmation" });
	assert.equal(read.mock.callCount(), 32);
	const start = now;
	outcomes.push(...Array(21).fill("NOT_FOUND"), "SUCCESS");
	assert.equal((await check())?.status, "SUCCESS");
	assert.ok(now - start > 75000);
	const times = ["99", "100", "101"];
	read.mock.mockImplementation(async () => ({
		status: "NOT_FOUND",
		latestLedgerCloseTime: times.shift(),
	}));
	assert.equal((await check())?.status, "NOT_FOUND");
	assert.equal(times.length, 0);
	assert.equal(send.mock.callCount(), 0);
});

const testnet = { network: "TESTNET", networkPassphrase: Networks.TESTNET };
const mainnet = { network: "PUBLIC", networkPassphrase: Networks.PUBLIC };
function fixture() {
	return {
		isConnected: async () => ({ isConnected: true }),
		getNetwork: async () => testnet,
		requestAccess: async () => ({ address }),
		getAddress: async () => ({ address }),
	};
}
test("the network selector only reads the network and verifies the passphrase", async () => {
	const isConnected = async () => ({ isConnected: true });
	for (const [network, expected] of [
		[{ ...testnet, network: "PUBLIC" }, "Testnet"],
		[{ ...mainnet, network: "TESTNET" }, "Mainnet"],
		[{ ...testnet, networkPassphrase: Networks.FUTURENET }, "Other"],
		[{ ...testnet, networkPassphrase: "" }, "Unavailable"],
	] as const) {
		assert.equal(
			await walletNetwork({ isConnected, getNetwork: async () => network }),
			expected,
		);
	}
	const getNetwork = async () => {
		throw Error("extension unavailable");
	};
	assert.equal(await walletNetwork({ isConnected, getNetwork }), "Unavailable");
	assert.equal(
		await walletNetwork({
			isConnected: async () => ({ isConnected: false }),
			getNetwork,
		}),
		"Missing",
	);
});

test("Testnet preview needs only the public account and network, even if network access requires approval", async () => {
	assert.equal(await connect(fixture()), address);
	let approved = false;
	assert.equal(
		await connect({
			...fixture(),
			getNetwork: async () =>
				approved ? testnet : { network: "", networkPassphrase: "" },
			requestAccess: async () => {
				approved = true;
				return { address };
			},
		}),
		address,
	);
});

test("Mainnet is identified before asking for access and the network name is never trusted", async () => {
	let prompts = 0;
	const requestAccess = async () => {
		prompts++;
		return { address };
	};
	await assert.rejects(
		connect({
			...fixture(),
			requestAccess,
			getNetwork: async () => ({ ...mainnet, network: "TESTNET" }),
		}),
		(err: unknown) => {
			const issue = problem(err, "fallback");
			assert.equal(issue.code, "wallet_network_mismatch");
			assert.match(issue.detail, /Mainnet.*Settings → Network → Testnet/);
			return true;
		},
	);
	await assert.rejects(
		connect({
			...fixture(),
			requestAccess,
			getNetwork: async () => ({
				...testnet,
				networkPassphrase: Networks.FUTURENET,
			}),
		}),
		/different network/,
	);
	assert.equal(prompts, 0);
});

test("network changes during approval and unreadable networks fail closed", async () => {
	let calls = 0;
	await assert.rejects(
		connect({
			...fixture(),
			getNetwork: async () => (calls++ === 0 ? testnet : mainnet),
		}),
		(err: unknown) =>
			problem(err, "fallback").code === "wallet_network_mismatch",
	);
	await assert.rejects(
		connect({
			...fixture(),
			getNetwork: async () => {
				throw Error("extension unavailable");
			},
		}),
		/read Varial’s network/,
	);
	await assert.rejects(
		connect({
			...fixture(),
			getNetwork: async () => ({ ...testnet, networkPassphrase: "" }),
		}),
		/read Varial’s network/,
	);
});

test("connection errors distinguish permissions, account changes and unsupported addresses", async () => {
	await assert.rejects(
		connect({
			...fixture(),
			isConnected: async () => ({ isConnected: false }),
		}),
		/not detected/,
	);
	await assert.rejects(
		connect({ ...fixture(), requestAccess: async () => ({ address: "" }) }),
		/rejected/,
	);
	await assert.rejects(
		connect({ ...fixture(), getAddress: async () => ({ address: "" }) }),
		/share an account/,
	);
	await assert.rejects(
		connect({
			...fixture(),
			getAddress: async () => ({
				address: StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(2)),
			}),
		}),
		/account changed/,
	);
	const invalid = async () => ({ address: "invalid" });
	await assert.rejects(
		connect({ ...fixture(), getAddress: invalid, requestAccess: invalid }),
		/G address/,
	);
});
