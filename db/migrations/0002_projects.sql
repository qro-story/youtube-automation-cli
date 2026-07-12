-- youtube-automation app.db schema v2
-- Adds projects (UI 1차 시민) + runs.project_id FK

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  query TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_projects_pinned ON projects(pinned, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_archived ON projects(archived);

-- runs 에 project_id 추가 (NULL 허용 — 외부 CLI 직접 실행은 project 없음)
-- SQLite 는 ALTER TABLE ADD COLUMN 만 지원 (REFERENCES 직접 추가 불가),
-- 따라서 새 컬럼만 추가하고 외래키 제약은 향후 마이그레이션에서 새 테이블 swap 으로.
ALTER TABLE runs ADD COLUMN project_id INTEGER REFERENCES projects(id);
CREATE INDEX IF NOT EXISTS idx_runs_project_id ON runs(project_id);

UPDATE app_meta SET value='2' WHERE key='schema_version';
INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '2');
