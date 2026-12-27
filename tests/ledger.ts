import {
	Account,
	Address,
	Asset,
	Keypair,
	Networks,
	Operation,
	Contract,
	StrKey,
	TransactionBuilder,
	hash,
	rpc,
	scValToNative,
	nativeToScVal,
	xdr,
} from "@stellar/stellar-sdk";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { addr, hex, u32, asJson } from "../web/src/chain.ts";
import { checkAuth, encode } from "../web/src/wallet.ts";
import { type Action, type Arg, local } from "../web/src/game.ts";
import { decode, sync } from "../api/indexer.ts";
import {
	database,
	initialize,
	mentorship,
	planetVisitors,
	rankings,
} from "../api/store.ts";
const port = process.env.LOCAL_LEDGER_PORT;
if (!port || !/^\d+$/.test(port)) throw Error("Local ledger port required");
const url = `http://127.0.0.1:${port}`;
const rpcServer = new rpc.Server(`${url}/rpc`, { allowHttp: true });
const pass = Networks.STANDALONE;
for (let attempt = 0; attempt < 50; attempt++) {
	try {
		if ((await rpcServer.getNetwork()).passphrase === pass) break;
	} catch {}
	await sleep(1000);
}
assert.equal((await rpcServer.getNetwork()).passphrase, pass);
const wasm = await readFile("target/wasm32v1-none/release/lumonautica.wasm");
// Pinned upgrade fixtures run on Standalone only.
const schema1 = process.env.TEST_SCHEMA1 === "1";
const release3 = process.env.TEST_RELEASE3 === "1";
assert.ok(!(schema1 && release3), "Choose one upgrade fixture");
const legacy =
	schema1 || release3
		? await readFile(
				`target/quest-check/${schema1 ? "schema1" : "release3"}.wasm`,
			)
		: null;
if (legacy)
	assert.equal(
		hex(hash(legacy)),
		schema1
			? "e2845397125aecff91f55f6fa337ab912b8af4a2e0c1a72ff43373dab88074f3"
			: "6721c2ecbf67570b0968fbc0a1ce904acbdb17d5914e5ae2be05c9efacd8abee",
	);
const admin = Keypair.random(),
	founder = Keypair.random(),
	explorer = Keypair.random();
for (const account of [admin, founder, explorer]) {
	// Quickstart can serve getNetwork before Friendbot and its index are ready.
	let accepted = false;
	for (let attempt = 0; attempt < 45; attempt++) {
		if (!accepted) {
			const response = await fetch(
				`${url}/friendbot?addr=${account.publicKey()}`,
				{
					redirect: "error",
					signal: AbortSignal.timeout(15000),
				},
			);
			accepted = response.ok;
			await response.body?.cancel();
		}
		if (await rpcServer.getAccount(account.publicKey()).catch(() => null))
			break;
		await sleep(1000);
	}
	await rpcServer.getAccount(account.publicKey());
}
async function simulate(a: Keypair, op: xdr.Operation) {
	const tx = new TransactionBuilder(await rpcServer.getAccount(a.publicKey()), {
		networkPassphrase: pass,
		fee: "1000",
	})
		.addOperation(op)
		.setTimeout(90)
		.build();
	const sim = await rpcServer.simulateTransaction(tx);
	if (rpc.Api.isSimulationError(sim)) throw Error(sim.error);
	if (!sim.result) throw Error("No simulation result");
	return { tx, sim, result: sim.result };
}
async function signed(
	a: Keypair,
	op: xdr.Operation,
	check?: (auth: xdr.SorobanAuthorizationEntry[]) => void,
) {
	const { tx, sim, result } = await simulate(a, op);
	check?.(result.auth);
	const transaction = rpc.assembleTransaction(tx, sim).build();
	transaction.sign(a);
	const out = await rpcServer.sendTransaction(transaction);
	assert.equal(out.status, "PENDING");
	for (let i = 0; i < 60; i++) {
		await sleep(350);
		const state = await rpcServer.getTransaction(out.hash);
		if (state.status === "NOT_FOUND") continue;
		assert.equal(state.status, "SUCCESS");
		assert.ok(state.returnValue);
		return { value: scValToNative(state.returnValue), ledger: state.ledger };
	}
	throw Error("Local ledger did not confirm");
}
const native = Asset.native();
const existing = await rpcServer.getLedgerEntries(
	new Contract(native.contractId(pass)).getFootprint(),
);
if (!existing.entries.length)
	await signed(admin, Operation.createStellarAssetContract({ asset: native }));
await signed(admin, Operation.uploadContractWasm({ wasm }));
if (legacy) await signed(admin, Operation.uploadContractWasm({ wasm: legacy }));
const owner = admin.publicKey();
const deployed = await signed(
	admin,
	Operation.createCustomContract({
		wasmHash: hash(legacy ?? wasm),
		address: new Address(owner),
		constructorArgs: [
			addr(owner),
			addr(owner),
			nativeToScVal(hash(new TextEncoder().encode(pass))),
		],
	}),
);
const id = deployed.value;
const game = new Contract(id);
const n = { contract: id, hash: hex(hash(wasm)), first: deployed.ledger };
console.info("Local Wasm deployment confirmed");
async function read(method: string, ...args: xdr.ScVal[]) {
	const { result } = await simulate(admin, game.call(method, ...args));
	return JSON.parse(asJson(scValToNative(result.retval)));
}
const atlas = await read("atlas");
const visitor = new Account(
	StrKey.encodeEd25519PublicKey(new Uint8Array(32)),
	"0",
);
const publicRead = await rpcServer.simulateTransaction(
	new TransactionBuilder(visitor, { networkPassphrase: pass, fee: "100" })
		.addOperation(game.call("atlas"))
		.setTimeout(90)
		.build(),
);
assert.ok(rpc.Api.isSimulationSuccess(publicRead) && publicRead.result);
assert.deepEqual(
	atlas.paths,
	legacy ? [74, 5, 10, 181, 8, 8, 129, 72] : local.paths,
);
assert.deepEqual(
	atlas.planets,
	legacy ? local.planets.slice(0, 8) : local.planets,
);
assert.deepEqual(
	atlas.quests.map(({ objective: _, ...q }: Record<string, unknown>) => q),
	legacy
		? local.quests.slice(0, schema1 ? 6 : 7).map((q) => ({ ...q, home: 0 }))
		: local.quests,
);
assert.equal(atlas.settings.schema, schema1 ? 1 : 2);
if (release3 && legacy) {
	// A fresh instance starts at release 1. Reproduce the live release marker.
	for (const expected of [1, 2])
		await signed(
			admin,
			game.call("upgrade", u32(expected), nativeToScVal(hash(legacy))),
		);
}
async function run(a: Keypair, method: Action, ...args: Arg[]) {
	const values = encode(method, a.publicKey(), args);
	await signed(a, game.call(method, ...values), (auth) =>
		checkAuth(auth, id, method, values, pass),
	);
	console.info("Confirmed", method);
}
await run(founder, "register", "LocalFounder");
await run(explorer, "register", "LocalExplorer");
const before = (await rpcServer.getAccountEntry(owner)).balance;
await run(founder, "create_guild", "Local Crew", "", true, "500000000", owner);
assert.equal(
	(await rpcServer.getAccountEntry(owner)).balance - before,
	500000000n,
);
if (legacy) await run(founder, "claim_xp", 1);
await run(founder, "travel", [0, 1]);
if (!legacy) await run(founder, "travel", [1, 0]);
await run(founder, "claim_xp", 2);
await run(founder, "travel", legacy ? [1, 0, 6] : [0, 6]);
await run(founder, "travel", [6, 7]);
if (!legacy) await run(founder, "claim_xp", 1);
assert.deepEqual((await read("status", addr(founder.publicKey()))).location, {
	planet: 7,
	visited: 195,
});
await run(explorer, "travel", [0, 1]);
if (legacy) await run(explorer, "claim_xp", 2);
for (const route of [
	[1, 2],
	[2, 3],
	[3, 4],
	[4, 3, 5],
])
	await run(explorer, "travel", route);
if (!legacy) {
	await assert.rejects(
		simulate(
			explorer,
			game.call("claim_xp", addr(explorer.publicKey()), u32(2)),
		),
		/Contract, #22/,
	);
	await run(explorer, "travel", [5, 3, 0]);
	await run(explorer, "claim_xp", 2);
}
await run(explorer, "claim_xp", 3);
await run(explorer, "join", 1);
if (!legacy) await run(explorer, "travel", [0, 3, 7]);
await run(explorer, "claim_xp", 1);
assert.equal((await read("guild", u32(1))).score, "4");
const status = await read("status", addr(explorer.publicKey()));
assert.deepEqual(
	[status.player.xp, status.level, status.player.energy, status.claimed.length],
	["150", 2, legacy ? 70 : 50, 3],
);
assert.deepEqual(
	(
		await read(
			"memberships",
			addr(founder.publicKey()),
			addr(explorer.publicKey()),
		)
	).slice(0, 3),
	[1, 1, 1],
);
if (legacy) await run(explorer, "travel", [5, 3, 7]);
const claimAll = game.call("claim_xp", addr(explorer.publicKey()), u32(7));
await assert.rejects(simulate(explorer, claimAll), /Contract, #9/);
if (!release3) await run(explorer, "travel", [7, 6]);
const toCurve = [6, 0, 1, 2, 8];
await signed(admin, game.call("offer_admin", addr(founder.publicKey())));
await signed(founder, game.call("accept_admin"));
const expectedRelease = release3 ? 3 : 1;
await signed(
	founder,
	game.call("upgrade", u32(expectedRelease), nativeToScVal(hash(wasm))),
);
if (schema1) {
	const migration = game.call("migrate", u32(1));
	await signed(founder, migration);
	await assert.rejects(simulate(founder, migration), /Contract, #19/);
	console.info("Confirmed schema 1 to 2 migration");
}
assert.equal((await read("settings")).release, expectedRelease + 1);
assert.equal((await read("settings")).schema, 2);
// The standalone network is deliberately outside the Testnet pilot.
await assert.rejects(
	simulate(explorer, game.call("claim_xp", addr(explorer.publicKey()), u32(8))),
	/Contract, #20/,
);
async function addCurve() {
	// A code upgrade preserves the old graph until an authorized content edit.
	assert.deepEqual((await read("atlas")).paths, atlas.paths);
	const curve = xdr.ScVal.scvMap(
		Object.entries(local.planets[8])
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(
				([field, value]) =>
					new xdr.ScMapEntry({
						key: nativeToScVal(field, { type: "symbol" }),
						val: typeof value === "number" ? u32(value) : nativeToScVal(value),
					}),
			),
	);
	const edit = game.call(
		"edit_edges",
		xdr.ScVal.scvVec(local.paths.map(u32)),
		curve,
	);
	await signed(founder, edit);
	await assert.rejects(simulate(founder, edit), /Contract, #/);
	const expanded = await read("atlas");
	assert.deepEqual(expanded.paths, local.paths);
	assert.deepEqual(expanded.planets, local.planets);
}
if (release3) {
	await addCurve();
	await run(explorer, "travel", [7, 6]);
}
if (!schema1) {
	assert.equal(
		(await read("status", addr(explorer.publicKey()))).location.visited,
		255,
	);
	await assert.rejects(simulate(explorer, claimAll), /Contract, #9/);
	await run(explorer, "travel", toCurve);
	console.info("Confirmed G07 requires Curve after eight landings");
}
const ready = await read("status", addr(explorer.publicKey()));
assert.equal(ready.player.xp, "150");
assert.equal(ready.earned.length, 1);
assert.deepEqual(
	[ready.earned[0].rule.id, ready.earned[0].rule.xp, ready.earned[0].evidence],
	[7, 100, schema1 ? 255 : 511],
);
await assert.rejects(simulate(explorer, claimAll), /Contract, #22/);
await run(explorer, "travel", schema1 ? [6, 0] : [8, 2, 1, 0]);
await run(explorer, "claim_xp", 7);
if (schema1) {
	await addCurve();
	await run(explorer, "travel", [0, 1, 2, 8]);
	console.info("Confirmed Curve addition after the eight-planet award");
}
await assert.rejects(simulate(explorer, claimAll), /Contract, #10/);
const finished = await read("status", addr(explorer.publicKey()));
assert.deepEqual(
	[
		finished.player.xp,
		finished.level,
		finished.player.energy,
		finished.claimed.length,
		finished.earned.length,
	],
	["250", 2, schema1 ? 35 : release3 ? 20 : 10, 4, 0],
);
assert.deepEqual(finished.location, { planet: schema1 ? 8 : 0, visited: 511 });
await assert.rejects(
	simulate(explorer, game.call("claim_xp", addr(explorer.publicKey()), u32(1))),
	/Contract, #10/,
);
const evs = await rpcServer.getEvents({
	startLedger: n.first,
	filters: [{ type: "contract", contractIds: [id] }],
});
const events = evs.events.map((e) => decode(n, e));
assert.equal(events.filter((x) => x.kind === "claim").length, 6);
assert.equal(events.filter((x) => x.kind === "earned").length, 6);
assert.equal(
	events.filter((x) => x.kind === "migrate").length,
	schema1 ? 1 : 0,
);
assert.equal(
	events.filter((x) => x.kind === "upgrade").length,
	expectedRelease,
);
for (const kind of ["planet", "edges"])
	assert.equal(events.filter((x) => x.kind === kind).length, legacy ? 1 : 0);
if (process.env.ISOLATED_PG_URL) {
	const learner = explorer.publicKey(),
		mentor = founder.publicKey();
	await run(explorer, "request_mentor", mentor);
	await run(founder, "answer_mentor", learner, 1, true);
	const bonus = game.call("claim_xp", addr(learner), u32(15));
	await assert.rejects(simulate(explorer, bonus), /Contract, #22/);
	await run(explorer, "travel", schema1 ? [8, 4, 3, 7] : [0, 3, 7]);
	await run(explorer, "claim_xp", 15);
	await assert.rejects(simulate(explorer, bonus), /Contract, #10/);
	assert.equal((await read("guild", u32(1))).score, "5");
	const pool = database(process.env.ISOLATED_PG_URL);
	try {
		await initialize(pool);
		await sync(pool, n, rpcServer);
		assert.equal(await sync(pool, n, rpcServer), false);
		const links = await mentorship(pool, n, mentor);
		assert.equal(links.pending, 0);
		assert.equal(links.total, 1);
		assert.equal(links.learners[0].wallet, learner);
		assert.equal((await mentorship(pool, n, learner)).outgoing[0].active, true);
		await run(explorer, "end_mentorship", learner, mentor, 1);
		await run(explorer, "request_mentor", mentor);
		await sync(pool, n, rpcServer);
		const renewed = await mentorship(pool, n, mentor);
		assert.equal(renewed.pending, 1);
		assert.equal(renewed.total, 0);
		assert.equal(renewed.inbox[0].request, 2);
		await run(founder, "answer_mentor", learner, 2, false);
		await sync(pool, n, rpcServer);
		assert.equal((await mentorship(pool, n, mentor)).pending, 0);
		const visits = await Promise.all(
			local.planets.map((p) => planetVisitors(pool, n, p.id)),
		);
		assert.deepEqual(
			visits.map((row) => row.visitors),
			[2, 2, 1, 1, 1, 1, 2, 2, 1],
		);
		const board = await rankings(
			pool,
			n,
			"players",
			0,
			"",
			explorer.publicKey(),
		);
		assert.equal(board.own.score, 300);
		assert.equal(board.rows.length, 2);
		assert.equal((await rankings(pool, n, "guilds", 0, "", "1")).own.score, 5);
	} finally {
		await pool.end();
	}
}
console.log(
	"Passed local payment, both paths, one-time awards, guild level, event decoding and unique visitors",
);
