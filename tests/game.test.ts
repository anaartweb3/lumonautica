import { test } from "node:test";
import assert from "node:assert/strict";
import {
	Keypair,
	Asset,
	Contract,
	Networks,
	xdr,
	scValToNative,
} from "@stellar/stellar-sdk";
import { encode, checkAuth, reconcile } from "../web/src/wallet.ts";
import { server } from "../web/src/chain.ts";
import {
	type BlendPosition,
	blendPosition,
	formatBlendDebt,
} from "../web/src/blend.ts";
import { blendProgress, missions } from "../web/src/blendMissions.ts";
import {
	type Status,
	dexHashKey,
	milestoneProgress,
	questProgress,
	isBlendQuest,
	questCode,
	RETIRED_B07,
	shortest,
	previewMap,
	explorationProgress,
	threshold,
	local,
	lumonautNameError,
	guildNameError,
	guildDescriptionError,
	guildFee,
	xlm,
} from "../web/src/game.ts";
import { deployment } from "../api/config.ts";
import { application } from "../api/app.ts";

test("B07 remains a historical code only, with six playable Blend missions", () => {
	assert.deepEqual(
		missions.map((m) => m.id),
		[8, 9, 10, 11, 12, 13],
	);
	assert.equal(isBlendQuest(RETIRED_B07), false);
	assert.equal(questCode(RETIRED_B07), "B07");
});

test("planet completion follows active quest IDs and identifies the last missing claim", () => {
	const claims = local.quests
		.filter((q) => q.active && q.id !== 15)
		.map((rule) => ({ rule: { ...rule, home: 0 }, at: 1, evidence: 0 }));
	const retired = {
		...claims[0],
		rule: { ...claims[0].rule, id: RETIRED_B07, home: 2 },
	};
	const progress = questProgress(local.quests, [...claims, retired]);
	assert.equal(progress.planets.get(0), "completed");
	assert.equal(progress.planets.get(7), "available");
	assert.equal(progress.planets.has(2), false);
	assert.equal(progress.complete, false);
	assert.equal(progress.finalQuest, 15);
	const finalRule = local.quests.find((q) => q.id === progress.finalQuest);
	assert.ok(finalRule);
	const complete = questProgress(local.quests, [
		...claims,
		{ rule: finalRule, at: 2, evidence: 0 },
	]);
	assert.equal(complete.planets.get(7), "completed");
	assert.equal(complete.complete, true);
	assert.equal(complete.finalQuest, undefined);
	const guest = questProgress(local.quests);
	assert.equal(guest.planets.get(0), "available");
	assert.equal(guest.finalQuest, undefined);
	assert.equal(questProgress([], claims).complete, false);
});

test("Genesis milestones use award homes and difficulties and omit retired B07", () => {
	const award = (id: number, home: number, difficulty: number) => ({
		rule: { ...local.quests[0], id, home, difficulty },
		at: 1,
		evidence: 0,
	});
	const claims = [award(10, 2, 2), award(13, 2, 2), award(14, 2, 2)];
	assert.equal(
		milestoneProgress(5, claims),
		"Genesis needed · 1 / 2 other planets",
	);
	claims.push(award(1, 0, 1), award(16, 6, 2), award(18, 6, 3));
	assert.equal(
		milestoneProgress(5, claims),
		"Genesis complete · 2 / 2 other planets",
	);
	assert.equal(
		milestoneProgress(6, claims),
		"3 / 5 Medium quests claimed · B03 · B06 · S01",
	);
});

test("Blend debt estimates preserve tiny remainders without floating-point rounding", () => {
	assert.equal(formatBlendDebt(1n, 1_001_821_931_241n, 7), "0.0000002");
	assert.equal(formatBlendDebt(1n, 1_000_000_000_000n, 7), "0.0000001");
	assert.equal(formatBlendDebt(20_000_000n, 1_025_000_000_000n, 7), "2.05");
	assert.equal(
		formatBlendDebt(9_007_199_254_740_993n, 1_000_000_000_000n, 0),
		"9007199254740993",
	);
	assert.throws(() => formatBlendDebt(1n, 0n, 7));
	assert.throws(() => formatBlendDebt(1n, 1n, 99));
});

test("B04 matches a previous claim to a closed supply, respecting the deployed rule", () => {
	const claims = (...ids: number[]): Status => ({
		player: {
			name: "Scout",
			xp: "100",
			energy: 90,
			clock: 1,
			guild: 0,
			generation: 0,
		},
		level: 2,
		time: 2,
		role: 0,
		location: { planet: 2, visited: 5 },
		earned: [],
		claimed: ids.map((id) => ({
			rule: { ...local.quests[0], id, home: 2 },
			at: 1,
			evidence: 4,
		})),
	});
	const loan: BlendPosition = {
		supplied: ["XLM"],
		collateral: ["XLM"],
		borrowed: [{ asset: "wBTC", shares: 1n }],
		debtFree: false,
	};
	assert.equal(blendProgress(11, loan, claims(), 2).ready, false);
	assert.equal(blendProgress(11, loan, claims(8), 2).ready, false);
	assert.equal(blendProgress(11, loan, claims(9), 2).ready, true);
	assert.equal(
		blendProgress(11, loan, claims(8, 9), 2).hint,
		"USDC supply closed",
	);
	const legacy = blendProgress(11, loan, claims(9), 1);
	assert.equal(legacy.ready, false);
	assert.equal(legacy.closedWhileBlocked, "USDC");
	assert.equal(blendProgress(11, loan, claims(8), 1).closedWhileBlocked, null);
	assert.equal(blendProgress(11, loan, claims(9), 3).ready, false);
	assert.equal(
		blendProgress(11, { ...loan, debtFree: true, borrowed: [] }, claims(9), 1)
			.ready,
		true,
	);
	assert.equal(
		blendProgress(
			11,
			{ ...loan, supplied: ["USDC"], collateral: [] },
			claims(8),
			2,
		).hint,
		"XLM supply closed",
	);
});

test("Blend counts each pinned reserve once, excluding debt, unknown and mismatched assets", () => {
	const reserves = [
		Asset.native().contractId(Networks.TESTNET),
		"CAZAQB3D7KSLSNOSQKYD2V4JP5V2Y3B4RDJZRLBFCCIXDCTE3WHSY3UE",
		"CAP5AMC2OHNVREO66DFIN6DHJMPOBAJ2KCDDIMFBR7WWJH5RZBFM3UEI",
		"CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU",
	];
	const empty = { supply: {}, collateral: {}, liabilities: { 0: 7n } };
	assert.deepEqual(blendPosition(reserves, empty), {
		supplied: [],
		collateral: [],
		borrowed: [{ asset: "XLM", shares: 7n }],
		debtFree: false,
	});
	assert.deepEqual(
		blendPosition(reserves, { ...empty, supply: { 4: 100n } }).supplied,
		[],
	);
	const position = {
		...empty,
		collateral: { 0: 1n, 3: 1n },
		supply: { 3: 2n ** 126n, 1: 1n, 2: 0n },
	};
	const result = blendPosition(reserves, position);
	assert.deepEqual(result.supplied, ["XLM", "wETH", "USDC"]);
	assert.deepEqual(result.collateral, ["XLM", "USDC"]);
	assert.ok(blendProgress(12, result, null).ready);
	assert.ok(blendProgress(13, result, null).ready);
	const loan = blendPosition(reserves, {
		supply: {},
		collateral: { 0: 1n },
		liabilities: { 2: 100n },
	});
	assert.equal(blendProgress(13, loan, null).hint, "Borrowed · wBTC");
	assert.ok(blendProgress(13, loan, null).ready);
	assert.ok(blendProgress(12, loan, null, 1).ready);
	assert.equal(blendProgress(12, loan, null, 2).ready, false);
	assert.equal(
		blendProgress(12, { ...loan, collateral: ["XLM", "XLM"] }, null, 2).ready,
		false,
	);
	assert.equal(
		blendProgress(12, { ...loan, supplied: ["XLM", "USDC", "wETH"] }, null, 2)
			.ready,
		false,
	);
	assert.throws(() => blendPosition(reserves.with(3, reserves[2]), position));
	assert.deepEqual(
		blendPosition(reserves, { ...empty, supply: { 2: 1n } }).supplied,
		["wBTC"],
	);
	const extraDebt = blendPosition(reserves, {
		...empty,
		liabilities: { 5: 1n },
	});
	assert.equal(extraDebt.debtFree, false);
	assert.equal(blendProgress(13, extraDebt, null).ready, false);
	const cleared = blendPosition(reserves, { ...empty, liabilities: {} });
	assert.equal(cleared.debtFree, true);
	for (const id of [11, 12, 13, 14])
		assert.equal(blendProgress(id, cleared, null).ready, false);
	assert.throws(() => blendPosition(reserves.toReversed(), position));
	for (const bad of [
		null,
		{},
		{ ...empty, supply: { 0: "1" } },
		{ ...empty, collateral: { 0: -1n } },
		{ ...empty, liabilities: null },
		{ ...empty, liabilities: { 2: -1n } },
		{ ...empty, liabilities: [] },
	])
		assert.throws(() => blendPosition(reserves, bad));
});

test("Lumonaut names follow the contract's ASCII, length and reservation rules", () => {
	for (const name of [
		"A_1",
		"123",
		"___",
		"First_Lumonaut",
		"admin_1",
		"A".repeat(30),
	]) {
		assert.equal(lumonautNameError(name), "");
	}
	assert.match(lumonautNameError(""), /Enter/);
	assert.match(lumonautNameError("ab"), /at least 3/);
	assert.match(lumonautNameError("A".repeat(31)), /30/);
	for (const name of [
		"First Lumonaut",
		" Leading",
		"End ",
		"Tab\tHere",
		"No\u00a0Break",
	])
		assert.match(lumonautNameError(name), /Spaces/);
	for (const symbol of ["-", "@", ".", "Ž", "🚀"])
		assert.ok(lumonautNameError(`Sky${symbol}9`).includes(symbol));
	assert.match(lumonautNameError("Moon\u200b"), /hidden/);
	for (const reserved of [
		"Admin",
		"ADMINISTRATOR",
		"support",
		"LumoNautica",
		"Stellar",
		"system",
		"moderator",
	]) {
		assert.match(lumonautNameError(reserved), /reserved/);
		assert.match(guildNameError(reserved), /reserved/);
	}
});

test("guild names allow single internal spaces and descriptions use printable contract text", () => {
	for (const name of ["A B", "First Guild", "Crew_1 Wing 2", "_".repeat(30)])
		assert.equal(guildNameError(name), "");
	for (const name of [
		"",
		"ab",
		"A".repeat(31),
		" First",
		"Last ",
		"Two  Spaces",
		"Tab\tHere",
		"No\u00a0Break",
		"Sky-Line",
		"Café",
		"Star🚀",
	])
		assert.ok(guildNameError(name));
	assert.equal(guildDescriptionError(""), "");
	assert.equal(guildDescriptionError("x".repeat(160)), "");
	assert.match(guildDescriptionError("x".repeat(161)), /160/);
	for (let i = 0; i <= 127; i++) {
		const allowed = i >= 32 && i <= 126 && i !== 60 && i !== 62;
		assert.equal(guildDescriptionError(String.fromCharCode(i)) === "", allowed);
	}
	for (const invalid of ["🚀", "é", "a\nb", "a\u200bb"])
		assert.ok(guildDescriptionError(invalid));
});

test("guild fee uses exact XLM amounts, including waived and fractional fees", () => {
	assert.equal(guildFee("500000000"), "50 XLM");
	assert.equal(guildFee("0"), "0 XLM");
	assert.equal(guildFee("125000001"), "12.5000001 XLM");
	assert.equal(guildFee("1000000000"), "100 XLM");
});

test("pending submissions require ledger reconciliation before another attempt", async (t) => {
	const n = {
		contract: Asset.native().contractId(Networks.TESTNET),
		hash: "0".repeat(64),
	};
	const account = Keypair.random().publicKey();
	const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	const store = new Map<string, string>();
	Object.defineProperty(globalThis, "localStorage", {
		value: {
			getItem: (k: string) => store.get(k),
			setItem: (k: string, value: string) => store.set(k, value),
			removeItem: (k: string) => store.delete(k),
		},
		configurable: true,
	});
	t.after(() => {
		if (old) Object.defineProperty(globalThis, "localStorage", old);
		else Reflect.deleteProperty(globalThis, "localStorage");
	});
	const pending = () =>
		store.set(
			`pending:testnet:${n.contract}:${account}`,
			JSON.stringify({ id: "local", expires: 100 }),
		);
	let status = "NOT_FOUND";
	let time: number | string = 99;
	t.mock.method(server, "getTransaction", async () => ({
		status,
		latestLedgerCloseTime: time,
	}));
	pending();
	await assert.rejects(reconcile(n, account), /pending/);
	assert.equal(store.size, 1);
	for (time of ["100", "malformed", "5e8"]) {
		await assert.rejects(reconcile(n, account), /pending/);
		assert.equal(store.size, 1);
	}
	time = "101";
	await assert.rejects(reconcile(n, account), /expired/);
	assert.equal(store.size, 0);
	pending();
	status = "FAILED";
	await assert.rejects(reconcile(n, account), {
		title: "Transaction failed on Testnet",
		message: /no reason/,
	});
	pending();
	status = "SUCCESS";
	assert.equal(await reconcile(n, account), true);
	assert.equal(store.size, 0);
	pending();
	const anotherTab = reconcile(n, account);
	const newer = JSON.stringify({ id: "newer", expires: 201 });
	store.set(`pending:testnet:${n.contract}:${account}`, newer);
	assert.equal(await anotherTab, true);
	assert.equal(store.get(`pending:testnet:${n.contract}:${account}`), newer);
	const tx = "cd".repeat(32);
	store.set(
		`pending:testnet:${n.contract}:${account}`,
		JSON.stringify({ id: tx, expires: 201, exchange: 19 }),
	);
	await reconcile(n, account);
	assert.deepEqual([...store], [[dexHashKey(n.contract, account, 19), tx]]);
});

test("authored map, stable shortest paths and preview-only free route", () => {
	const { paths, planets, quests } = local;
	assert.equal(planets.length, 11);
	assert.deepEqual(
		planets.slice(6).map((p) => p.name),
		["Soroban", "Meridian", "Curve", "Reflector", "Thruput"],
	);
	assert.deepEqual(
		planets.slice(9).map(({ id, art, url }) => [id, art, url]),
		[
			[9, 9, "https://reflector.network"],
			[10, 10, "https://www.thruput.network"],
		],
	);
	assert.deepEqual(shortest(paths, 0, 9), [0, 3, 4, 9]);
	assert.deepEqual(shortest(paths, 0, 10), [0, 1, 10]);
	assert.equal(planets[8].url, "https://defillama.com/protocol/curve-stellar");
	assert.equal(planets[8].art, 8);
	assert.deepEqual(shortest(paths, 0, 8), [0, 1, 2, 8]);
	assert.deepEqual(shortest(paths, 4, 8), [4, 8]);
	assert.deepEqual(shortest(paths, 0, 6), [0, 6]);
	assert.deepEqual(shortest(paths, 0, 7), [0, 3, 7]);
	assert.deepEqual(shortest(paths, 6, 7), [6, 7]);
	for (const a of planets)
		for (const b of planets) {
			const route = shortest(paths, a.id, b.id);
			assert.equal(route.at(-1), b.id);
			assert.equal(new Set(route).size, route.length);
			for (const [i, n] of route.entries())
				if (i > 0) assert.ok(paths[n] & (1 << route[i - 1]));
		}
	assert.deepEqual(shortest(paths, 0, 2), [0, 1, 2]);
	assert.deepEqual(shortest(paths, 4, 5), [4, 3, 5]);
	const active = quests.filter((q) => q.active);
	assert.deepEqual(
		active.map((q) => q.id),
		[1, 2, 3, 7, 15],
	);
	assert.equal(
		active.reduce((sum, q) => sum + q.xp, 0),
		300,
	);
	assert.deepEqual(
		active.filter((q) => q.home === 7).map((q) => q.id),
		[1, 15],
	);
	assert.equal(quests[6].xp, 100);
	assert.equal(quests[1].xp + quests[2].xp, Number(threshold(2)));
	assert.equal(2450n - threshold(7), 350n);
	assert.equal(xlm("500000000"), "50.0");
});
test("new world previews preserve deployed routes and never count as landings", () => {
	const old = {
		...local,
		paths: [74, 5, 10, 181, 8, 8, 129, 72],
		planets: local.planets.slice(0, 8),
	};
	const chart = previewMap(old);
	assert.equal(chart.planets[8].name, "Curve");
	assert.equal(old.planets.length, 8);
	assert.deepEqual(explorationProgress(old, chart, 1 | (1 << 2)), {
		count: 2,
		total: 11,
		remaining: [
			"Soroswap",
			"Aquarius",
			"XOXNO",
			"Reflx",
			"Soroban",
			"Meridian",
			"Curve",
			"Reflector",
			"Thruput",
		],
		previews: ["Curve", "Reflector", "Thruput"],
	});
	for (const paths of [
		old.paths,
		[74, 5, 266, 181, 264, 8, 129, 72, 20],
		[74, 5, 266, 181, 776, 520, 129, 72, 20, 48],
	]) {
		const deployed = {
			...local,
			paths,
			planets: local.planets.slice(0, paths.length),
		};
		const preview = previewMap(deployed);
		assert.equal(preview.planets.length, 11);
		assert.deepEqual(explorationProgress(deployed, preview, 2047), {
			count: paths.length,
			total: 11,
			remaining: local.planets.slice(paths.length).map((p) => p.name),
			previews: local.planets.slice(paths.length).map((p) => p.name),
		});
		for (const { id: a } of deployed.planets)
			for (const { id: b } of deployed.planets)
				assert.deepEqual(shortest(preview.paths, a, b), shortest(paths, a, b));
	}
	assert.deepEqual(explorationProgress(local, local, 511).remaining, [
		"Reflector",
		"Thruput",
	]);
	assert.deepEqual(explorationProgress(local, local, 2047), {
		count: 11,
		total: 11,
		remaining: [],
		previews: [],
	});
	assert.deepEqual(shortest(old.paths, 0, 8), []);
	assert.equal(previewMap(local), local);
	const custom = { ...old, paths: [72, 4, 10, 181, 8, 8, 129, 72] };
	assert.equal(previewMap(custom), custom);
});
test("exact auth scope for a native creation transfer", () => {
	const game = Asset.native().contractId(Networks.FUTURENET),
		native = Asset.native().contractId(Networks.TESTNET);
	const a = Keypair.random().publicKey(),
		b = Keypair.random().publicKey();
	const values = encode("create_guild", a, [
		"Galaxy",
		"",
		true,
		"500000000",
		b,
	]);
	const call = (
		target: string,
		method: string,
		args: xdr.ScVal[],
		subs: xdr.SorobanAuthorizedInvocation[] = [],
	) => {
		const body = new Contract(target).call(method, ...args).body;
		if (
			body.type !== "invokeHostFunction" ||
			body.invokeHostFunctionOp.hostFunction.type !==
				"hostFunctionTypeInvokeContract"
		)
			throw Error();
		return new xdr.SorobanAuthorizedInvocation({
			function:
				xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
					body.invokeHostFunctionOp.hostFunction.invokeContract,
				),
			subInvocations: subs,
		});
	};
	const transfer = call(native, "transfer", [values[0], values[5], values[4]]);
	const accept = (subs: xdr.SorobanAuthorizedInvocation[]) =>
		checkAuth(
			[
				new xdr.SorobanAuthorizationEntry({
					credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
					rootInvocation: call(game, "create_guild", values, subs),
				}),
			],
			game,
			"create_guild",
			values,
		);
	accept([transfer]);
	assert.throws(() => accept([]));
	assert.throws(() => accept([transfer, transfer]));
	assert.throws(() =>
		accept([call(game, "transfer", [values[0], values[5], values[4]])]),
	);
	assert.deepEqual(
		scValToNative(encode("travel", a, [[0, 3, 5]])[1]),
		[0, 3, 5],
	);
});
test("deployment configuration fails closed, local API has no public records", async () => {
	assert.throws(() => deployment({ GAME_NETWORK: "mainnet" }));
	assert.throws(() => deployment({ TESTNET_CONTRACT: "invalid" }));
	assert.equal(deployment({}), null);
	const app = application("http://127.0.0.1:3100");
	const response = await app.inject("/api/config");
	assert.equal(response.body, "null");
	assert.match(
		response.headers["content-security-policy"] as string,
		/frame-ancestors 'none'/,
	);
	assert.equal((await app.inject("/api/rank/players")).statusCode, 404);
	assert.equal((await app.inject("/api/planets/0/visitors")).statusCode, 404);
	assert.equal((await app.inject("/.env")).statusCode, 404);
	await app.close();
});
