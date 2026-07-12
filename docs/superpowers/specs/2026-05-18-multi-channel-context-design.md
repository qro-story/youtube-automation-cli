# Multi-Channel ChannelContext v1 — Design Spec

**Date**: 2026-05-18
**Scope**: Project-level channel selection + pipeline-wide ChannelContext injection for Stage 1, Stage 2, and Stage 7
**Decision**: app.db is the source of truth; seed JSON is import/export and test data only

## 1. Motivation

The current pipeline can generate briefs, scripts, and thumbnail assets, but the channel strategy lives outside the system. The feedback in `docs/youtube-automation-feedback-20260517.md` asks for channel-aware judgment: stronger early retention, better title and thumbnail patterns, and recurring use of performance learnings.

That judgment should not live inside Stage 7. Stage 7 is the thumbnail asset stage. A real director layer must be shared by the pipeline so that topic framing, script structure, and thumbnail packaging use the same channel strategy.

This v1 creates that shared layer without adding paid external API verification or automatic YouTube performance learning.

## 2. User-Level Model

When a project is created, the user chooses a channel. That channel stays attached to the project.

```
Project 생성
  -> channel_id 확정
  -> 모든 stage run 이 project.channel_id 상속
  -> Stage 1 / Stage 2 / Stage 7 이 같은 ChannelContext 사용
```

The current first channel is `maeumchapter` / `마음챕터`, but the data model must support more channels from the start.

## 3. Core Decisions

| Topic | Decision |
|---|---|
| Channel selection point | Project creation |
| Source of truth | `app.db` |
| Seed JSON role | Initial import, export, fixtures, CLI/dev fallback |
| Global meaning | The selected project's channel context is applied consistently across the pipeline |
| Stage 7 role | Thumbnail and packaging only, not the director owner |
| Required external API calls in tests | None |
| Automatic learning updates | Out of scope for v1 |

## 4. Data Model

Add channel-owned tables to `app.db`.

### 4.1 `channels`

Stores channel identity.

```text
id INTEGER PRIMARY KEY
slug TEXT NOT NULL UNIQUE
display_name TEXT NOT NULL
platform TEXT NOT NULL DEFAULT 'youtube'
platform_channel_id TEXT NULL
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

### 4.2 `channel_profiles`

Stores the human-approved, relatively stable strategy.

```text
id INTEGER PRIMARY KEY
channel_id INTEGER NOT NULL REFERENCES channels(id)
schema_version INTEGER NOT NULL
target_audience_json TEXT NOT NULL
voice_json TEXT NOT NULL
content_pillars_json TEXT NOT NULL
avoid_patterns_json TEXT NOT NULL
packaging_rules_json TEXT NOT NULL
script_rules_json TEXT NOT NULL
active INTEGER NOT NULL DEFAULT 1
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

Only one active profile per channel is used by v1. Historical rows can remain for future versioning.

### 4.3 `channel_learning_states`

Stores performance-derived and frequently changing strategy observations.

```text
id INTEGER PRIMARY KEY
channel_id INTEGER NOT NULL REFERENCES channels(id)
schema_version INTEGER NOT NULL
top_topics_json TEXT NOT NULL
weak_topics_json TEXT NOT NULL
winning_title_patterns_json TEXT NOT NULL
retention_issues_json TEXT NOT NULL
recent_averages_json TEXT NOT NULL
next_experiments_json TEXT NOT NULL
source_note TEXT NULL
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

v1 reads the latest row for the channel. It does not automatically create new learning rows from YouTube analytics.

### 4.4 `projects.channel_id`

Add nullable `channel_id` to `projects`.

Legacy projects may have `NULL`. New projects should default to the configured default channel, initially `maeumchapter`, unless the UI supplies another channel.

## 5. Seed JSON

Seed files initialize or export channel context, but do not replace the DB source of truth.

Recommended shape:

```json
{
  "schema_version": 1,
  "channel": {
    "slug": "maeumchapter",
    "display_name": "마음챕터",
    "platform": "youtube",
    "platform_channel_id": null
  },
  "profile": {
    "target_audience": ["연애와 관계에서 자기 판단 기준이 필요한 한국어 시청자"],
    "voice": {
      "tone": "차분하지만 첫 문장은 분명하게 찌르는 상담형",
      "avoid": ["문학적인 제목", "추상적인 심리학 설명으로 시작"]
    },
    "content_pillars": ["회피형/재회/연락 타이밍", "모쏠/연애 시작", "가스라이팅/자기 의심"],
    "avoid_patterns": ["~에 대하여", "~를 알아봅니다", "초반 정의 설명"],
    "packaging_rules": {
      "title_role": "구체적 행동 판단과 해석 약속",
      "thumbnail_role": "감정, 의문, 자기 투영",
      "avoid_repetition": true
    },
    "script_rules": {
      "retention_goal_avg_percentage": 35,
      "intro_policy": "첫 15초 안에 현재 고민, 볼 이유, 얻을 기준을 제시하고 첫 포인트로 진입"
    }
  },
  "learning_state": {
    "top_topics": ["모쏠", "회피형", "재회", "먼저 연락"],
    "weak_topics": ["추상적 감정 분석", "문학적인 후회 주제"],
    "winning_title_patterns": ["~직전에 나타나는 N가지 변화", "~해도 되는 타이밍 N가지"],
    "retention_issues": ["초반 30~60초 이탈 가능성이 높음"],
    "recent_averages": {
      "avg_view_duration": "0:45",
      "avg_percentage_viewed": 23.9
    },
    "next_experiments": ["회피형에게 먼저 연락해도 되는 타이밍 5가지"]
  }
}
```

## 6. ChannelContext Resolver

Add a shared resolver that loads and merges channel data.

Inputs:
- `project_id` for app-driven stage runs
- optional `channel_slug` for CLI-only use
- optional seed JSON path for fixture/dev fallback

Output:

```json
{
  "schema_version": 1,
  "channel": {
    "id": 1,
    "slug": "maeumchapter",
    "display_name": "마음챕터"
  },
  "profile": {
    "target_audience": [],
    "voice": {},
    "content_pillars": [],
    "avoid_patterns": [],
    "packaging_rules": {},
    "script_rules": {}
  },
  "learning_state": {
    "top_topics": [],
    "weak_topics": [],
    "winning_title_patterns": [],
    "retention_issues": [],
    "recent_averages": {},
    "next_experiments": []
  }
}
```

Error behavior:
- Missing project channel on a legacy project falls back to the default channel and records a warning in the stage progress event.
- Missing channel profile yields a hard error for new projects.
- Missing learning state is allowed; the resolver returns empty arrays/objects.
- Invalid JSON in profile/state rows is a hard error.

## 7. Stage Injection

### 7.1 Tauri spawn path

For app-launched runs, the backend resolves `project.channel_id` and passes a serialized context to each stage.

Preferred v1 transport:

```text
--channel-context PATH
```

The backend writes a temp JSON snapshot under the run output boundary and passes the path. This avoids oversized argv/env payloads and makes each run reproducible.

### 7.2 CLI-only path

Each affected CLI accepts:

```bash
--channel SLUG
--channel-context PATH
```

Rules:
- `--channel-context` wins when both are provided.
- `--channel` loads from DB if DB access is configured.
- If neither is supplied, current behavior remains valid and the stage uses no channel context.

### 7.3 Stage 1: `yt-benchmarker`

Stage 1 uses ChannelContext when generating the brief.

Prompt additions:
- target audience and content pillars
- weak topics to avoid for now
- winning title patterns
- retention goal and current issue summary

Expected effect:
- brief topic angle becomes channel-aware
- `video_proposal.title_primary` favors known winning patterns
- `analysis` includes a compact channel-fit note

### 7.4 Stage 2: `yt-scriptwriter`

Stage 2 uses ChannelContext when rendering the script prompt.

Prompt additions:
- channel voice
- intro policy
- retention target
- avoid patterns for slow openings and abstract definitions

Expected effect:
- first 15 seconds are more direct
- first point starts earlier
- tone stays consistent with the selected channel

### 7.5 Stage 7: `yt-thumbnailer`

Stage 7 remains a thumbnail asset stage.

Prompt additions:
- thumbnail role
- title role
- avoid title/thumbnail repetition rule
- channel voice and packaging examples

Expected effect:
- `main_text` and `sub_label` better match the selected channel
- image prompts reflect channel tone
- Stage 7 does not create a full director report in this v1

## 8. Testing and Acceptance Criteria

Required verification uses local tests only.

- DB migration test creates channel tables and preserves existing project rows.
- Project creation test stores `channel_id`.
- Legacy project test allows `channel_id = NULL` and resolves the default channel with a warning.
- ChannelContext resolver test merges channel, active profile, and latest learning state.
- Invalid profile JSON test fails clearly.
- Stage 1 prompt-render test proves ChannelContext fields appear in the prompt.
- Stage 2 prompt-render test proves intro policy and voice appear in the prompt.
- Stage 7 prompt-render test proves packaging rules appear in the prompt.
- CLI parser tests accept `--channel` and `--channel-context`.

Paid calls are not part of acceptance:
- No required Claude CLI live call.
- No required OpenAI image API call.
- Existing integration smoke tests remain opt-in.

## 9. Non-Goals

- Automatic YouTube analytics import
- Automatic `channel_learning_states` update
- Approval workflow for learning-state changes
- Full channel management UI
- Making Stage 7 a director agent
- Rewriting existing stages around a new orchestration engine
- Running paid external APIs as required verification

## 10. Implementation Slices

1. DB migration and seed/import helper
2. Project creation channel selection and default channel behavior
3. Shared ChannelContext resolver
4. Tauri spawn snapshot injection
5. Stage 1 prompt and CLI support
6. Stage 2 prompt and CLI support
7. Stage 7 prompt and CLI support
8. Focused local tests

The first implementation plan should keep these slices thin. The goal is to prove the context path end to end before adding analytics import or learning updates.

## 11. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Channel strategy becomes too global and ignores per-video intent | Keep ChannelContext as guidance, not hard replacement for brief/script inputs |
| DB-only context makes CLI tests hard | Support seed JSON and `--channel-context PATH` fixtures |
| Stage prompts become bloated | Pass compact context summaries, not raw analytics dumps |
| Legacy projects break | Allow nullable `projects.channel_id` and default fallback |
| Stage 7 scope expands again | Explicitly limit Stage 7 to thumbnail/packaging prompt influence |

## 12. Success Definition

This design is successful when a project created for `마음챕터` causes Stage 1, Stage 2, and Stage 7 prompt rendering to include the same channel-specific strategy without requiring any live Claude or OpenAI calls.

