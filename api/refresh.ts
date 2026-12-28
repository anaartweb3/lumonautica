import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { verify, server } from "../web/src/chain.ts";
import { reconcile, sync } from "./indexer.ts";
import { scope, type Deployment } from "./store.ts";

// Do not keep a transaction or connection open during RPCs. The lease expires
// after a hard function timeout. A late release cannot unlock another owner.
export function refresher(
	pool: Pool,
	n: Deployment,
	rpc = server,
	check: (n: Deployment) => Promise<void> = verify,
	compare = reconcile,
) {
	const key = scope(n);
	let pending: Promise<boolean> | undefined;
	async function run(daily: boolean) {
		const owner = randomUUID();
		const locked = await pool.query(
			`INSERT INTO index_runs(scope,owner,next_run) VALUES($1,$2,now()+interval '195 seconds')
			ON CONFLICT(scope) DO UPDATE SET owner=excluded.owner,next_run=excluded.next_run
			WHERE index_runs.next_run<=now() OR ($3 AND index_runs.owner IS NULL) RETURNING owner`,
			[key, owner, daily],
		);
		if (!locked.rowCount) return false;
		try {
			const deadline = Date.now() + 75000;
			await check(n);
			// A user read processes at most one range. The daily job covers quiet
			// periods and compares indexed totals against the current contract.
			if (daily)
				await pool.query("DELETE FROM web_sessions WHERE expires<=now()");
			for (let i = 0; i < (daily ? 32 : 1) && Date.now() < deadline; i++) {
				if (!(await sync(pool, n, rpc, 4000))) {
					if (daily) await compare(pool, n);
					return true;
				}
			}
			return false;
		} catch (error) {
			await pool.query(
				"UPDATE checkpoints SET touched='-infinity' WHERE scope=$1",
				[key],
			);
			throw error;
		} finally {
			await pool.query(
				"UPDATE index_runs SET owner=NULL,next_run=now()+interval '5 seconds' WHERE scope=$1 AND owner=$2",
				[key, owner],
			);
		}
	}
	return (daily = false) => {
		if (daily) return run(true);
		// Share a read's refresh across concurrent requests on a warm instance.
		pending ??= run(false).finally(() => {
			pending = undefined;
		});
		return pending;
	};
}
