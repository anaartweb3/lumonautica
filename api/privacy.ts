import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
} from "node:crypto";
import {
	Account,
	Keypair,
	StrKey,
	Transaction,
	WebAuth,
	rpc,
	scValToNative,
} from "@stellar/stellar-sdk";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { addr, builder, hex, pass, server, verify } from "../web/src/chain.ts";
import { scope, type Deployment } from "./store.ts";
export type Memberships = [number, number, number];
type Contact = {
	discord: string;
	telegram: string;
	share: boolean;
	guild: number;
	generation: number;
};
export type Privacy = {
	signer: Keypair;
	key: Buffer;
	authorize: (a: string) => Promise<boolean>;
	membership: (a: string, b: string) => Promise<Memberships>;
};
export function policy(n: Deployment, env = process.env): Privacy | undefined {
	if (!env.AUTH_SECRET && !env.CONTACT_KEY) return;
	const signer = Keypair.fromSecret(env.AUTH_SECRET ?? "");
	const key = Buffer.from(env.CONTACT_KEY ?? "", "base64");
	if (
		key.length !== 32 ||
		key.equals(signer.rawSecretKey()) ||
		key.toString("base64") !== env.CONTACT_KEY
	)
		throw Error("Invalid private storage key");
	return {
		key,
		signer,
		authorize: async (a) => {
			const account = await server.getAccountEntry(a);
			const [weight, , medium] = account.thresholds.value;
			return weight > 0 && weight >= medium;
		},
		membership: async (a, b) => {
			await verify(n);
			const latest = await server.getLatestLedger();
			const result = await server.simulateTransaction(
				builder(new Account(a, "0"), n.contract, "memberships", [
					addr(a),
					addr(b),
				]),
			);
			if (
				!rpc.Api.isSimulationSuccess(result) ||
				!result.result ||
				result.latestLedger < latest.sequence ||
				rpc.Api.isSimulationRestore(result)
			)
				throw Error();
			const [left, right, generation, at] = scValToNative(result.result.retval);
			if (
				![left, right, generation].every(Number.isSafeInteger) ||
				!Number.isFinite(Number(at)) ||
				Math.abs(Date.now() - 1000 * Number(at)) > 20000
			)
				throw Error();
			return [left, right, generation];
		},
	};
}
function seal(key: Buffer, aad: string, data: Contact) {
	const nonce = randomBytes(12),
		cipher = createCipheriv("aes-256-gcm", key, nonce);
	cipher.setAAD(Buffer.from(aad));
	const body = Buffer.concat([
		cipher.update(JSON.stringify(data)),
		cipher.final(),
	]);
	return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}
function open(key: Buffer, aad: string, box: Buffer): Contact {
	const cipher = createDecipheriv("aes-256-gcm", key, box.subarray(0, 12));
	cipher.setAuthTag(box.subarray(12, 28));
	cipher.setAAD(Buffer.from(aad));
	return JSON.parse(
		Buffer.concat([cipher.update(box.subarray(28)), cipher.final()]).toString(),
	);
}
const walletSchema = {
	type: "object",
	additionalProperties: false,
	required: ["wallet"],
	properties: { wallet: { type: "string", pattern: "^G[A-Z2-7]{55}$" } },
};
const signedSchema = {
	type: "object",
	additionalProperties: false,
	required: ["signed"],
	properties: { signed: { type: "string", maxLength: 4096 } },
};
const handle = { type: "string", maxLength: 40, pattern: "^[@a-zA-Z0-9._-]*$" };
const membershipNumber = { type: "integer", minimum: 0, maximum: 4294967295 };
const contactSchema = {
	type: "object",
	additionalProperties: false,
	required: ["wallet", "guild", "generation", "telegram", "discord", "share"],
	properties: {
		...walletSchema.properties,
		guild: membershipNumber,
		generation: membershipNumber,
		telegram: handle,
		discord: handle,
		share: { type: "boolean" },
	},
};
function deny(): never {
	throw Object.assign(Error(), { statusCode: 403 });
}
export function privateRoutes(
	app: FastifyInstance,
	pool: Pool,
	n: Deployment,
	auth: Privacy,
	origin: string,
) {
	const key = scope(n),
		domain = new URL(origin).host;
	// Requests can land on different function instances. Never store the cookie itself.
	const realm = [key, n.hash, origin, auth.signer.publicKey()].join("|");
	const token = () => randomBytes(32).toString("base64url");
	const digest = (id: string) => createHash("sha256").update(id).digest();
	const cookie = (req: FastifyRequest) =>
		req.headers.cookie?.match(
			/(?:^|; )__Host-lumo=([A-Za-z0-9_-]{43})(?:;|$)/,
		)?.[1] ?? "";
	const set = (value: string, seconds: number) =>
		`__Host-lumo=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
	async function viewer(req: FastifyRequest): Promise<string> {
		const id = cookie(req);
		if (!id) deny();
		const result = await pool.query(
			"SELECT wallet FROM web_sessions WHERE scope=$1 AND token_hash=$2 AND challenge IS NULL AND expires>now()",
			[realm, digest(id)],
		);
		return result.rows[0]?.wallet ?? deny();
	}
	async function revoke(req: FastifyRequest) {
		const id = cookie(req);
		if (id)
			await pool.query(
				"DELETE FROM web_sessions WHERE scope=$1 AND token_hash=$2",
				[realm, digest(id)],
			);
	}
	app.post<{ Body: { wallet: string } }>(
		"/api/challenge",
		{ schema: { body: walletSchema } },
		async (req, reply) => {
			const a = req.body.wallet;
			if (!StrKey.isValidEd25519PublicKey(a) || a === auth.signer.publicKey())
				deny();
			await revoke(req);
			await pool.query("DELETE FROM web_sessions WHERE expires<=now()");
			const challenge = WebAuth.buildChallengeTx(
				auth.signer,
				a,
				domain,
				90,
				pass,
				domain,
			);
			const k = token();
			const inserted = await pool.query(
				`INSERT INTO web_sessions(scope,token_hash,wallet,challenge,expires)
				 SELECT $1,$2,$3,$4,now()+interval '90 seconds'
				 WHERE (SELECT count(*) FROM web_sessions WHERE scope=$1)<5000`,
				[realm, digest(k), a, hex(new Transaction(challenge, pass).hash())],
			);
			if (!inserted.rowCount) deny();
			reply.header("Set-Cookie", set(k, 90));
			return { challenge, serverKey: auth.signer.publicKey() };
		},
	);
	app.post<{ Body: { signed: string } }>(
		"/api/session",
		{ schema: { body: signedSchema } },
		async (req, reply) => {
			const id = cookie(req);
			if (!id) deny();
			// Atomic consumption also prevents concurrent redemption across instances.
			const prior = (
				await pool.query(
					`DELETE FROM web_sessions WHERE scope=$1 AND token_hash=$2
				 AND challenge IS NOT NULL AND expires>now() RETURNING wallet,challenge,expires`,
					[realm, digest(id)],
				)
			).rows[0];
			if (!prior) deny();
			try {
				const signed = req.body.signed;
				const { tx, clientAccountID } = WebAuth.readChallengeTx(
					signed,
					auth.signer.publicKey(),
					pass,
					domain,
					domain,
				);
				if (
					clientAccountID !== prior.wallet ||
					hex(tx.hash()) !== prior.challenge
				)
					deny();
				const signers = WebAuth.verifyChallengeTxSigners(
					signed,
					auth.signer.publicKey(),
					pass,
					[prior.wallet],
					domain,
					domain,
				);
				if (
					!signers.includes(prior.wallet) ||
					!(await auth.authorize(prior.wallet))
				)
					deny();
			} catch {
				deny();
			}
			const k = token();
			const inserted = await pool.query(
				`INSERT INTO web_sessions(scope,token_hash,wallet,expires)
				 SELECT $1,$2,$3,now()+interval '5 minutes' WHERE $4::timestamptz>now()`,
				[realm, digest(k), prior.wallet, prior.expires],
			);
			if (!inserted.rowCount) deny();
			reply.header("Set-Cookie", set(k, 300));
			return { ok: true };
		},
	);
	app.post("/api/logout", async (req, reply) => {
		await revoke(req);
		reply.header("Set-Cookie", set("", 0));
		return { ok: true };
	});
	app.post<{ Body: { wallet: string } }>(
		"/api/contacts/read",
		{ schema: { body: walletSchema } },
		async (req) => {
			const a = await viewer(req),
				b = req.body.wallet;
			if (!StrKey.isValidEd25519PublicKey(b)) deny();
			const [left, right, generation] = await auth.membership(a, b);
			if (a !== b && (!right || left !== right)) deny();
			const result = await pool.query(
				"SELECT box FROM contacts WHERE scope=$1 AND wallet=$2",
				[key, b],
			);
			const row = result.rows[0];
			if (!row) {
				if (a !== b) deny();
				return { telegram: "", discord: "", share: false };
			}
			const c = open(auth.key, key + b, row.box);
			const share =
				!!right && c.share && c.guild === right && c.generation === generation;
			if (a !== b && !share) deny();
			if ((await viewer(req)) !== a) deny();
			return { telegram: c.telegram, discord: c.discord, share };
		},
	);
	app.post<{ Body: Contact & { wallet: string } }>(
		"/api/contacts/save",
		{ schema: { body: contactSchema } },
		async (req) => {
			const a = await viewer(req),
				body = req.body;
			// A second tab may have signed in with another wallet.
			if (body.wallet !== a) deny();
			if (!body.telegram && !body.discord) {
				await pool.query("DELETE FROM contacts WHERE scope=$1 AND wallet=$2", [
					key,
					a,
				]);
			} else {
				const [, guild, generation] = await auth.membership(a, a);
				// Bind opt-in to the exact membership the player reviewed.
				if (
					(body.share &&
						(!guild ||
							body.guild !== guild ||
							body.generation !== generation)) ||
					(await viewer(req)) !== a
				)
					deny();
				const box = seal(auth.key, key + a, {
					telegram: body.telegram,
					discord: body.discord,
					share: body.share,
					guild,
					generation,
				});
				await pool.query(
					"INSERT INTO contacts VALUES($1,$2,$3) ON CONFLICT(scope,wallet) DO UPDATE SET box=excluded.box",
					[key, a, box],
				);
			}
			return { ok: true };
		},
	);
}
