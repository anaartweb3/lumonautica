import {
	Asset,
	Contract,
	StrKey,
	Transaction,
	WebAuth,
	nativeToScVal,
	rpc,
	type xdr,
} from "@stellar/stellar-sdk";
import varial from "@stellar/varial-sdk";
const { getAddress, getNetwork, isConnected, requestAccess, signTransaction } =
	varial;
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
export async function assertWallet(a: string) {
	const [id, network] = await Promise.all([getAddress(), getNetwork()]);
	if (
		id.error ||
		network.error ||
		id.address !== a ||
		network.networkPassphrase !== pass ||
		!StrKey.isValidEd25519PublicKey(a)
	)
		notice("Select your connected account on Stellar Testnet in Varial.");
}
export async function connect() {
	if (!(await isConnected()).isConnected)
		notice(
			"Varial was not detected. Open this site in a desktop browser with the Varial extension.",
		);
	const res = await requestAccess();
	if (res.error || !res.address) notice("Connection rejected in Varial.");
	await assertWallet(res.address);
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
	const res = await signTransaction(tx.toXdr(), {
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
