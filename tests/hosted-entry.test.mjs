import assert from "node:assert/strict";
import { test } from "node:test";
import { Asset, Networks } from "@stellar/stellar-sdk";
import { application } from "../target/hosted/api/app.js";
import { hosted } from "../target/hosted/api/hosted.js";
import entry from "../web/api/game.js";
import { overHttp } from "./hosted-http.ts";

const origin = "https://lumonautica.invalid";

test("compiled Vercel Node entry serves a visitor config without runtime settings", async (t) => {
	delete process.env.VERCEL_ENV;
	assert.equal(entry.length, 2);
	const response = await overHttp(
		t,
		entry,
	)(new Request(`${origin}/api/config`));
	assert.equal(response.status, 200);
	assert.equal(await response.json(), null);
	assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});

test("production config uses the native HTTP router and never loads Fastify test injection", async (t) => {
	const n = {
		contract: Asset.native().contractId(Networks.TESTNET),
		hash: "1".repeat(64),
		first: 123,
	};
	const env = {
		VERCEL_ENV: "production",
		APP_ORIGIN: origin,
		GAME_NETWORK: "testnet",
		TESTNET_CONTRACT: n.contract,
		TESTNET_WASM_HASH: n.hash,
		TESTNET_FIRST_LEDGER: String(n.first),
	};
	const refresh = async () => true;
	const app = application(origin, { n, pool: {}, refresh });
	await app.ready();
	t.after(() => app.close());
	Object.defineProperty(app, "inject", {
		get() {
			throw Error("Test-only injection unavailable");
		},
	});
	const call = overHttp(
		t,
		hosted(env, async () => ({ app, refresh })),
	);
	const response = await call(new Request(`${origin}/api/config`));
	assert.equal(response.status, 200);
	assert.deepEqual(await response.json(), { ...n, contacts: false });
	assert.match(response.headers.get("cache-control") ?? "", /no-store/);
	assert.match(response.headers.get("content-type") ?? "", /application\/json/);
});
