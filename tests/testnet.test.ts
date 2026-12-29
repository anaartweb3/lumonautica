import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyTestnetReport } from "../tools/testnet-rustsec.ts";

const lock = "2085b4c04c4832f6d800be3a73508f6966d57138ec5ab064c045a40c54780e26";
const wasm = "de05369cdf24486ebaebc056a29b42dfd2af7d6b9f23276aef0517cf006f3e69";
const guest = "lumonautica v0.1.0 (/fixture/contract)\nsoroban-sdk v30.1.0\n";

function finding(id: string, name: string, version: string) {
	return { advisory: { id }, package: { name, version } };
}
function report() {
	return {
		database: { "advisory-count": 1691 },
		lockfile: { "dependency-count": 227 },
		settings: {
			ignore: [],
			target_os: [],
			target_arch: [],
			severity: null,
			informational_warnings: ["unmaintained", "unsound", "notice"],
		},
		vulnerabilities: {
			found: true,
			count: 2,
			list: [
				finding("RUSTSEC-2026-0620", "curve25519-dalek", "4.1.3"),
				finding("RUSTSEC-2026-0387", "crypto-bigint", "0.5.5"),
			],
		},
		warnings: {
			unmaintained: [
				finding("RUSTSEC-2026-0543", "chrono", "0.4.46"),
				finding("RUSTSEC-2024-0436", "paste", "1.0.15"),
			],
		},
	};
}

test("Testnet exception requires the exact reviewed artifacts and native findings", () => {
	const json = JSON.stringify(report());
	verifyTestnetReport(1, json, lock, wasm, guest);
	assert.throws(() => verifyTestnetReport(1, json, "changed", wasm, guest));
	assert.throws(() => verifyTestnetReport(1, json, lock, "changed", guest));
	const previousWasm =
		"e2845397125aecff91f55f6fa337ab912b8af4a2e0c1a72ff43373dab88074f3";
	assert.throws(() => verifyTestnetReport(1, json, lock, previousWasm, guest));
	const b01 =
		"de0b9e7fc021244c3c9c77ae7c76eeb9ae6c7d7dd96c2cee4d09101c0a8c81e0";
	assert.throws(() => verifyTestnetReport(1, json, lock, b01, guest));
	const release2 =
		"d0e74cfd73b68a0d5bb8c8e3ea3894c3ef96f2f33d7b57ed74923630a64bb40e";
	assert.throws(() => verifyTestnetReport(1, json, lock, release2, guest));
	const release3 =
		"6721c2ecbf67570b0968fbc0a1ce904acbdb17d5914e5ae2be05c9efacd8abee";
	assert.throws(() => verifyTestnetReport(1, json, lock, release3, guest));
	const release4 =
		"f2e2038e836ea0681365d7b65255a8a0fee6da3d80ad4d8499b4aef73d53d48f";
	assert.throws(() => verifyTestnetReport(1, json, lock, release4, guest));
	const release5 =
		"fa095764a37b4d72080c02d20a9f2cc9fcb54a439c0dbbf5b6b9dd11006bec9a";
	assert.throws(() => verifyTestnetReport(1, json, lock, release5, guest));
	const release6 =
		"c91bcc9cefb0bf28aea988da933ec5ec734b1448d9d8076cd47275012e198151";
	assert.throws(() => verifyTestnetReport(1, json, lock, release6, guest));
	const release7 =
		"0acba9825722b991e19bd4a023e3645ea302cd103843e3698e4347b7bd534871";
	assert.throws(() => verifyTestnetReport(1, json, lock, release7, guest));
	for (const tree of [
		"",
		"invalid",
		`${guest}crypto-bigint v0.5.5 (*)`,
		`${guest}curve25519-dalek v4.1.3`,
	]) {
		assert.throws(() => verifyTestnetReport(1, json, lock, wasm, tree));
	}
});

test("Testnet exception rejects new, changed, filtered or incomplete audit results", () => {
	const invalid = [
		{ ...report(), warnings: { ...report().warnings, yanked: [{}] } },
		{
			...report(),
			settings: { ...report().settings, ignore: ["RUSTSEC-2026-0387"] },
		},
		{ ...report(), vulnerabilities: { ...report().vulnerabilities, count: 3 } },
	];
	const extra = report();
	extra.vulnerabilities.list.push(finding("new", "other", "1.0.0"));
	extra.vulnerabilities.count++;
	const changed = report();
	changed.vulnerabilities.list[0].package.version = "4.1.4";
	const missing = report();
	missing.vulnerabilities.list.pop();
	const unrelated = report();
	unrelated.vulnerabilities.list[0].advisory.id = "different";
	const warning = report();
	warning.warnings.unmaintained.push(finding("new", "other", "1.0.0"));
	for (const r of [...invalid, extra, changed, missing, unrelated, warning]) {
		assert.throws(() =>
			verifyTestnetReport(1, JSON.stringify(r), lock, wasm, guest),
		);
	}
	for (const status of [0, 2, null]) {
		assert.throws(() =>
			verifyTestnetReport(status, JSON.stringify(report()), lock, wasm, guest),
		);
	}
	assert.throws(() => verifyTestnetReport(1, "{", lock, wasm, guest));
});
