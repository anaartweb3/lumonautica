import {
	Address,
	Keypair,
	StrKey,
	Transaction,
	hash,
	nativeToScVal,
	rpc,
	scValToNative,
	xdr,
} from "@stellar/stellar-sdk";
import type { FastifyInstance } from "fastify";
import {
	addr,
	hex,
	pass,
	server,
	simulateRead,
	u32,
	verify,
} from "../web/src/chain.ts";
import { proofValue, type Proof, type Receipt } from "../web/src/soroban.ts";
import {
	dexIds,
	isDexQuest,
	isSorobanQuest,
	S01,
	S02,
	S03,
} from "../web/src/game.ts";
import { checkExchange, verifyDex } from "../web/src/dex.ts";
import { pool as blendPool, checkDeployment } from "../web/src/blend.ts";
import type { Deployment } from "./store.ts";

export type Submission = { wallet: string; id: number; tx: string };
export type Context = {
	active: boolean;
	ledger: number;
	release: number;
	verifier: { key?: string; epoch: number; since: number };
	registered?: bigint;
	deployed?: string;
	deployed_at: number;
};
const zero = "0".repeat(64);
class Ineligible extends Error {}
function requireFact(ok: unknown, message: string): asserts ok {
	if (!ok) throw new Ineligible(message);
}

// Stellar RPC can return decimal text even though the SDK types createdAt as a number.
function transactionTime(value: unknown): number {
	const at =
		typeof value === "string" && /^[1-9][0-9]{0,15}$/.test(value)
			? Number(value)
			: value;
	if (typeof at !== "number" || !Number.isSafeInteger(at) || at <= 0)
		throw Error("Invalid Testnet transaction timestamp");
	return at;
}

function instanceHash(
	changes: xdr.LedgerEntryChange[],
	target: string,
	kind: "ledgerEntryCreated" | "ledgerEntryState" | "ledgerEntryUpdated",
) {
	const matches: string[] = [];
	for (const change of changes) {
		if (change.type !== kind) continue;
		const data = change.value.data;
		if (
			data.type !== "contractData" ||
			data.value.key.type !== "scvLedgerKeyContractInstance" ||
			!data.value.contract.equals(new Address(target).toScAddress()) ||
			data.value.val.type !== "scvContractInstance"
		)
			continue;
		const code = data.value.val.value.executable;
		if (code.type === "contractExecutableWasm")
			matches.push(code.wasmHash.toString());
	}
	requireFact(matches.length === 1, "Expected a direct Wasm contract change.");
	return matches[0];
}

function upgradeHash(value: xdr.ScVal) {
	requireFact(
		value.type === "scvVec" &&
			value.value?.length === 2 &&
			value.value[0].equals(xdr.ScVal.scvSymbol("Wasm")) &&
			value.value[1].type === "scvBytes",
		"Only direct Wasm upgrades qualify.",
	);
	const data = scValToNative(value.value[1]);
	requireFact(
		data instanceof Uint8Array && data.length === 32,
		"Invalid upgrade hash.",
	);
	return hex(data);
}

function checkUpgrade(meta: xdr.OperationMetaV2, target: string) {
	const updates = meta.events.filter(
		(e) =>
			e.type.name === "system" &&
			e.contractId &&
			StrKey.encodeContract(e.contractId.toXDR()) === target &&
			e.body.value.topics[0]?.equals(xdr.ScVal.scvSymbol("executable_update")),
	);
	requireFact(
		updates.length === 1 && updates[0].body.value.topics.length === 3,
		"No single system upgrade found for this contract.",
	);
	const [, old, next] = updates[0].body.value.topics;
	const before = instanceHash(meta.changes, target, "ledgerEntryState");
	const after = instanceHash(meta.changes, target, "ledgerEntryUpdated");
	requireFact(
		before !== after &&
			upgradeHash(old) === before &&
			upgradeHash(next) === after,
		"The contract must change to different Wasm in this transaction.",
	);
}

function blendEffect(meta: xdr.OperationMetaV2, wallet: string) {
	return meta.events.some((e) => {
		if (
			e.type.name !== "contract" ||
			!e.contractId ||
			StrKey.encodeContract(e.contractId.toXDR()) !== blendPool
		)
			return false;
		const { topics, data } = e.body.value;
		return (
			topics.length === 3 &&
			topics[0].type === "scvSymbol" &&
			[
				"supply",
				"supply_collateral",
				"withdraw",
				"withdraw_collateral",
				"repay",
				"borrow",
			].includes(topics[0].value.toString()) &&
			topics[1].type === "scvAddress" &&
			topics[2].equals(addr(wallet)) &&
			data.type === "scvVec" &&
			data.value?.length === 2 &&
			data.value.every((v) => v.type === "scvI128" && scValToNative(v) > 0n)
		);
	});
}

// Strict pilot subset. Only the single direct operation authorized by its
// account source qualifies. A payer, nested call or event alone is insufficient.
export function evidence(
	n: Deployment,
	request: Submission,
	ctx: Context,
	tx: rpc.Api.GetTransactionResponse,
): Proof {
	const { id, wallet } = request;
	requireFact(
		tx.status !== rpc.Api.GetTransactionStatus.NOT_FOUND,
		"Transaction not found in recent Testnet history. Check the hash or try again after confirmation.",
	);
	requireFact(
		tx.status === rpc.Api.GetTransactionStatus.SUCCESS &&
			tx.resultXdr.result.type === "txSuccess" &&
			tx.resultMetaXdr.type === "v4" &&
			tx.envelopeXdr.type === "envelopeTypeTx" &&
			!tx.feeBump,
		"Use a successful, direct Testnet transaction without a fee bump.",
	);
	const at = transactionTime(tx.createdAt);
	requireFact(
		(isSorobanQuest(id) || isDexQuest(id)) &&
			ctx.active &&
			ctx.registered != null &&
			tx.ledger >= n.first &&
			tx.ledger > ctx.verifier.since &&
			BigInt(at) > ctx.registered,
		"Use a transaction after both registration and quest activation.",
	);
	requireFact(
		tx.ledger <= ctx.ledger,
		"The game is catching up. Check this transaction again.",
	);
	const parsed = new Transaction(tx.envelopeXdr, pass);
	const ops = tx.envelopeXdr.value.tx.operations;
	const meta = tx.resultMetaXdr.value.operations;
	requireFact(
		hex(parsed.hash()) === request.tx &&
			tx.txHash === request.tx &&
			ops.length === 1 &&
			meta.length === 1 &&
			!ops[0].sourceAccount &&
			parsed.source === wallet &&
			ops[0].body.type === "invokeHostFunction",
		"Use a direct transaction from your registered wallet.",
	);
	const { hostFunction: host, auth } = ops[0].body.value;
	const source = auth.filter(
		(entry) => entry.credentials.type === "sorobanCredentialsSourceAccount",
	);
	requireFact(
		source.length === 1,
		"The player must authorize the action directly.",
	);
	const root = source[0].rootInvocation.function;
	let target: string,
		salt = zero;
	if (id === S01) {
		requireFact(
			host.type === "hostFunctionTypeCreateContractV2" &&
				root.type === "sorobanAuthorizedFunctionTypeCreateContractV2HostFn" &&
				root.value.equals(host.value),
			"Use the contract deployment hash (CreateContractV2). A Wasm upload or factory call cannot qualify.",
		);
		const { contractIdPreimage: pre, executable } = host.value;
		requireFact(
			pre.type === "contractIdPreimageFromAddress" &&
				pre.value.address.equals(new Address(wallet).toScAddress()) &&
				executable.type === "contractExecutableWasm",
			"Only a Wasm deployment authorized by this wallet qualifies.",
		);
		salt = pre.value.salt.toString();
		const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
			new xdr.HashIdPreimageContractId({
				networkId: hash(new TextEncoder().encode(pass)),
				contractIdPreimage: pre,
			}),
		);
		target = StrKey.encodeContract(hash(preimage.toXDR()));
		requireFact(
			tx.returnValue?.equals(addr(target)) &&
				instanceHash(meta[0].changes, target, "ledgerEntryCreated") ===
					executable.wasmHash.toString(),
			"The deployment result does not match the created contract.",
		);
	} else {
		requireFact(
			host.type === "hostFunctionTypeInvokeContract" &&
				root.type === "sorobanAuthorizedFunctionTypeContractFn" &&
				root.value.equals(host.value),
			"Use a direct contract invocation authorized by this wallet.",
		);
		const call = host.value;
		target = Address.fromScAddress(call.contractAddress).toString();
		if (isDexQuest(id)) {
			try {
				checkExchange(id, wallet, call, auth, tx.returnValue, meta[0].events);
			} catch {
				throw new Ineligible(
					"Use the matching in-game Testnet swap or liquidity deposit from this wallet. Transfers and other pools don’t qualify.",
				);
			}
		} else if (id === S02) {
			requireFact(
				target === blendPool &&
					call.functionName.toString() === "submit" &&
					call.args[0]?.equals(addr(wallet)) &&
					blendEffect(meta[0], wallet),
				"Use a direct Blend v2.1 Testnet submit with a confirmed supply, withdrawal, borrow or repayment from this wallet.",
			);
		} else {
			requireFact(
				id === S03 &&
					ctx.deployed === target &&
					ctx.deployed_at > 0 &&
					tx.ledger > ctx.deployed_at,
				"Claim S01 first, then use a later upgrade of that same contract.",
			);
			checkUpgrade(meta[0], target);
		}
	}
	requireFact(
		target !== n.contract,
		"Lumonautica transactions do not qualify.",
	);
	return {
		target,
		salt,
		tx: request.tx,
		ledger: tx.ledger,
		at,
		issued: ctx.ledger,
		expires: ctx.ledger + 120,
	};
}

// Matches quests/soroban.rs. Only the verifier assembles this message.
export function receiptMessage(
	game: string,
	ctx: Context,
	wallet: string,
	id: number,
	proof: Proof,
) {
	return xdr.ScVal.scvVec([
		xdr.ScVal.scvSymbol("lumo_sorb_v1"),
		nativeToScVal(hash(new TextEncoder().encode(pass))),
		addr(game),
		u32(ctx.release),
		u32(ctx.verifier.epoch),
		addr(wallet),
		u32(id),
		u32(1),
		proofValue(proof),
	]).toXDR();
}

async function verifyBlendHistory(ledger: number) {
	await checkDeployment();
	// Reject any intervening executable change, including an upgrade and rollback.
	const events = await server.getEvents({
		startLedger: ledger,
		filters: [{ type: "system", contractIds: [blendPool] }],
		limit: 1,
	});
	requireFact(
		events.oldestLedger <= ledger &&
			events.latestLedger >= ledger &&
			events.events.length === 0,
		"Blend’s code history cannot be verified for this transaction.",
	);
}

export type Attest = (request: Submission) => Promise<Receipt>;
export function attestor(n: Deployment, env = process.env): Attest | undefined {
	const secret = env.TESTNET_RECEIPT_SECRET;
	if (!secret) return;
	if (
		secret === env.AUTH_SECRET ||
		secret === env.CONTACT_KEY ||
		(env.GAME_NETWORK && env.GAME_NETWORK !== "testnet")
	)
		throw Error("Use a separate Testnet verifier");
	if (!StrKey.isValidEd25519SecretSeed(secret))
		throw Error("Invalid Testnet verifier configuration");
	const signer = Keypair.fromSecret(secret);
	if (
		env.CONTACT_KEY &&
		Buffer.from(env.CONTACT_KEY, "base64").equals(signer.rawSecretKey())
	)
		throw Error("Use a separate Testnet verifier");
	return async (request) => {
		const { wallet, id, tx } = request;
		requireFact(
			StrKey.isValidEd25519PublicKey(wallet) && wallet !== signer.publicKey(),
			"Use a registered Testnet player wallet.",
		);
		await verify(n);
		const [context, transaction] = await Promise.all([
			simulateRead(n.contract, "proof_context", [
				addr(wallet),
			]) as Promise<Context>,
			server.getTransaction(tx),
		]);
		if (!context.active || context.verifier.key !== signer.publicKey())
			throw Error("Verifier unavailable");
		const proof = evidence(n, request, context, transaction);
		if (id === S02) await verifyBlendHistory(proof.ledger);
		if (isDexQuest(id)) {
			const { contracts, latestLedger } = await verifyDex(id, proof.ledger);
			// Require uninterrupted code history through the snapshot. Include
			// both the Aquarius tag owner and the contracts using its code.
			const history = await server.getEvents({
				startLedger: proof.ledger,
				filters: [{ type: "system", contractIds: contracts }],
				limit: 1,
			});
			requireFact(
				latestLedger >= proof.ledger &&
					history.oldestLedger <= proof.ledger &&
					history.latestLedger >= latestLedger &&
					history.events.length === 0,
				"Couldn’t confirm the pool’s code history for this transaction.",
			);
		}
		return {
			proof,
			signature: hex(
				signer.sign(receiptMessage(n.contract, context, wallet, id, proof)),
			),
		};
	};
}

export function verificationRoute(app: FastifyInstance, attest: Attest) {
	let inFlight = 0;
	app.post<{ Body: Submission }>(
		"/api/soroban/verify",
		{
			schema: {
				body: {
					type: "object",
					additionalProperties: false,
					required: ["wallet", "id", "tx"],
					properties: {
						wallet: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
						tx: { type: "string", pattern: "^[a-f0-9]{64}$" },
						id: { type: "integer", enum: [S01, S02, S03, ...dexIds] },
					},
				},
			},
		},
		async (req, reply) => {
			if (inFlight >= 4) return reply.code(429).send();
			inFlight++;
			try {
				return await attest(req.body);
			} catch (error) {
				if (error instanceof Ineligible)
					return reply.code(422).send({ error: error.message });
				return reply.code(503).send({ error: "Verification unavailable" });
			} finally {
				inFlight--;
			}
		},
	);
}
