import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
assert.equal(process.versions.node, pkg.engines.node);
for (const scope of ["dependencies", "devDependencies"]) {
	assert.deepEqual(lock.packages[""][scope], pkg[scope]);
	for (const [name, version] of Object.entries(pkg[scope])) {
		if (name === "@stellar-wallets-kit/core")
			assert.equal(version, "3.0.0-beta.2");
		else assert.match(version, /^\d+\.\d+\.\d+$/);
		assert.equal(lock.packages[`node_modules/${name}`].version, version);
	}
}
for (const [path, p] of Object.entries(lock.packages)) {
	if (!path) continue;
	assert.match(p.resolved, /^https:\/\/registry\.npmjs\.org\//);
	assert.match(p.integrity, /^sha512-/);
	if (p.hasInstallScript)
		assert.equal(`${path}@${p.version}`, "node_modules/fsevents@2.3.3");
}
const crates = readFileSync("Cargo.lock", "utf8").split("[[package]]").slice(1);
for (const p of crates) {
	if (p.includes('name = "lumonautica"')) continue;
	assert.match(
		p,
		/source = "registry\+https:\/\/github\.com\/rust-lang\/crates\.io-index"/,
	);
	assert.match(p, /checksum = "[a-f0-9]{64}"/);
}
console.log(
	"Verified npm origins and integrity metadata, exact versions and Cargo checksums.",
);
