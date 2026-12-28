import assert from "node:assert/strict";
import { test } from "node:test";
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
