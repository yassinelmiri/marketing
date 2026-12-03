CREATE TABLE IF NOT EXISTS workspace_presence (
  user_id INTEGER PRIMARY KEY REFERENCES user_profiles(id) ON DELETE CASCADE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_presence_last_seen_idx
  ON workspace_presence (last_seen_at DESC);
