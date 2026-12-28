import { test } from "node:test";
import assert from "node:assert/strict";
import { createProjectionCache } from "../web/src/projectionCache.ts";

// Two RGBA texture samples and three geometry buffers cost 17 bytes per pixel.
function make(count = 1) {
	return {
		w: 2,
		pixels: new Uint8ClampedArray(8 * count),
		coordinates: new Uint32Array(count),
		light: new Float32Array(count),
		alpha: new Uint8ClampedArray(count),
	};
}

test("globe projections are keyed by art and size and evicted in order of last use", () => {
	const lookup = createProjectionCache(34);
	const map = lookup(0, 128, make);
	const portrait = lookup(0, 192, make);
	assert.ok(map && portrait);
	assert.notEqual(map, portrait);
	assert.equal(lookup(0, 128, make), map);
	const other = lookup(1, 128, make);
	assert.notEqual(other, map);
	assert.equal(lookup(0, 128, make), map);
	assert.notEqual(lookup(0, 192, make), portrait);
});

test("large projections can evict multiple entries and failed reads can retry", () => {
	const lookup = createProjectionCache(34);
	const first = lookup(0, 128, make);
	const second = lookup(1, 128, make);
	assert.equal(
		lookup(2, 192, () => undefined),
		undefined,
	);
	const large = lookup(2, 192, () => make(2));
	assert.ok(large);
	assert.equal(lookup(2, 192, make), large);
	assert.notEqual(lookup(1, 128, make), second);
	assert.notEqual(lookup(0, 128, make), first);
});

test("oversized projections render without displacing reusable entries", () => {
	const lookup = createProjectionCache(17);
	const small = lookup(1, 128, make);
	const large = lookup(1, 288, () => make(2));
	assert.ok(large);
	assert.notEqual(
		lookup(1, 288, () => make(2)),
		large,
	);
	assert.equal(lookup(1, 128, make), small);
});
