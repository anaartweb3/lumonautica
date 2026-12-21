import {
	Asset,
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
import {
	type Action,
	actions,
	type Arg,
	type Network,
	notice,
} from "./game.ts";
export { read } from "./chain.ts";
const fields: Record<Action, string[]> = {
	register: ["Name"],
	travel: ["Route"],
	claim_xp: ["Quest ID"],
	create_guild: [
		"Name",
		"Description",
		"Open enrollment",
		"Fee in stroops",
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
	recruitment: ["Guild", "Open enrollment", "Description"],
	offer_leadership: ["Guild", "Successor"],
	accept_leadership: ["Guild"],
};
export type Quote = {
	method: Action;
	args: Arg[];
	labels: string[];
	tx: Transaction;
	fee: string;
};
export async function disconnect() {
	await varial.disconnect();
}
type Extension = Pick<
	typeof varial,
	"isConnected" | "requestAccess" | "getNetwork" | "getAddress"
>;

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

function requireTestnet(passphrase: string) {
	if (passphrase === pass) return;
	const reason =
		passphrase === Networks.PUBLIC
			? "Varial is on Mainnet."
			: "Varial is on a different network.";
	notice(
		`${reason} In Varial, choose Settings → Network → Testnet, then reconnect.`,
	);
}

async function verifyAccount(extension: Extension, expected: string) {
	const network = await extension.getNetwork().catch(() => null);
	if (network?.error || !network?.networkPassphrase)
		notice(
			"Couldn’t read Varial’s network. Unlock the extension, check Settings → Network and reconnect.",
		);
	requireTestnet(network.networkPassphrase);
	const id = await extension.getAddress().catch(() => null);
	if (id?.error || !id?.address)
		notice(
			"Varial didn’t share an account. Unlock it and allow this site to access your test account, then reconnect.",
		);
	if (id.address !== expected)
		notice(
			"The selected Varial account changed. Select the account you approved and reconnect.",
		);
	if (!StrKey.isValidEd25519PublicKey(expected))
		notice(
			"This account type isn’t supported. Select a Stellar account with a G address in Varial.",
		);
}
export async function assertWallet(a: string) {
	await verifyAccount(varial, a);
}
export async function connect(extension: Extension = varial) {
	const status = await extension.isConnected().catch(() => null);
	if (status?.error || !status?.isConnected)
		notice(
			"Varial was not detected. Open this site in a desktop browser with the Varial extension.",
		);
	// Avoid requesting an address on a known wrong network. Some wallets only
	// expose their network after access, so always verify it again after approval.
	const initial = await extension.getNetwork().catch(() => null);
	if (!initial?.error && initial?.networkPassphrase)
		requireTestnet(initial.networkPassphrase);
	const res = await extension.requestAccess().catch(() => null);
	if (res?.error || !res?.address)
		notice(
			"Connection rejected in Varial. Approve access to your test account to connect.",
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
export async function reconcile(n: Network, a: string) {
	const key = storageKey(n, a);
	const saved = localStorage.getItem(key);
	if (!saved) return;
	const { id, expires } = JSON.parse(saved);
	const result = await server.getTransaction(id);
	if (result.status === "NOT_FOUND") {
		if (result.latestLedgerCloseTime <= expires)
			notice(
				"Confirmation pending. Refresh to check the ledger before retrying.",
			);
		localStorage.removeItem(key);
		notice(
			"Transaction expired or history unavailable. Refresh to verify your game state.",
		);
	}
	localStorage.removeItem(key);
	if (result.status === "FAILED")
		notice("Transaction failed on Testnet. No game progress was applied.");
	return true;
}
export async function prepare(
	n: Network,
	a: string,
	method: Action,
	args: Arg[],
): Promise<Quote> {
	await assertWallet(a);
	if (await reconcile(n, a))
		notice(
			"Previous transaction confirmed. Refresh your state before signing again.",
		);
	await verify(n);
	const values = encode(method, a, args);
	const raw = builder(await server.getAccount(a), n.contract, method, values);
	const sim = await server.simulateTransaction(raw);
	if (rpc.Api.isSimulationError(sim)) throw Error(sim.error);
	if (!sim.result || rpc.Api.isSimulationRestore(sim))
		notice("Storage restore required. Contact the administrator.");
	checkAuth(sim.result.auth, n.contract, method, values);
	const tx = rpc.assembleTransaction(raw, sim).build();
	return { method, args, labels: fields[method], tx, fee: tx.fee };
}
async function sign(tx: Transaction, a: string) {
	await assertWallet(a);
	const res = await varial.signTransaction(tx.toXdr(), {
		networkPassphrase: pass,
		address: a,
	});
	if (res.error || !res.signedTxXdr) notice("Signature rejected in Varial.");
	const signed = new Transaction(res.signedTxXdr, pass);
	if (
		hex(signed.hash()) !== hex(tx.hash()) ||
		(res.signerAddress && res.signerAddress !== a)
	)
		notice("The signed transaction changed. Submission blocked.");
	await assertWallet(a);
	return signed;
}
export async function submit(
	n: Network,
	a: string,
	q: Quote,
	current: () => boolean,
	say: (msg: string) => void,
) {
	const expires = Number(q.tx.timeBounds?.maxTime);
	if (Date.now() >= expires * 1000)
		notice("Quote expired. Review a new estimate.");
	say("Waiting for Varial…");
	const signed = await sign(q.tx, a);
	if (!current()) return;
	await verify(n);
	if (!current()) return;
	const id = hex(signed.hash());
	const key = storageKey(n, a);
	if (localStorage.getItem(key))
		notice("A transaction is pending. Refresh to check its status.");
	localStorage.setItem(key, JSON.stringify({ id, expires }));
	say("Pending ledger confirmation…");
	const result = await server
		.sendTransaction(signed)
		.catch(() =>
			notice(
				"Submission uncertain. Refresh to check the ledger before retrying.",
			),
		);
	if (result.status === "ERROR" || result.status === "TRY_AGAIN_LATER") {
		localStorage.removeItem(key);
		notice("Transaction rejected by Testnet. Refresh and retry.");
	}
	for (let i = 0; i < 20 && current(); i++) {
		await new Promise((done) => setTimeout(done, 1500));
		const state = await server.getTransaction(id);
		if (state.status !== "NOT_FOUND") {
			localStorage.removeItem(key);
			if (state.status !== "SUCCESS")
				notice("Transaction failed on Testnet. No game progress was applied.");
			return;
		}
	}
	notice("Still pending. Refresh to reconcile before retrying.");
}
export async function authenticate(
	a: string,
	post: (path: string, data: object) => Promise<Record<string, string>>,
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
	const signed = await sign(tx, a);
	await post("session", { signed: signed.toXdr() });
}
