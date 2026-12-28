CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, community TEXT NOT NULL, server_id TEXT NOT NULL,
 player_id TEXT NOT NULL, display_name TEXT NOT NULL, name_at TEXT NOT NULL,
 UNIQUE(community, server_id, player_id)
);
CREATE TABLE IF NOT EXISTS observations (
 event_id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
 kind TEXT NOT NULL CHECK(kind IN ('login_confirmed','account_seen','score_only')),
 source TEXT NOT NULL CHECK(source IN ('manual','passive')),
 observed_at TEXT NOT NULL, received_at TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS observations_account_date ON observations(account_id, observed_at DESC, event_id DESC);
CREATE TABLE IF NOT EXISTS scores (
 event_id TEXT PRIMARY KEY REFERENCES observations(event_id),
 total INTEGER CHECK(total >= 0), generals INTEGER CHECK(generals >= 0),
 scientists INTEGER CHECK(scientists >= 0), rank INTEGER CHECK(rank >= 1)
);

