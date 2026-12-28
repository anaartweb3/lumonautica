import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { application } from "../target/hosted/api/app.js";
import entry from "../web/api/game.js";

test("compiled Vercel entry serves a visitor config without runtime settings", async () => {
	delete process.env.VERCEL_ENV;
	const response = await entry.fetch(
		new Request("https://lumonautica.invalid/api/config"),
	);
	assert.equal(response.status, 200);
	assert.equal(await response.json(), null);
	assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});

test("the function includes the cookie parser Node loads on Fastify's first request", async () => {
	// Vercel can trace the CJS export while Node 24 selects module-sync.
	// Follow the same dependency chain as Fastify's lazy inject() call.
	const config = new URL("../web/vercel.json", import.meta.url);
	const settings = JSON.parse(await readFile(config, "utf8"));
	const included = settings.functions["api/game.js"].includeFiles;
	const fastify = createRequire(import.meta.resolve("fastify"));
	const inject = createRequire(fastify.resolve("light-my-request"));
	assert.equal(
		fileURLToPath(new URL(included, config)),
		inject.resolve("set-cookie-parser"),
	);

	const app = application("https://lumonautica.invalid");
	try {
		const response = await app.inject("/api/config");
		assert.equal(response.statusCode, 200);
		assert.equal(response.json(), null);
	} finally {
		await app.close();
	}
});
