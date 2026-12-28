import { scValToNative, type rpc } from "@stellar/stellar-sdk";
import { setTimeout as sleep } from "node:timers/promises";
import { server, verify, read } from "../web/src/chain.ts";
import {
	database,
	initialize,
	persist,
	scope,
	type Entry,
	type Deployment,
} from "./store.ts";
import type { Guild, Player } from "../web/src/game.ts";
import { deployment } from "./config.ts";
import type { Pool } from "pg";

export function decode(n: Deployment, item: rpc.Api.EventResponse): Entry {
	const [version, kind] = item.topic.map((t) => scValToNative(t));
	if (
		item.contractId?.contractId() !== n.contract ||
		version !== "lumo_v1" ||
		item.inSuccessfulContractCall === false ||
		typeof kind !== "string"
	)
		throw Error("Unexpected event version");
	return {
		ledger: item.ledger,
		id: item.id,
		tx: item.txHash,
		at: item.ledgerClosedAt,
		kind,
		data: scValToNative(item.value),
	};
}
// A saturated range is split at whole ledger boundaries so a checkpoint never skips a partial ledger.
export async function sync(
	pool: Pool,
	n: Deployment,
	source = server,
	window: 200 | 4000 = 200,
) {
	const key = scope(n);
	const last = (
		await pool.query("SELECT ledger FROM checkpoints WHERE scope=$1", [key])
	).rows[0];
	const start = last ? Number(last.ledger) + 1 : n.first;
	const health = await source.getHealth();
	if (
		!Number.isSafeInteger(health.oldestLedger) ||
		!Number.isSafeInteger(health.latestLedger) ||
		start < health.oldestLedger ||
		start > health.latestLedger + 1
	)
		throw Error("Restore event backup before resuming");
	if (
		health.status !== "healthy" ||
		health.latestLedger < n.first ||
		health.oldestLedger > health.latestLedger
	)
		throw Error("Testnet unavailable");
	if (start === health.latestLedger + 1) {
		await pool.query("UPDATE checkpoints SET touched=now() WHERE scope=$1", [
			key,
		]);
		return false;
	}
	let end = Math.min(start + window - 1, health.latestLedger);
	for (;;) {
		const result = await source.getEvents({
			startLedger: start,
			endLedger: end + 1,
			filters: [{ type: "contract", contractIds: [n.contract] }],
			limit: 1000,
		});
		if (
			!Number.isSafeInteger(result.oldestLedger) ||
			!Number.isSafeInteger(result.latestLedger) ||
			result.oldestLedger > start ||
			result.latestLedger < end
		)
			throw Error("RPC history changed");
		if (result.events.length < 1000) {
			await persist(
				pool,
				n,
				start,
				end,
				result.events.map((ev) => decode(n, ev)),
				end === health.latestLedger,
			);
			return end < health.latestLedger;
		}
		if (start === end) throw Error("Ledger exceeds ingestion batch");
		end = Math.floor((start + end) / 2);
	}
}
export async function reconcile(pool: Pool, n: Deployment) {
	const key = scope(n);
	for (const table of ["current_players", "current_guilds"]) {
		const rows = await pool.query(
			`SELECT id,score FROM ${table} WHERE scope=$1 ORDER BY random() LIMIT 3`,
			[key],
		);
		for (const row of rows.rows) {
			const score =
				table === "current_players"
					? (await read<Player>(n, "player", row.id)).xp
					: (await read<Guild>(n, "guild", Number(row.id))).score;
			if (String(score) !== String(row.score)) throw Error("Totals differ");
		}
	}
}
if (import.meta.main) {
	const n = deployment();
	if (!n || !process.env.DATABASE_URL)
		throw Error(
			"Indexer requires an approved Testnet deployment and PostgreSQL",
		);
	const db = database(process.env.DATABASE_URL);
	await initialize(db);
	let pass = 0;
	for (;;) {
		try {
			if (pass % 60 === 0) await verify(n);
			if (await sync(db, n)) continue;
			if (++pass % 300 === 0) await reconcile(db, n);
			await sleep(5000);
		} catch {
			console.error(
				"Indexer paused. Check deployment, RPC history, totals and checkpoint.",
			);
			await sleep(30000);
		}
	}
}
