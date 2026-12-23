CREATE TABLE community_world_games (
  id integer PRIMARY KEY, name text NOT NULL, year integer, thumbnail text,
  rank integer NOT NULL, average double precision, weighted double precision,
  votes integer NOT NULL, snapshot date NOT NULL,
  details jsonb, fetched_at timestamptz, retry_at timestamptz,
  copy jsonb, published_at timestamptz
);
CREATE INDEX world_rank ON community_world_games(snapshot, rank, id);
CREATE INDEX world_due ON community_world_games(fetched_at, retry_at);
CREATE TABLE community_world_settings (
  id integer PRIMARY KEY CHECK(id=1), snapshot date, downloaded_at timestamptz,
  auto_sync boolean, enrich boolean NOT NULL DEFAULT true,
  endpoint text, model text, secret text, bgg_secret text, next_request timestamptz
);
INSERT INTO community_world_settings(id) VALUES(1);
CREATE TABLE community_world_events (
  id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  kind text NOT NULL, success boolean NOT NULL, amount integer NOT NULL DEFAULT 0,
  bytes integer NOT NULL DEFAULT 0, note text NOT NULL DEFAULT ''
);
CREATE INDEX world_events_time ON community_world_events(created_at DESC);
