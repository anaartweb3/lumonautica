import { test } from "node:test";
import assert from "node:assert/strict";
import { Networks, StrKey, xdr } from "@stellar/stellar-sdk";
import { connect, explainRejection, walletNetwork } from "../web/src/wallet.ts";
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
		/Mainnet.*Settings → Network → Testnet/,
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
		/Mainnet/,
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
