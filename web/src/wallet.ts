import {
	Asset,
	BASE_FEE,
	Contract,
	Networks,
	StrKey,
	Transaction,
	WebAuth,
	nativeToScVal,
	rpc,
	type xdr,
} from "@stellar/stellar-sdk";
import varial from "@stellar/varial-sdk";
import { addr, builder, hex, pass, server, u32, verify } from "./chain.ts";
import { bytes, proofValue, type Proof } from "./soroban.ts";
import { buildTrade, checkTrade, type DexQuote } from "./dexTrade.ts";
import {
	type Action,
	actions,
	dexHashKey,
	type DexId,
	isDexQuest,
	isBlendQuest,
	type Arg,
	type Network,
	notice,
} from "./game.ts";
export { read } from "./chain.ts";
export { checkBlend, estimateBlendDebt } from "./blend.ts";
export const fields: Record<Action, string[]> = {
	request_mentor: ["Mentor"],
	answer_mentor: ["Learner", "Request", "Decision"],
	cancel_mentor: ["Mentor", "Request"],
	end_mentorship: ["Learner", "Mentor", "Request"],
	register: ["Name"],
	travel: ["Route"],
	claim_xp: ["Quest ID"],
	claim_soroban: ["Quest ID", "Transaction", "Receipt"],
	create_guild: [
		"Guild name",
		"Description",
		"Recruitment",
		"Creation fee",
		"Fee recipient",
	],
	join: ["Guild"],
	apply: ["Guild"],
	leave: ["Guild"],
	withdraw_request: ["Guild"],
	approve: ["Guild", "Admit"],
	reject: ["Guild", "Reject"],
	remove: ["Guild", "Remove"],
	change_role: ["Guild", "Member", "Moderator"],
	recruitment: ["Guild", "Recruitment", "Description"],
	offer_leadership: ["Guild", "Successor"],
	accept_leadership: ["Guild"],
};
export type Quote = {
	method: Action;
	args: Arg[];
	labels: string[];
	tx: Transaction;
	fee: string;
	inclusionFee: string;
};
export type TransactionStage =
	| "checking"
	| "simulating"
	| "approval"
	| "verifying"
	| "submitting"
	| "confirming"
	| "syncing";
export type Report = (stage: TransactionStage, hash?: string) => void;
export async function disconnect(provider?: WalletProvider) {
	await (provider ?? varial).disconnect();
}
type Extension = Pick<
	typeof varial,
	"isConnected" | "requestAccess" | "getNetwork" | "getAddress"
> & { name?: string };

export type WalletProvider = Extension & {
	name: string;
	disconnect(): Promise<void>;
	signTransaction(
		xdr: string,
		opts: { address: string; networkPassphrase: string },
	): Promise<{
		signedTxXdr: string;
		signerAddress?: string;
		error?: unknown;
	}>;
};

export type NetworkName = "Testnet" | "Mainnet";
export type WalletNetwork = NetworkName | "Other" | "Unavailable" | "Missing";

// Network selection never asks for account access, a signature or a transaction.
export async function walletNetwork(
	extension: Pick<Extension, "isConnected" | "getNetwork"> = varial,
): Promise<WalletNetwork> {
	const status = await extension.isConnected().catch(() => null);
	if (status?.isConnected === false) return "Missing";
	if (!status || status.error || !status.isConnected) return "Unavailable";
	const network = await extension.getNetwork().catch(() => null);
	if (network?.error || !network?.networkPassphrase) return "Unavailable";
	if (network.networkPassphrase === pass) return "Testnet";
	if (network.networkPassphrase === Networks.PUBLIC) return "Mainnet";
	return "Other";
}

function requireTestnet(passphrase: string, name = "Varial") {
	if (passphrase === pass) return;
	const reason =
		passphrase === Networks.PUBLIC
			? `${name} is on Mainnet.`
			: `${name} is on a different network.`;
	notice(
		name === "Varial"
			? `${reason} In Varial, choose Settings → Network → Testnet, then reconnect.`
			: `${reason} Switch to Stellar Testnet and reconnect.`,
		"Switch to Stellar Testnet",
		"wallet_network_mismatch",
	);
}

async function verifyAccount(extension: Extension, expected: string) {
	const name = extension.name ?? "Varial";
	const network = await extension.getNetwork().catch(() => null);
	if (network?.error || !network?.networkPassphrase)
		notice(
			`Couldn’t read ${name}’s network. Unlock your wallet, check the network and reconnect.`,
		);
	requireTestnet(network.networkPassphrase, name);
	const id = await extension.getAddress().catch(() => null);
	if (id?.error || !id?.address)
		notice(
			`${name} didn’t share an account. Unlock it and allow this site to access your test account, then reconnect.`,
		);
	if (id.address !== expected)
		notice(
			`The selected ${name} account changed. Select the account you approved and reconnect.`,
		);
	if (!StrKey.isValidEd25519PublicKey(expected))
		notice(
			`This account type isn’t supported. Select a Stellar account with a G address in ${name}.`,
		);
}
export async function assertWallet(a: string, provider?: WalletProvider) {
	await verifyAccount(provider ?? varial, a);
}
export async function connect(
	extension: Extension = varial,
	current = () => true,
) {
	const name = extension.name ?? "Varial";
	const status = await extension.isConnected().catch(() => null);
	if (status?.error || !status?.isConnected)
		notice(
			`${name} was not detected. Open this site in a browser with ${name} installed.`,
		);
	// Avoid requesting an address on a known wrong network. Some wallets only
	// expose their network after access, so always verify it again after approval.
	const initial = await extension.getNetwork().catch(() => null);
	if (!initial?.error && initial?.networkPassphrase)
		requireTestnet(initial.networkPassphrase, name);
	// A user can close the picker while the extension is still waking up.
	if (!current()) notice("Connection cancelled.");
	const res = await extension.requestAccess().catch(() => null);
	if (!current()) notice("Connection cancelled.");
	if (res?.error || !res?.address)
		notice(
			`Connection rejected in ${name}. Approve access to your test account to connect.`,
		);
	await verifyAccount(extension, res.address);
	return res.address;
}
export function encode(method: Action, a: string, args: Arg[]) {
	if (!Object.hasOwn(actions, method) || args.length !== actions[method].length)
		notice("Invalid game action.");
	return [
		addr(a),
		...actions[method].map((t, i) => {
			const v = args[i];
			switch (t) {
				case "proof":
					return proofValue(v as Proof);
				case "signature":
					return bytes(String(v), 64);
				case "u":
					return u32(Number(v));
				case "a":
					return addr(String(v));
				case "opt":
					return v === null ? nativeToScVal(null) : addr(String(v));
				case "path":
					return nativeToScVal(v, { type: "u32" });
				case "i":
					return nativeToScVal(BigInt(String(v)), { type: "i128" });
				default:
					return nativeToScVal(v);
			}
		}),
	];
}
function matches(
	inv: xdr.SorobanAuthorizedInvocation,
	contract: string,
	method: string,
	args: xdr.ScVal[],
) {
	const op = new Contract(contract).call(method, ...args).body;
	return (
		inv.function.type === "sorobanAuthorizedFunctionTypeContractFn" &&
		op.type === "invokeHostFunction" &&
		op.invokeHostFunctionOp.hostFunction.type ===
			"hostFunctionTypeInvokeContract" &&
		inv.function.contractFn.equals(
			op.invokeHostFunctionOp.hostFunction.invokeContract,
		)
	);
}
export function checkAuth(
	auth: xdr.SorobanAuthorizationEntry[],
	contract: string,
	method: Action,
	values: xdr.ScVal[],
	networkPassphrase: string = pass,
) {
	const root = auth[0]?.rootInvocation;
	if (
		auth.length !== 1 ||
		auth[0].credentials.type !== "sorobanCredentialsSourceAccount" ||
		!matches(root, contract, method, values)
	)
		notice("Unexpected authorization. Signing blocked.");
	const subs = root.subInvocations;
	if (
		method === "create_guild" &&
		!values[4].equals(nativeToScVal(0n, { type: "i128" }))
	) {
		if (
			subs.length !== 1 ||
			subs[0].subInvocations.length ||
			!matches(
				subs[0],
				Asset.native().contractId(networkPassphrase),
				"transfer",
				[values[0], values[5], values[4]],
			)
		)
			notice("Unexpected payment. Signing blocked.");
	} else if (subs.length) notice("Unexpected transfer. Signing blocked.");
}
const storageKey = (n: Network, a: string) =>
	`pending:testnet:${n.contract}:${a}`;

// Show SDK result codes, never a signed envelope or untrusted RPC error text.
function transactionFailure(
	title: string,
	result?: xdr.TransactionResult,
): never {
	const tx = result?.result;
	if (!tx)
		notice(
			"Testnet gave no reason. Select Refresh from Testnet to check your progress before trying again.",
			title,
		);
	const op = tx.type === "txFailed" ? tx.results[0] : undefined;
	let code: string = tx.type;
	if (op?.type === "opInner" && op.tr.type === "invokeHostFunction")
		code = op.tr.invokeHostFunctionResult.type;
	else if (op && op.type !== "opInner") code = op.type;
	let hint: string;
	switch (code) {
		case "txTooLate":
			hint = "The quote expired. Request a fresh estimate.";
			break;
		case "txTooEarly":
			hint = "Check your device clock and request a fresh estimate.";
			break;
		case "txBadSeq":
			hint =
				"Another transaction may have changed your account. Select Refresh from Testnet before trying again.";
			break;
		case "txBadAuth":
		case "txBadAuthExtra":
		case "opBadAuth":
			hint =
				"Signature check failed. Verify the account and Testnet network in your wallet.";
			break;
		case "txNoAccount":
		case "opNoAccount":
			hint = "Account not found. Check your Testnet address and funding.";
			break;
		case "txInsufficientBalance":
			hint =
				"Not enough spendable test XLM. Check your balance and minimum reserve.";
			break;
		case "txInsufficientFee":
		case "invokeHostFunctionInsufficientRefundableFee":
			hint =
				"The fee was too low. Wait a few seconds and request a fresh estimate.";
			break;
		case "txSorobanInvalid":
		case "invokeHostFunctionResourceLimitExceeded":
			hint =
				"The transaction didn’t meet Testnet’s contract limits. Request a new estimate. If this repeats, report the code below.";
			break;
		case "invokeHostFunctionEntryArchived":
			hint = "Contract storage needs restoration. Contact the administrator.";
			break;
		default:
			hint = "Refresh your game state. If this repeats, report the error code.";
	}
	notice(hint, title, code);
}

export function explainRejection(
	result: Pick<rpc.Api.SendTransactionResponse, "status" | "errorResult">,
): never {
	if (result.status === "TRY_AGAIN_LATER")
		notice(
			"Wait a few seconds, then select Refresh from Testnet to check for pending activity.",
			"Testnet couldn’t queue this transaction",
			result.status,
		);
	transactionFailure("Testnet rejected the transaction", result.errorResult);
}

// RPC can return decimal strings for ledger timestamps. A local timer alone
// cannot determine whether a signed transaction can still land.
function pastDeadline(result: rpc.Api.GetTransactionResponse, expires: number) {
	const time: unknown = result.latestLedgerCloseTime;
	if (
		typeof time !== "number" &&
		!(typeof time === "string" && /^\d{1,10}$/.test(time))
	)
		return false;
	const closed = Number(time);
	return (
		Number.isSafeInteger(expires) &&
		expires > 0 &&
		Number.isSafeInteger(closed) &&
		closed > expires
	);
}

function finish(
	key: string,
	saved: string,
	expires: number,
	result: rpc.Api.GetTransactionResponse,
	game: string,
	wallet: string,
) {
	if (result.status === "NOT_FOUND" && !pastDeadline(result, expires))
		notice(
			"Confirmation pending. Don’t sign again. Refresh from Testnet to check the latest ledger.",
			"Waiting for confirmation",
		);
	if (
		result.status !== "SUCCESS" &&
		result.status !== "FAILED" &&
		result.status !== "NOT_FOUND"
	)
		notice(
			"Refresh from Testnet before trying again.",
			"Confirmation unavailable",
		);
	// Recover only the public hash, including when a confirmation arrives
	// after reload. Never save signed envelopes or verifier signatures.
	const pending = JSON.parse(saved);
	if (
		result.status === "SUCCESS" &&
		isDexQuest(pending.exchange) &&
		localStorage.getItem(key) === saved
	)
		localStorage.setItem(
			dexHashKey(game, wallet, pending.exchange),
			pending.id,
		);
	// A second tab may have already resolved this hash and submitted a new one.
	if (localStorage.getItem(key) === saved) localStorage.removeItem(key);
	if (result.status === "NOT_FOUND")
		notice(
			"The transaction expired without a confirmation in recent history. Refresh from Testnet and check your progress before trying again.",
			"Transaction expired",
		);
	if (result.status === "FAILED")
		transactionFailure("Transaction failed on Testnet", result.resultXdr);
	return true;
}

export async function reconcile(n: Network, a: string) {
	const key = storageKey(n, a);
	const saved = localStorage.getItem(key);
	if (!saved) return;
	const { id, expires } = JSON.parse(saved);
	const result = await server.getTransaction(id);
	return finish(key, saved, expires, result, n.contract, a);
}

// Each game transaction has one Soroban operation. Cap the inclusion bid
// at 0.0002 test XLM. The SDK adds the simulated resource fee separately.
export async function testnetInclusionFee(): Promise<string> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const stats = await Promise.race([
			server.getFeeStats(),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), 1500);
			}),
		]);
		const p90 = stats?.sorobanInclusionFee.p90;
		if (typeof p90 !== "string" || !/^\d{1,20}$/.test(p90)) return BASE_FEE;
		return String(Math.min(2000, Math.max(Number(BASE_FEE), Number(p90))));
	} catch {
		return BASE_FEE;
	} finally {
		clearTimeout(timer);
	}
}

export async function prepareTrade(
	n: Network,
	a: string,
	id: DexId,
	report: Report,
	provider?: WalletProvider,
): Promise<DexQuote> {
	if (!n.soroban || !isDexQuest(id))
		return notice("Testnet verification unavailable.");
	await assertWallet(a, provider);
	if (await reconcile(n, a))
		return notice("Previous transaction confirmed. Refresh before continuing.");
	if (localStorage.getItem(dexHashKey(n.contract, a, id)))
		return notice(
			"Verify the saved transaction before starting another trade.",
		);
	const [source, fee] = await Promise.all([
		verify(n, a),
		testnetInclusionFee(),
	]);
	report("simulating");
	return buildTrade(source, fee, id);
}
export async function prepare(
	n: Network,
	a: string,
	method: Action,
	args: Arg[],
	report: Report,
	provider?: WalletProvider,
): Promise<Quote> {
	await assertWallet(a, provider);
	if (await reconcile(n, a))
		notice(
			"Previous transaction confirmed. Refresh your state before signing again.",
		);
	const values = encode(method, a, args);
	const [source, inclusionFee] = await Promise.all([
		verify(n, a),
		testnetInclusionFee(),
	]);
	const raw = builder(source, n.contract, method, values, inclusionFee);
	report("simulating");
	const sim = await server.simulateTransaction(raw);
	if (rpc.Api.isSimulationError(sim)) {
		if (
			method === "claim_xp" &&
			isBlendQuest(args[0]) &&
			sim.error.includes("Contract, #9)")
		)
			notice(
				"Visit Blend, check your Testnet v2.1 position again and confirm the required earlier quests are claimed.",
				"Blend quest couldn’t be verified",
			);
		throw Error(sim.error);
	}
	if (!sim.result || rpc.Api.isSimulationRestore(sim))
		notice("Storage restore required. Contact the administrator.");
	checkAuth(sim.result.auth, n.contract, method, values);
	const tx = rpc.assembleTransaction(raw, sim).build();
	const envelope = tx.toEnvelope();
	if (
		envelope.type !== "envelopeTypeTx" ||
		envelope.value.tx.ext.type !== "sorobanData" ||
		BigInt(tx.fee) - envelope.value.tx.ext.value.resourceFee !==
			BigInt(inclusionFee)
	)
		notice(
			"The network fee changed during simulation. Request a new estimate.",
		);
	return {
		method,
		args,
		labels: fields[method],
		tx,
		fee: tx.fee,
		inclusionFee,
	};
}
async function sign(
	tx: Transaction,
	a: string,
	provider?: WalletProvider,
	report?: Report,
) {
	await assertWallet(a, provider);
	const res = await (provider ?? varial)
		.signTransaction(tx.toXdr(), {
			networkPassphrase: pass,
			address: a,
		})
		.catch(() => null);
	if (res?.error || !res?.signedTxXdr)
		notice(`Signature rejected in ${provider?.name ?? "Varial"}.`);
	const signed = new Transaction(res.signedTxXdr, pass);
	if (
		signed.signatures.length <= tx.signatures.length ||
		hex(signed.hash()) !== hex(tx.hash()) ||
		(res.signerAddress && res.signerAddress !== a)
	)
		notice("The signed transaction changed. Submission blocked.");
	report?.("verifying");
	await assertWallet(a, provider);
	return signed;
}
export async function submit(
	n: Network,
	a: string,
	q: Quote | DexQuote,
	current: () => boolean,
	report: Report,
	provider?: WalletProvider,
) {
	const expires = Number(q.tx.timeBounds?.maxTime);
	if (!Number.isSafeInteger(expires) || Date.now() >= expires * 1000)
		notice("Nothing was sent. Request a fresh estimate.", "Quote expired");
	report("approval");
	const signed = await sign(q.tx, a, provider, report);
	if (!current()) return;
	await verify(n);
	if (q.method === "exchange") await checkTrade(q.args[0], a, q.trustline);
	if (!current()) return;
	// Wallet approval and Wasm verification can outlast the reviewed time bound.
	if (Date.now() >= expires * 1000)
		notice(
			"Nothing was sent. Request a fresh estimate and approve it in your wallet before it expires.",
			"Quote expired during approval",
		);
	const id = hex(signed.hash());
	const key = storageKey(n, a);
	if (localStorage.getItem(key))
		notice("A transaction is pending. Refresh to check its status.");
	const saved = JSON.stringify({
		id,
		expires,
		exchange: q.method === "exchange" && !q.trustline ? q.args[0] : undefined,
	});
	localStorage.setItem(key, saved);
	report("submitting");
	const sentAt = performance.now();
	const result = await server
		.sendTransaction(signed)
		.catch(() =>
			notice(
				"Submission uncertain. Refresh to check the ledger before retrying.",
				"Confirmation unavailable",
			),
		);
	if (result.status === "ERROR" || result.status === "TRY_AGAIN_LATER") {
		if (localStorage.getItem(key) === saved) localStorage.removeItem(key);
		explainRejection(result);
	}
	report("confirming", id);
	const state = await waitForConfirmation(id, current, sentAt, expires);
	if (!state) return;
	finish(key, saved, expires, state, n.contract, a);
}

export async function waitForConfirmation(
	id: string,
	current: () => boolean,
	sentAt: number,
	expires: number,
) {
	// Poll quickly for the first ledger, then about once per ledger through
	// the 90-second signing window. A stalled RPC leaves the hash pending.
	let readFailures = 0;
	let lastRequest = sentAt;
	for (let i = 0; i < 25 && current(); i++) {
		// Network round trips already count toward the interval.
		const interval = i < 7 ? Math.min(500 + i * 300, 1650) : 5000;
		const delay = interval - (performance.now() - lastRequest);
		if (delay > 0) await new Promise((done) => setTimeout(done, delay));
		if (!current()) return;
		lastRequest = performance.now();
		const state = await server.getTransaction(id).catch(() => null);
		if (!current()) return;
		if (!state) {
			if (++readFailures < 3) continue;
			notice(
				"Your transaction was submitted. Refresh from Testnet to check its status before trying again.",
				"Confirmation unavailable",
			);
		}
		readFailures = 0;
		if (state.status === "NOT_FOUND") {
			if (pastDeadline(state, expires)) return state;
			continue;
		}
		if (state.status !== "SUCCESS" && state.status !== "FAILED") break;
		return state;
	}
	if (!current()) return;
	notice(
		"Still waiting for the ledger. Don’t sign again. Refresh from Testnet to check the latest status.",
		"Waiting for confirmation",
	);
}
export async function authenticate(
	a: string,
	post: (path: string, data: object) => Promise<Record<string, string>>,
	provider?: WalletProvider,
) {
	const { challenge, serverKey } = await post("challenge", { wallet: a });
	const { tx, clientAccountID } = WebAuth.readChallengeTx(
		challenge,
		serverKey,
		pass,
		location.host,
		location.host,
	);
	if (
		clientAccountID !== a ||
		tx.operations.length !== 2 ||
		tx.operations.some((op) => op.type !== "manageData")
	)
		notice("Invalid sign-in challenge.");
	const signed = await sign(tx, a, provider);
	await post("session", { signed: signed.toXdr() });
}
