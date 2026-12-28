import { readFile } from "node:fs/promises";
import pg from "pg";
import { asJson } from "../web/src/chain.ts";
import type { Network } from "../web/src/game.ts";

export type Entry = {
	ledger: number;
	id: string;
	tx: string;
	at: string;
	kind: string;
	data: unknown;
};
export type Deployment = Network & { first: number };
export function scope(n: Deployment) {
	return `testnet:${n.contract}:${n.first}`;
}
export function database(url: string, hosted = false) {
	const where = new URL(url);
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(where.hostname);
	const modes = where.searchParams.getAll("sslmode");
	const neon = where.hostname.endsWith(".neon.tech");
	if (
		!["postgres:", "postgresql:"].includes(where.protocol) ||
		!where.hostname ||
		!where.pathname.slice(1) ||
		(hosted && (local || !where.username || !where.password)) ||
		[...where.searchParams.keys()].some(
			(k) => !["sslmode", "channel_binding"].includes(k),
		) ||
		(local &&
			(modes.length > 1 ||
				![undefined, "disable", "require", "verify-full"].includes(
					modes[0],
				))) ||
		(!local &&
			(modes.length !== 1 ||
				(modes[0] !== "verify-full" && !(neon && modes[0] === "require"))))
	)
		throw Error("PostgreSQL requires verified TLS outside localhost");
	// Neon supplies sslmode=require. Set TLS explicitly and exclude libpq
	// parameters so the connection string cannot override certificate checks.
	const binding = where.searchParams.get("channel_binding") === "require";
	where.search = "";
	const pool = new pg.Pool({
		connectionString: where.href,
		ssl:
			!local || modes[0] === "verify-full" || modes[0] === "require"
				? { rejectUnauthorized: true }
				: false,
		enableChannelBinding: binding,
		max: hosted ? 3 : 5,
		idleTimeoutMillis: 5000,
		allowExitOnIdle: true,
		// Transaction poolers may reject session-level startup parameters.
		...(hosted || neon ? { query_timeout: 6000 } : { statement_timeout: 5000 }),
		connectionTimeoutMillis: 5000,
	});
	pool.on("error", () => console.error("Idle database connection closed"));
	return pool;
}
export async function initialize(pool: pg.Pool) {
	await pool.query(
		await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
	);
}
export async function persist(
	pool: pg.Pool,
	n: Deployment,
	start: number,
	end: number,
	events: Entry[],
	caughtUp = true,
) {
	const con = await pool.connect(),
		key = scope(n);
	try {
		await con.query("BEGIN");
		await con.query(
			"INSERT INTO checkpoints(scope,ledger) VALUES($1,$2) ON CONFLICT DO NOTHING",
			[key, n.first - 1],
		);
		const last = Number(
			(
				await con.query(
					"SELECT ledger FROM checkpoints WHERE scope=$1 FOR UPDATE",
					[key],
				)
			).rows[0].ledger,
		);
		if (start > last + 1 || end < start || start < n.first)
			throw Error("Index range gap");
		for (const item of events) {
			if (item.ledger < start || item.ledger > end) throw Error("Out of range");
		}
		if (events.length)
			await con.query(
				`INSERT INTO game_events(scope,ledger,id,tx,at,kind,data)
			 SELECT $1,ledger,id,tx,at,kind,data FROM jsonb_to_recordset($2::jsonb)
			 AS e(ledger bigint,id text,tx text,at timestamptz,kind text,data jsonb)
			 ON CONFLICT(scope,tx,id) DO NOTHING`,
				[key, asJson(events)],
			);
		await con.query(
			`UPDATE checkpoints SET ledger=$2,
			 touched=CASE WHEN $3 THEN now() ELSE '-infinity'::timestamptz END
			 WHERE scope=$1 AND ledger <= $2`,
			[key, end, caughtUp],
		);
		await con.query("COMMIT");
	} catch (err) {
		await con.query("ROLLBACK");
		throw err;
	} finally {
		con.release();
	}
}
export async function rankings(
	pool: pg.Pool,
	n: Deployment,
	group: string,
	offset: number,
	q: string,
	own: string,
) {
	const source =
		group === "players"
			? "SELECT id,name,score,level,0 AS count FROM current_players WHERE scope=$1"
			: "SELECT id,name,score,count FROM current_guilds WHERE scope=$1 AND NOT archived";
	const order = group === "players" ? "id" : "id::bigint";
	const key = scope(n);
	const result = await pool.query(
		`
 WITH ranked AS (SELECT *,rank() OVER(ORDER BY score DESC) AS rank FROM (${source}) a),
 page AS (SELECT * FROM ranked WHERE strpos(lower(name),lower($2))>0 ORDER BY score DESC,${order} OFFSET $3 LIMIT 21)
 SELECT ledger, touched<now()-interval '30 seconds' AS stale,
 coalesce((SELECT json_agg(page ORDER BY score DESC,${order}) FROM page),'[]') AS rows,
 (SELECT row_to_json(ranked) FROM ranked WHERE id=$4) AS own
 FROM checkpoints WHERE scope=$1`,
		[key, q, offset, own],
	);
	return result.rows[0] ?? { rows: [], stale: true, ledger: n.first - 1 };
}
export async function planetVisitors(pool: pg.Pool, n: Deployment, id: number) {
	// Read the first-visit events and their checkpoint in the same snapshot.
	const result = await pool.query(
		`SELECT ledger, touched<now()-interval '30 seconds' AS stale,
		 (SELECT count(DISTINCT data->>0)::int FROM game_events
		  WHERE scope=$1 AND kind='visit' AND data->>1=$2) AS visitors
		 FROM checkpoints WHERE scope=$1 AND ledger >= $3`,
		[scope(n), String(id), n.first],
	);
	return result.rows[0] ?? null;
}
// A learner's monotonically increasing request ID distinguishes a replacement
// request from an old one. Read both sides and the checkpoint in one snapshot.
export async function mentorship(
	pool: pg.Pool,
	n: Deployment,
	wallet: string,
	inbox = 0,
	page = 0,
) {
	const result = await pool.query(
		`
      WITH latest AS (
        SELECT DISTINCT ON (data->>0,data->>1)
          data->>0 AS learner, data->>1 AS mentor, (data->>2)::bigint AS serial,
          (data->>3)::int AS state, at, ledger, id
        FROM game_events WHERE scope=$1 AND kind='mentor' AND (data->>0=$2 OR data->>1=$2)
        ORDER BY data->>0,data->>1,ledger DESC,id DESC
      ), links AS (
        SELECT p.id AS wallet,p.name,p.level,l.serial AS request,l.at,
          l.state=2 AS active,l.learner=$2 AS outgoing,l.ledger,l.id
        FROM latest l JOIN current_players p ON p.scope=$1 AND
          p.id=CASE WHEN l.learner=$2 THEN l.mentor ELSE l.learner END
        WHERE l.state>0
      )
      SELECT ledger, touched<now()-interval '30 seconds' AS stale,
        (SELECT count(*)::int FROM links WHERE NOT outgoing AND NOT active) AS pending,
        (SELECT count(*)::int FROM links WHERE NOT outgoing AND active) AS total,
        COALESCE((SELECT json_agg(l ORDER BY request) FROM links l WHERE outgoing),'[]') AS outgoing,
        COALESCE((SELECT json_agg(l ORDER BY ledger,id) FROM
          (SELECT * FROM links WHERE NOT outgoing AND NOT active ORDER BY ledger,id LIMIT 5 OFFSET $3) l),'[]') AS inbox,
        COALESCE((SELECT json_agg(l ORDER BY ledger,id) FROM
          (SELECT * FROM links WHERE NOT outgoing AND active ORDER BY ledger,id LIMIT 3 OFFSET $4) l),'[]') AS learners
      FROM checkpoints WHERE scope=$1`,
		[scope(n), wallet, inbox * 5, page * 3],
	);
	return result.rows[0] ?? null;
}

export async function roster(pool: pg.Pool, n: Deployment, id: number) {
	// A new offer (including cancellation), acceptance or archive supersedes
	// earlier offers. A recipient who leaves and rejoins loses the old offer.
	const result = await pool.query(
		`
 WITH last AS (SELECT DISTINCT ON(kind,data->>0) kind,data,at,ledger,id FROM game_events WHERE scope=$1
 AND kind IN ('role','request') AND data->>1=$2 ORDER BY kind,data->>0,ledger DESC,id DESC),
 entries AS (
   SELECT kind,p.id AS wallet,p.name,p.level,CASE WHEN kind='role' THEN (data->>3)::int ELSE 0 END AS role,
    CASE WHEN kind='request' THEN at END AS "appliedAt"
   FROM last JOIN current_players p ON p.scope=$1 AND p.id=last.data->>0
   WHERE (kind='role' AND p.guild=$2::int AND data->>3!='0') OR
    (kind='request' AND data->>3='true' AND p.guild=0 AND data->>2=p.generation::text)
   ORDER BY last.ledger,last.id
 ), transfer AS (
   SELECT kind,data->>1 AS target,ledger,id FROM game_events
   WHERE scope=$1 AND kind IN ('offer','leader','archive') AND data->>0=$2
   ORDER BY ledger DESC,id DESC LIMIT 1
 )
 SELECT touched<now()-interval '30 seconds' AS stale,
  (SELECT t.target FROM transfer t WHERE t.kind='offer'
    AND EXISTS (SELECT 1 FROM entries WHERE kind='role' AND wallet=t.target AND role IN (1,2))
    AND NOT EXISTS (SELECT 1 FROM game_events e WHERE e.scope=$1 AND e.kind='left'
      AND e.data->>0=t.target AND e.data->>1=$2 AND (e.ledger,e.id)>(t.ledger,t.id))) AS offer,
  coalesce((SELECT json_agg(entries) FROM entries),'[]') AS entries
 FROM checkpoints WHERE scope=$1`,
		[scope(n), String(id)],
	);
	const rows: {
		kind: string;
		wallet: string;
		name: string;
		level: number;
		role: number;
		appliedAt: string | null;
	}[] = result.rows[0]?.entries ?? [];
	return {
		members: rows.filter((r) => r.kind === "role"),
		requests: rows.filter((r) => r.kind === "request"),
		offer: result.rows[0]?.offer ?? null,
		stale: result.rows[0]?.stale ?? true,
	};
}
export async function history(pool: pg.Pool, n: Deployment, wallet: string) {
	return (
		await pool.query(
			"SELECT kind,at,data FROM game_events WHERE scope=$1 AND data->>0=$2 AND kind IN ('joined','left','role') ORDER BY ledger DESC,id DESC LIMIT 100",
			[scope(n), wallet],
		)
	).rows;
}
