import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Scope the exception to the reviewed inputs, independently of deployment approval.
const lockHash =
	"2085b4c04c4832f6d800be3a73508f6966d57138ec5ab064c045a40c54780e26";
const wasmHash =
	"6721c2ecbf67570b0968fbc0a1ce904acbdb17d5914e5ae2be05c9efacd8abee";
const hostFindings = [
	"RUSTSEC-2026-0387 crypto-bigint 0.5.5",
	"RUSTSEC-2026-0620 curve25519-dalek 4.1.3",
];
const maintenance = [
	"RUSTSEC-2024-0436 paste 1.0.15",
	"RUSTSEC-2026-0543 chrono 0.4.46",
];

type Finding = {
	advisory: { id: string };
	package: { name: string; version: string };
};
function describe(f: Finding) {
	return [f.advisory.id, f.package.name, f.package.version].join(" ");
}

export function verifyTestnetReport(
	status: number | null,
	json: string,
	lock: string,
	wasm: string,
	tree: string,
) {
	// A nonzero exit alone can also mean the scanner failed. Require the complete
	// unfiltered report from the pinned scanner, including its warning categories.
	const report = JSON.parse(json);
	assert.deepEqual(report.settings, {
		target_arch: [],
		target_os: [],
		severity: null,
		ignore: [],
		informational_warnings: ["unmaintained", "unsound", "notice"],
	});
	assert.ok(report.database["advisory-count"] > 0);
	assert.equal(report.lockfile["dependency-count"], 227);
	assert.equal(lock, lockHash, "Unreviewed Cargo.lock");
	assert.equal(wasm, wasmHash, "Unreviewed contract Wasm");
	const { vulnerabilities, warnings } = report;
	assert.deepEqual(Object.keys(warnings), ["unmaintained"]);
	assert.deepEqual(warnings.unmaintained.map(describe).sort(), maintenance);
	assert.equal(
		status,
		1,
		"Expected the reviewed RustSec findings. Otherwise use the strict gate.",
	);
	assert.equal(vulnerabilities.found, true);
	assert.equal(vulnerabilities.count, hostFindings.length);
	assert.deepEqual(vulnerabilities.list.map(describe).sort(), hostFindings);

	const dependencies = tree
		.trim()
		.split("\n")
		.map((line) => {
			const match = /^([\w-]+) v(\S+)(?: |$)/.exec(line);
			assert.ok(match, "Unexpected cargo tree output");
			return `${match[1]} ${match[2]}`;
		});
	assert.equal(dependencies[0], "lumonautica 0.1.0");
	assert.ok(dependencies.includes("soroban-sdk 30.1.0"));
	for (const { package: pkg } of vulnerabilities.list) {
		assert.ok(
			!dependencies.includes(`${pkg.name} ${pkg.version}`),
			`Affected package in Wasm dependency tree: ${pkg.name} ${pkg.version}`,
		);
	}
}

function digest(path: string) {
	return createHash("sha256").update(readFileSync(path)).digest("hex");
}

if (import.meta.main) {
	const audit = spawnSync("cargo-audit", ["audit", "--json"], {
		encoding: "utf8",
	});
	if (audit.error) throw audit.error;
	mkdirSync("target/release-info", { recursive: true });
	const path = "target/release-info/testnet-rustsec.json";
	writeFileSync(path, audit.stdout);
	console.error(`Unfiltered RustSec report: ${path}`);
	if (audit.stderr.trim()) throw new Error(audit.stderr);
	const tree = execFileSync(
		"cargo",
		[
			"tree",
			"--locked",
			"--offline",
			"--target",
			"wasm32v1-none",
			"--edges",
			"normal,build",
			"--prefix",
			"none",
			"--format",
			"{p}",
		],
		{ encoding: "utf8" },
	);
	verifyTestnetReport(
		audit.status,
		audit.stdout,
		digest("Cargo.lock"),
		digest("target/wasm32v1-none/release/lumonautica.wasm"),
		tree,
	);
	console.error(
		"TESTNET ONLY: accepting the following unresolved native findings and warnings:",
	);
	for (const finding of [...hostFindings, ...maintenance])
		console.error(finding);
	console.error("The general release gate remains blocked.");
}
