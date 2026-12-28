-- Run once as the schema owner in the dedicated Testnet database.
-- The dashboard query editor sends the entire script as one prepared statement.
DO $$
BEGIN
CREATE TABLE IF NOT EXISTS game_events(
scope text NOT NULL,ledger bigint NOT NULL, id text NOT NULL, tx text NOT NULL, at timestamptz NOT NULL,
kind text NOT NULL,data jsonb NOT NULL, PRIMARY KEY(scope,tx,id),UNIQUE(scope,id));
CREATE INDEX IF NOT EXISTS by_kind ON game_events(scope,kind,(data->>0),ledger DESC,id DESC);
CREATE INDEX IF NOT EXISTS visits_by_planet ON game_events(scope,(data->>1),(data->>0)) WHERE kind='visit';
CREATE INDEX IF NOT EXISTS by_mentor ON game_events(scope,(data->>1),(data->>0),ledger DESC,id DESC) WHERE kind='mentor';
CREATE TABLE IF NOT EXISTS checkpoints(scope text PRIMARY KEY, ledger bigint NOT NULL, touched timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS contacts(scope text NOT NULL,wallet text NOT NULL,box bytea NOT NULL,PRIMARY KEY(scope,wallet));
CREATE OR REPLACE VIEW current_players AS SELECT DISTINCT ON(scope,data->>0)
scope,data->>0 id,data->1->>'name' AS name,(data->1->>'xp')::numeric AS score,
(data->1->>'guild')::int AS guild, (data->1->>'generation')::bigint AS generation,
(data->>2)::int AS level
FROM game_events WHERE kind='player' ORDER BY scope,data->>0,ledger DESC,id DESC;
CREATE OR REPLACE VIEW current_guilds AS SELECT DISTINCT ON(scope,data->>0)
scope,data->>0 id,data->>1 AS name,(data->>2)::numeric AS score,(data->>3)::int AS count,(data->>4)::boolean AS archived
FROM game_events WHERE kind='guild' ORDER BY scope,data->>0,ledger DESC,id DESC;

CREATE TABLE IF NOT EXISTS index_runs (
  scope text PRIMARY KEY, owner uuid, next_run timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS web_sessions (
  scope text NOT NULL, token_hash bytea NOT NULL, wallet text NOT NULL,
  challenge text, expires timestamptz NOT NULL, PRIMARY KEY(scope, token_hash)
);
CREATE INDEX IF NOT EXISTS session_expiry ON web_sessions(expires);
END;
$$;
