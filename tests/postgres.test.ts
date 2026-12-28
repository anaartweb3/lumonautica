import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Asset, Keypair, Transaction } from "@stellar/stellar-sdk";
import { pass } from "../web/src/chain.ts";
import { application } from "../api/app.ts";
import {
	scope,
	database,
	initialize,
	persist,
	rankings,
	roster,
	type Entry,
} from "../api/store.ts";
import type { Memberships } from "../api/privacy.ts";
import { sync } from "../api/indexer.ts";

test("isolated PostgreSQL event journal, SEP-10 and encrypted contacts", {
	skip: !process.env.ISOLATED_PG_URL,
}, async () => {
	const pool = database(process.env.ISOLATED_PG_URL ?? "");
	const origin = "https://lumonautica.invalid";
	const n = {
		contract: Asset.native().contractId(pass),
		first: 123,
		hash: "0".repeat(64),
	};
	const x = Keypair.random(),
		y = Keypair.random(),
		wallet = x.publicKey(),
		viewer = y.publicKey();
	let membership: Memberships = [1, 1, 1];
	const service = {
		pool,
		n,
		auth: {
			signer: Keypair.random(),
			key: randomBytes(32),
			authorize: async () => true,
			membership: async () => membership,
		},
	};
	const app = application(origin, service);
	const second = application(origin, service);
	try {
		await initialize(pool);
		const item = (kind: string, data: unknown, i: number): Entry => ({
			kind,
			data,
			id: String(i).padStart(8, "0"),
			ledger: 123,
			tx: "local",
			at: "2026-01-01T00:00:00Z",
		});
		const visits = (id: number) => app.inject(`/api/planets/${id}/visitors`);
		assert.equal((await visits(0)).json(), null);
		assert.equal((await visits(-1)).statusCode, 400);
		assert.equal((await visits(24)).statusCode, 400);
		const events = [
			item(
				"player",
				[wallet, { name: "TestA", xp: "50", guild: 1, generation: 1 }, 1],
				0,
			),
			item(
				"player",
				[wallet, { name: "TestA", xp: "100", guild: 1, generation: 1 }, 2],
				1,
			),
			item(
				"player",
				[viewer, { name: "TestB", xp: "100", guild: 0, generation: 0 }, 2],
				2,
			),
			item("guild", [1, "Test team", 2, 1, false], 3),
			item("role", [wallet, 1, "Test team", 3], 4),
			item("request", [viewer, 1, 0, true], 5),
			item("visit", [wallet, 0], 6),
			item("visit", [viewer, 0], 7),
			item("visit", [wallet, 4], 8),
			item("visit", [wallet, 4], 9),
			item("travel", [wallet, 0, 4, 10, [0, 3, 4]], 10),
		];
		await Promise.all([
			persist(pool, n, 123, 123, events),
			persist(pool, n, 123, 123, events),
		]);
		assert.equal(
			(
				await pool.query("SELECT count(*) FROM game_events WHERE scope=$1", [
					scope(n),
				])
			).rows[0].count,
			String(events.length),
		);
		assert.deepEqual((await visits(0)).json(), {
			ledger: "123",
			stale: false,
			visitors: 2,
		});
		assert.equal((await visits(4)).json().visitors, 1);
		assert.equal((await visits(3)).json().visitors, 0);
		await assert.rejects(persist(pool, n, 125, 126, []));
		const board = await rankings(pool, n, "players", 0, "", wallet);
		assert.equal(board.own.rank, 1);
		assert.equal(board.own.level, 2);
		assert.deepEqual(
			board.rows.map((r: { rank: number; level: number; score: number }) => [
				r.rank,
				r.level,
				r.score,
			]),
			[
				[1, 2, 100],
				[1, 2, 100],
			],
		);
		assert.equal(
			(await rankings(pool, n, "guilds", 0, "team", "1")).rows[0].count,
			1,
		);
		const group = await roster(pool, n, 1);
		assert.equal(group.members[0].wallet, wallet);
		assert.equal(group.members[0].level, 2);
		assert.equal(group.requests[0].wallet, viewer);
		assert.equal(group.requests[0].level, 2);
		assert.equal(
			Date.parse(group.requests[0].appliedAt ?? ""),
			Date.parse(events[5].at),
		);
		assert.equal(group.stale, false);
		const response = await app.inject("/api/guild/1");
		assert.equal(response.statusCode, 200);
		assert.deepEqual(response.json(), group);
		const other = { ...n, first: 122 };
		assert.equal(
			(await rankings(pool, other, "players", 0, "", "")).rows.length,
			0,
		);
		await persist(pool, other, 122, 123, [
			...events,
			item("visit", [viewer, 4], 11),
		]);
		assert.equal((await visits(4)).json().visitors, 1);
		await pool.query(
			"UPDATE checkpoints SET touched=now()-interval '1 minute' WHERE scope=$1",
			[scope(n)],
		);
		assert.equal((await roster(pool, n, 1)).stale, true);
		assert.deepEqual((await visits(4)).json(), {
			ledger: "123",
			stale: true,
			visitors: 1,
		});
		assert.deepEqual(
			(await rankings(pool, other, "players", 0, "", wallet)).rows,
			board.rows,
		);
		const source = {
			getHealth: async () => ({ oldestLedger: 125, latestLedger: 130 }),
		};
		await assert.rejects(
			sync(pool, n, source as Parameters<typeof sync>[2]),
			/Restore/,
		);
		const post = (
			path: string,
			body: object,
			cookie = "",
			site = origin,
			instance = app,
		) =>
			instance.inject({
				method: "POST",
				url: `/api/${path}`,
				headers: { origin: site, "x-game": "1", cookie },
				payload: body,
			});
		const login = async (pair: Keypair) => {
			const res = await post("challenge", { wallet: pair.publicKey() });
			assert.equal(res.statusCode, 200);
			const one = res.headers["set-cookie"]?.toString().split(";")[0];
			const tx = new Transaction(res.json().challenge, pass);
			tx.sign(pair);
			const data = { signed: tx.toXdr() };
			const attempts = await Promise.all([
				post("session", data, one, origin, second),
				post("session", data, one),
			]);
			assert.deepEqual(attempts.map((r) => r.statusCode).sort(), [200, 403]);
			const auth = attempts.find((r) => r.statusCode === 200);
			assert.ok(auth);
			assert.equal((await post("session", data, one)).statusCode, 403);
			const session = auth.headers["set-cookie"]?.toString().split(";")[0];
			assert.ok(session && session !== one);
			assert.equal(
				(
					await post(
						"contacts/read",
						{ wallet: pair.publicKey() },
						session,
						origin,
						second,
					)
				).statusCode,
				200,
			);
			return session;
		};
		const owner = await login(x),
			friend = await login(y);
		const body = {
			wallet,
			guild: 1,
			generation: 1,
			telegram: "LocalOnly",
			discord: "test_handle",
			share: true,
		};
		assert.equal(
			(await post("contacts/save", body, owner, "https://wrong.invalid"))
				.statusCode,
			403,
		);
		assert.equal((await post("contacts/save", body, friend)).statusCode, 403);
		assert.equal(
			(
				await post(
					"contacts/save",
					{ ...body, telegram: "https://example.invalid" },
					owner,
				)
			).statusCode,
			400,
		);
		assert.equal((await post("contacts/save", body, owner)).statusCode, 200);
		const box = (await pool.query("SELECT box FROM contacts")).rows[0].box;
		assert.ok(!box.includes(body.telegram));
		assert.ok(!box.includes(body.discord));
		const read = (who?: string) => post("contacts/read", { wallet }, who);
		const allowed = await read(friend);
		assert.equal(allowed.json().telegram, body.telegram);
		assert.equal(allowed.json().discord, body.discord);
		assert.match(String(allowed.headers["cache-control"]), /no-store/);
		assert.equal((await read()).statusCode, 403);
		assert.equal(
			(await post("contacts/save", { ...body, share: false }, owner))
				.statusCode,
			200,
		);
		assert.equal((await read(friend)).statusCode, 403);
		assert.equal((await read(owner)).json().share, false);
		assert.equal((await post("contacts/save", body, owner)).statusCode, 200);
		membership = [2, 1, 1];
		assert.equal((await read(friend)).statusCode, 403);
		membership = [2, 2, 1];
		assert.equal((await post("contacts/save", body, owner)).statusCode, 403);
		membership = [0, 1, 1];
		assert.equal((await read(friend)).statusCode, 403);
		membership = [1, 1, 3];
		assert.equal((await post("contacts/save", body, owner)).statusCode, 403);
		assert.equal((await read(friend)).statusCode, 403);
		assert.equal((await read(owner)).json().share, false);
		assert.equal(
			(
				await post(
					"contacts/save",
					{ ...body, telegram: "", discord: "", share: false },
					owner,
				)
			).statusCode,
			200,
		);
		assert.equal(
			(await pool.query("SELECT count(*) FROM contacts")).rows[0].count,
			"0",
		);
		await post("logout", {}, owner, origin, second);
		assert.equal((await read(owner)).statusCode, 403);
		// Closed requests disappear. A fresh request uses its own ledger time,
		// even when the applicant levels up after applying.
		const third = Keypair.random().publicKey();
		await persist(pool, n, 123, 123, [
			item("request", [viewer, 1, 0, false], 11),
		]);
		assert.deepEqual((await roster(pool, n, 1)).requests, []);
		const reapplied = "2026-01-01T00:01:00Z";
		await persist(pool, n, 124, 126, [
			{
				...item(
					"player",
					[third, { name: "TestC", xp: "100", guild: 0, generation: 0 }, 2],
					12,
				),
				ledger: 124,
			},
			{ ...item("request", [third, 1, 0, true], 13), ledger: 124 },
			{
				...item("request", [viewer, 1, 0, true], 14),
				ledger: 125,
				at: reapplied,
			},
			{
				...item(
					"player",
					[viewer, { name: "TestB", xp: "300", guild: 0, generation: 0 }, 3],
					15,
				),
				ledger: 126,
				at: "2026-01-01T00:02:00Z",
			},
		]);
		const pending = (await roster(pool, n, 1)).requests;
		assert.deepEqual(
			pending.map((r) => r.wallet),
			[third, viewer],
		);
		assert.equal(Date.parse(pending[1].appliedAt ?? ""), Date.parse(reapplied));
		assert.equal(pending[1].level, 3);
		await persist(pool, n, 127, 127, [
			{
				...item(
					"player",
					[third, { name: "TestC", xp: "100", guild: 0, generation: 1 }, 2],
					16,
				),
				ledger: 127,
			},
			{
				...item(
					"player",
					[viewer, { name: "TestB", xp: "300", guild: 2, generation: 1 }, 3],
					17,
				),
				ledger: 127,
			},
		]);
		assert.deepEqual((await roster(pool, n, 1)).requests, []);
		assert.equal((await roster(pool, other, 1)).requests.length, 1);
		// In one ledger the event ID decides which offer is current. Changing
		// roles preserves an offer, leaving and rejoining invalidates it.
		let nextId = 18;
		const guildEvent = (kind: string, ...data: unknown[]) => ({
			...item(kind, data, nextId++),
			ledger: 128,
		});
		const checkOffer = async (target: string | null, ...batch: Entry[]) => {
			await persist(pool, n, 128, 128, batch);
			const guild = (await app.inject("/api/guild/1")).json();
			assert.equal(guild.offer, target);
		};
		await checkOffer(
			third,
			guildEvent(
				"player",
				third,
				{ name: "TestC", xp: "100", guild: 1, generation: 2 },
				2,
			),
			guildEvent("role", third, 1, "Test team", 1),
			guildEvent("offer", 1, third),
			guildEvent("role", third, 1, "Test team", 2),
			guildEvent("offer", 2, viewer),
		);
		assert.equal((await roster(pool, other, 1)).offer, null);
		await checkOffer(null, guildEvent("offer", 1, null));
		await checkOffer(
			null,
			guildEvent("offer", 1, third),
			guildEvent("role", third, 1, "Test team", 0),
			guildEvent("left", third, 1, "Test team", wallet),
			guildEvent("role", third, 1, "Test team", 1),
			guildEvent(
				"player",
				third,
				{ name: "TestC", xp: "100", guild: 1, generation: 4 },
				2,
			),
		);
		await checkOffer(third, guildEvent("offer", 1, third));
		await checkOffer(null, guildEvent("leader", 1, "Test team", wallet, third));
	} finally {
		await app.close();
		await second.close();
		await pool.end();
	}
});
