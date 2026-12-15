-- Tessyr Cloud Turso (libSQL) Schema

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  handle TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  bio TEXT CHECK(length(bio) <= 160) DEFAULT '',
  avatar_dna TEXT NOT NULL,
  merkle_root TEXT NOT NULL,
  unlocked_bitmask TEXT NOT NULL,
  rep_score INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bounties (
  bounty_id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  topic_tag TEXT NOT NULL,
  problem_json TEXT NOT NULL,
  stuck_line TEXT NOT NULL,
  reward_credits INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ghost_records (
  record_id TEXT PRIMARY KEY,
  cartridge_id TEXT NOT NULL,
  seed TEXT NOT NULL,
  user_id TEXT NOT NULL,
  total_ms INTEGER NOT NULL,
  trace_json TEXT NOT NULL,
  verified_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS merkle_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  merkle_root TEXT NOT NULL,
  unlocked_bitmask TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profiles_handle ON profiles(handle);
CREATE INDEX IF NOT EXISTS idx_bounties_status_topic ON bounties(status, topic_tag);
CREATE INDEX IF NOT EXISTS idx_ghosts_cartridge_seed ON ghost_records(cartridge_id, seed, total_ms);
