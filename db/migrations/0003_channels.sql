-- youtube-automation app.db schema v3
-- Adds channel identity, strategy profile, learning state, and projects.channel_id.

CREATE TABLE IF NOT EXISTS channels (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'youtube',
  platform_channel_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_channels_slug ON channels(slug);

CREATE TABLE IF NOT EXISTS channel_profiles (
  id INTEGER PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL,
  target_audience_json TEXT NOT NULL,
  voice_json TEXT NOT NULL,
  content_pillars_json TEXT NOT NULL,
  avoid_patterns_json TEXT NOT NULL,
  packaging_rules_json TEXT NOT NULL,
  script_rules_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_channel_profiles_channel_id ON channel_profiles(channel_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_channel_profiles_one_active
  ON channel_profiles(channel_id)
  WHERE active = 1;

CREATE TABLE IF NOT EXISTS channel_learning_states (
  id INTEGER PRIMARY KEY,
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL,
  top_topics_json TEXT NOT NULL,
  weak_topics_json TEXT NOT NULL,
  winning_title_patterns_json TEXT NOT NULL,
  retention_issues_json TEXT NOT NULL,
  recent_averages_json TEXT NOT NULL,
  next_experiments_json TEXT NOT NULL,
  source_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_channel_learning_states_channel_id
  ON channel_learning_states(channel_id, created_at DESC);

ALTER TABLE projects ADD COLUMN channel_id INTEGER REFERENCES channels(id);
CREATE INDEX IF NOT EXISTS idx_projects_channel_id ON projects(channel_id);

INSERT OR IGNORE INTO channels
  (slug, display_name, platform, platform_channel_id, created_at, updated_at)
VALUES
  ('maeumchapter', '마음챕터', 'youtube', NULL, strftime('%s','now'), strftime('%s','now'));

INSERT INTO channel_profiles
  (channel_id, schema_version, target_audience_json, voice_json,
   content_pillars_json, avoid_patterns_json, packaging_rules_json,
   script_rules_json, active, created_at, updated_at)
SELECT
  c.id,
  1,
  '["연애와 관계에서 자기 판단 기준이 필요한 한국어 시청자"]',
  '{"tone":"차분하지만 첫 문장은 분명하게 찌르는 상담형","avoid":["문학적인 제목","추상적인 심리학 설명으로 시작"]}',
  '["회피형/재회/연락 타이밍","모쏠/연애 시작","가스라이팅/자기 의심"]',
  '["~에 대하여","~를 알아봅니다","초반 정의 설명"]',
  '{"title_role":"구체적 행동 판단과 해석 약속","thumbnail_role":"감정, 의문, 자기 투영","avoid_repetition":true}',
  '{"retention_goal_avg_percentage":35,"intro_policy":"첫 15초 안에 현재 고민, 볼 이유, 얻을 기준을 제시하고 첫 포인트로 진입"}',
  1,
  strftime('%s','now'),
  strftime('%s','now')
FROM channels c
WHERE c.slug = 'maeumchapter'
  AND NOT EXISTS (
    SELECT 1
      FROM channel_profiles p
     WHERE p.channel_id = c.id
       AND p.active = 1
  );

INSERT INTO channel_learning_states
  (channel_id, schema_version, top_topics_json, weak_topics_json,
   winning_title_patterns_json, retention_issues_json, recent_averages_json,
   next_experiments_json, source_note, created_at, updated_at)
SELECT
  c.id,
  1,
  '["모쏠","회피형","재회","먼저 연락"]',
  '["추상적 감정 분석","문학적인 후회 주제"]',
  '["~직전에 나타나는 N가지 변화","~해도 되는 타이밍 N가지"]',
  '["초반 30~60초 이탈 가능성이 높음"]',
  '{"avg_view_duration":"0:45","avg_percentage_viewed":23.9}',
  '["회피형에게 먼저 연락해도 되는 타이밍 5가지"]',
  'initial seed',
  strftime('%s','now'),
  strftime('%s','now')
FROM channels c
WHERE c.slug = 'maeumchapter'
  AND NOT EXISTS (
    SELECT 1
      FROM channel_learning_states s
     WHERE s.channel_id = c.id
  );

UPDATE app_meta SET value='3' WHERE key='schema_version';
INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '3');
