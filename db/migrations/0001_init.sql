-- youtube-automation app.db schema v1
-- Tables: runs, stage_runs, stage_outputs, cost_events, app_meta
-- WAL mode is set by the migration runner (PRAGMA cannot be inside CREATE).

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY,
  keyword TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  total_cost_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stage_runs (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  stage_order INTEGER NOT NULL,
  status TEXT NOT NULL,
  partial INTEGER NOT NULL DEFAULT 0,
  pid INTEGER,
  started_at INTEGER,
  ended_at INTEGER,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_stage_runs_run_id ON stage_runs(run_id);
CREATE INDEX IF NOT EXISTS idx_stage_runs_status ON stage_runs(status);

CREATE TABLE IF NOT EXISTS stage_outputs (
  id INTEGER PRIMARY KEY,
  stage_run_id INTEGER NOT NULL REFERENCES stage_runs(id) ON DELETE CASCADE,
  output_type TEXT NOT NULL,
  original_data_json TEXT NOT NULL,
  edited_data_json TEXT,
  user_edited INTEGER NOT NULL DEFAULT 0,
  file_path TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stage_outputs_stage_run_id ON stage_outputs(stage_run_id);
CREATE INDEX IF NOT EXISTS idx_stage_outputs_type ON stage_outputs(output_type);

CREATE TABLE IF NOT EXISTS cost_events (
  id INTEGER PRIMARY KEY,
  stage_run_id INTEGER NOT NULL REFERENCES stage_runs(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cents INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cost_events_stage_run_id ON cost_events(stage_run_id);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '1');
