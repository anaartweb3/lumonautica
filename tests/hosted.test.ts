import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Asset, Keypair, Transaction, type rpc } from "@stellar/stellar-sdk";
import pg from "pg";
import { pass } from "../web/src/chain.ts";
import { application } from "../api/app.ts";
import { hosted as nodeHandler } from "../api/hosted.ts";
import { overHttp } from "./hosted-http.ts";
import { policy } from "../api/privacy.ts";
import { refresher } from "../api/refresh.ts";
import { database, initialize, rankings, scope } from "../api/store.ts";
import { sync } from "../api/indexer.ts";

function hosted(t: TestContext, ...settings: Parameters<typeof nodeHandler>) {
	return overHttp(t, nodeHandler(...settings));
}

const origin = "https://lumonautica.invalid";
const n = {
	contract: Asset.native().contractId(pass),
	first: 123,
	hash: "1".repeat(64),
};
const env = {
	VERCEL_ENV: "production",
	APP_ORIGIN: origin,
	GAME_NETWORK: "testnet",
	TESTNET_CONTRACT: n.contract,
	TESTNET_WASM_HASH: n.hash,
	TESTNET_FIRST_LEDGER: String(n.first),
	CRON_SECRET: randomBytes(32).toString("hex"),
};
const get = (path: string, headers?: HeadersInit) =>
	new Request(`${origin}/api/${path}`, { headers });
const post = (path: string, body: object, cookie = "", site = origin) =>
	new Request(`${origin}/api/${path}`, {
		method: "POST",
		headers: {
			origin: site,
			"content-type": "application/json",
			"x-game": "1",
			cookie,
		},
		body: JSON.stringify(body),
	});

test("hosted API exposes only a null config outside a configured Production deployment", async (t) => {
	for (const config of [
		{},
		{ ...env, VERCEL_ENV: "preview" },
		{ VERCEL_ENV: "production" },
	]) {
		const handle = hosted(t, config);
		const r = await handle(get("config"));
		assert.equal(r.status, 200);
		assert.equal(await r.json(), null);
		assert.match(r.headers.get("cache-control") ?? "", /no-store/);
		assert.equal((await handle(get("rank/players"))).status, 404);
	}
	for (const config of [
		{ ...env, GAME_NETWORK: "mainnet" },
		{ ...env, TESTNET_FIRST_LEDGER: "0" },
		env,
	]) {
		assert.equal((await hosted(t, config)(get("config"))).status, 503);
	}
});

test("hosted errors identify the failed stage without logging raw failures", async (t) => {
	const logs: unknown[][] = [];
	t.mock.method(console, "error", (...args: unknown[]) => logs.push(args));
	const badSettings = hosted(t, {
		...env,
		DATABASE_URL: "private-db-fixture",
		AUTH_SECRET: "invalid-contact-fixture",
	});
	const missingFile = hosted(t, env, async () => {
		throw Object.assign(Error("private runtime detail"), {
			code: "MODULE_NOT_FOUND",
		});
	});
	for (const handle of [badSettings, missingFile]) {
		const response = await handle(get("config"));
		assert.equal(response.status, 503);
		assert.equal(await response.text(), "");
	}
	assert.deepEqual(logs, [
		["Hosted Testnet API unavailable (contact settings)."],
		["Hosted Testnet API unavailable (missing module in function bundle)."],
	]);
});

test("hosted adapter rejects foreign origins, oversize requests and unauthorized maintenance before startup", async (t) => {
	let starts = 0;
	const boot = async () => {
		starts++;
		throw Error();
	};
	const handle = hosted(t, env, boot);
	assert.equal(
		(await handle(new Request("http://lumonautica.invalid/api/config"))).status,
		403,
	);
	assert.equal(
		(await handle(new Request("https://other.invalid/api/config"))).status,
		403,
	);
	assert.equal(
		(await handle(post("logout", {}, "", "https://other.invalid"))).status,
		403,
	);
	assert.equal(
		(
			await handle(
				new Request(`${origin}/api/session`, {
					method: "POST",
					headers: { origin },
				}),
			)
		).status,
		403,
	);
	assert.equal(
		(await handle(post("session", { signed: "x".repeat(8193) }))).status,
		413,
	);
	for (const secret of ["", "other", env.CRON_SECRET.slice(1)]) {
		assert.equal(
			(await handle(get("maintenance", { authorization: `Bearer ${secret}` })))
				.status,
			403,
		);
	}
	assert.equal(
		(
			await hosted(
				t,
				{ ...env, CRON_SECRET: undefined },
				boot,
			)(get("maintenance"))
		).status,
		403,
	);
	assert.equal((await handle(post("maintenance", {}))).status, 403);
	assert.equal(starts, 0);
});

test("pooled PostgreSQL verifies TLS and rejects insecure remote options", async () => {
	const endpoint = new URL(
		"postgresql://test@ep-demo-pooler.eu-central-1.aws.neon.tech/game",
	);
	endpoint.password = "fixture";
	const db = endpoint.href;
	for (const value of [
		db,
		`${db}?sslmode=no-verify`,
		`${db}?sslmode=verify-full&sslmode=disable`,
		`${db}?sslmode=verify-full&host=other`,
		"postgres://localhost/game",
		`${db.replace("aws.neon.tech", "invalid")}?sslmode=require`,
	]) {
		assert.throws(() => database(value, true));
	}
	const pool = database(`${db}?sslmode=require&channel_binding=require`, true);
	assert.deepEqual(pool.options.ssl, { rejectUnauthorized: true });
	assert.equal(pool.options.max, 3);
	assert.equal(pool.options.connectionString, db);
	await pool.end();
	const signer = Keypair.random();
	assert.throws(() =>
		policy(n, {
			AUTH_SECRET: signer.secret(),
			CONTACT_KEY: Buffer.from(signer.rawSecretKey()).toString("base64"),
		}),
	);
});

test("hosted rate limits apply per Vercel client on the same proxy", async (t) => {
	const refresh = async () => true;
	const pool = new pg.Pool();
	const app = application(origin, { pool, n, refresh });
	await app.ready();
	t.after(async () => {
		await app.close();
		await pool.end();
	});
	const handle = hosted(t, env, async () => ({ app, refresh }));
	const read = (ip: string) =>
		handle(get("config", { "x-vercel-forwarded-for": ip }));
	for (let i = 0; i < 90; i++)
		assert.equal((await read("192.0.2.1")).status, 200);
	assert.equal((await read("192.0.2.1")).status, 429);
	assert.equal((await read("192.0.2.2")).status, 200);
});

test("hosted routing, once-only authentication across instances, daily replay and stale journal protection", {
	skip: !process.env.ISOLATED_PG_URL,
}, async (t) => {
	const url = process.env.ISOLATED_PG_URL;
	const base = database(url ?? "");
	const pool = new pg.Pool({
		connectionString: url,
		options: "-c search_path=hosted",
	});
	const other = new pg.Pool({
		connectionString: url,
		options: "-c search_path=hosted",
	});
	const wallet = Keypair.random();
	const auth = {
		signer: Keypair.random(),
		key: randomBytes(32),
		authorize: async () => true,
		membership: async (): Promise<[number, number, number]> => [1, 1, 1],
	};
	const requests: number[][] = [];
	let current = 4500,
		oldest = 100,
		checks = 0,
		comparisons = 0;
	const source = {
		getHealth: async () => ({
			status: "healthy",
			oldestLedger: oldest,
			latestLedger: current,
		}),
		getEvents: async ({
			startLedger,
			endLedger,
		}: {
			startLedger: number;
			endLedger: number;
		}) => {
			requests.push([startLedger, endLedger]);
			return { oldestLedger: oldest, latestLedger: current, events: [] };
		},
	} as unknown as rpc.Server;
	const refresh = (p: pg.Pool) =>
		refresher(
			p,
			n,
			source,
			async () => {
				checks++;
			},
			async () => {
				comparisons++;
			},
		);
	const first = refresh(pool),
		second = refresh(other);
	let starts = 0;
	const apps: ReturnType<typeof application>[] = [];
	const make = (p: pg.Pool, run: typeof first) =>
		hosted(t, env, async () => {
			starts++;
			const app = application(origin, {
				pool: p,
				n,
				auth,
				refresh: run,
				attest: async () => {
					throw Error("offline");
				},
			});
			apps.push(app);
			await app.ready();
			return { app, refresh: run };
		});
	const a = make(pool, first),
		b = make(other, second);
	try {
		await base.query("CREATE SCHEMA hosted");
		// The Vercel SQL editor submits the whole schema as one prepared statement.
		await pool.query({
			name: "hosted-schema",
			text: await readFile(
				new URL("../api/schema.sql", import.meta.url),
				"utf8",
			),
		});
		await initialize(pool);
		const responses = await Promise.all([a(get("config")), a(get("config"))]);
		assert.equal(starts, 1);
		assert.deepEqual(await responses[0].json(), {
			...n,
			contacts: true,
			soroban: true,
		});
		assert.equal(checks, 0);
		assert.equal((await a(get("private.txt"))).status, 404);
		assert.equal((await a(post("soroban/verify", { id: 0 }))).status, 400);
		const oversized = post("session", { signed: "x".repeat(8193) });
		oversized.headers.set("transfer-encoding", "chunked");
		assert.equal((await a(oversized)).status, 413);
		const login = await a(post("challenge", { wallet: wallet.publicKey() }));
		assert.equal(login.status, 200);
		const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
		assert.match(cookie, /^__Host-lumo=/);
		const tx = new Transaction((await login.json()).challenge, pass);
		tx.sign(wallet);
		const signed = { signed: tx.toXdr() };
		const attempts = await Promise.all([
			b(post("session", signed, cookie)),
			a(post("session", signed, cookie)),
		]);
		assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 403]);
		const session = attempts.find((r) => r.ok)?.headers.get("set-cookie");
		assert.match(session ?? "", /Secure; HttpOnly; SameSite=Strict/);
		const id = session?.split(";")[0] ?? "";
		assert.notEqual(id, cookie);
		const read = () =>
			post("contacts/read", { wallet: wallet.publicKey() }, id);
		assert.equal((await b(read())).status, 200);
		await pool.query(
			"UPDATE web_sessions SET expires=now()-interval '1 second'",
		);
		assert.equal((await a(read())).status, 403);
		await Promise.all([
			a(get("rank/players?q=test&offset=0")),
			b(get("guild/1")),
			first(),
		]);
		assert.equal(checks, 1);
		assert.deepEqual(requests, [[123, 4123]]);
		const board = async () => rankings(pool, n, "players", 0, "", "");
		assert.equal((await board()).stale, true);
		const cron = () =>
			get("maintenance", { authorization: `Bearer ${env.CRON_SECRET}` });
		assert.equal((await a(cron())).status, 204);
		assert.deepEqual(requests, [
			[123, 4123],
			[4123, 4501],
		]);
		assert.equal(comparisons, 1);
		assert.equal(
			(await pool.query("SELECT count(*) FROM web_sessions")).rows[0].count,
			"0",
		);
		const result = await b(get("rank/players?offset=0"));
		assert.equal(result.status, 200);
		assert.deepEqual(await result.json(), {
			ledger: "4500",
			rows: [],
			own: null,
			stale: false,
		});
		assert.equal((await a(get("rank/players?offset=bad"))).status, 400);
		assert.equal(checks, 2);
		// Expired RPC history cannot be skipped or advance freshness.
		current = 5000;
		oldest = 4567;
		await assert.rejects(second(true), /Restore/);
		assert.equal((await board()).stale, true);
		assert.equal((await board()).ledger, "4500");
		// A crash leaves a lease, which must expire before another process runs.
		await pool.query(
			"UPDATE index_runs SET owner=gen_random_uuid(),next_run=now()+interval '1 minute' WHERE scope=$1",
			[scope(n)],
		);
		oldest = 100;
		assert.equal(await second(true), false);
		await pool.query(
			"UPDATE index_runs SET next_run=now()-interval '1 second'",
		);
		assert.equal(await second(true), true);
		assert.equal((await board()).ledger, "5000");
		// A full single ledger must not be partially committed.
		current++;
		const saturated = {
			...source,
			getEvents: async () => ({
				oldestLedger: 100,
				latestLedger: current,
				events: Array(1000).fill({}),
			}),
		} as unknown as rpc.Server;
		await assert.rejects(sync(pool, n, saturated), /exceeds/);
		assert.equal((await board()).ledger, "5000");
	} finally {
		for (const app of apps) await app.close();
		await pool.end();
		await other.end();
		await base.end();
	}
});
