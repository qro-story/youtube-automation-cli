# Multi-Channel ChannelContext Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add DB-backed multi-channel context and inject the selected project channel into Stage 1, Stage 2, and Stage 7 prompts through `--channel-context`.

**Architecture:** `app.db` owns channels, profiles, learning state, and `projects.channel_id`. The Tauri backend resolves a compact `ChannelContext`, writes a reproducible JSON snapshot under `output/channel_contexts/`, then appends `--channel-context PATH` to affected stage runs. Python stages accept `--channel` and `--channel-context`, load only the JSON snapshot in v1, and render compact channel guidance into prompts.

**Tech Stack:** SQLite migrations, Rust/Tauri `rusqlite` + `serde_json`, Python argparse, shared `yt_common` helper, pytest, Cargo tests.

---

## File Map

- Create `db/migrations/0003_channels.sql`: channel tables, default `maeumchapter` seed, nullable `projects.channel_id`.
- Modify `db/migrate.py`: make the `projects.channel_id` migration idempotent like `runs.project_id`.
- Modify `src-tauri/src/db.rs`: embed/apply migration 0003 with idempotent `ALTER TABLE`.
- Modify `src-tauri/src/commands.rs`: project channel selection, context resolver, snapshot injection, and spawn allowlist updates.
- Create `src/yt_common/channel_context.py`: load and render compact channel context blocks for stage prompts.
- Modify `src/yt_benchmarker/cli.py` and `src/yt_benchmarker/pass2_brief.py`: parse/load/inject channel context.
- Modify `src/yt_scriptwriter/cli.py` and `src/yt_scriptwriter/generate.py`: parse/load/inject channel context and include it in cache key.
- Modify `src/yt_thumbnailer/cli.py` and `src/yt_thumbnailer/generate_text.py`: parse/load/inject channel context and include it in text cache key.
- Update README files for `yt_common`, `yt_benchmarker`, `yt_scriptwriter`, and `yt_thumbnailer`.
- Add focused tests under `tests/db/`, `tests/yt_common/`, `tests/test_benchmarker/`, `tests/test_scriptwriter/`, and `tests/test_thumbnailer/`.

## Acceptance Criteria

- [ ] `db.migrate` creates `channels`, `channel_profiles`, `channel_learning_states`, preserves existing `projects`, and sets `schema_version=3`.
- [ ] New project creation stores a non-null `channel_id`, defaulting to `maeumchapter`.
- [ ] Legacy `projects.channel_id IS NULL` resolves default channel and marks a warning in the generated context.
- [ ] Invalid profile JSON fails before stage spawn or prompt generation.
- [ ] Stage 1 prompt includes target audience, pillars, weak topics, winning title patterns, and retention guidance.
- [ ] Stage 2 prompt includes voice and intro policy.
- [ ] Stage 7 prompt includes title/thumbnail packaging rules and remains packaging-only.
- [ ] CLI parser tests prove `--channel` and `--channel-context` are accepted by Stage 1/2/7.
- [ ] Tauri spawn validation accepts `--channel-context` only when the JSON file is inside `output/`.
- [ ] No live Claude/OpenAI call is required for verification.

## Tasks

### Task 1: DB Channel Schema

**Files:**
- Create: `db/migrations/0003_channels.sql`
- Modify: `db/migrate.py`
- Modify: `src-tauri/src/db.rs`
- Test: `tests/db/test_migrate_0003.py`

- [ ] **Step 1: Add failing migration tests**

Create tests that run `apply_all_migrations()` on a temp DB, assert the three channel tables exist, assert the default `maeumchapter` row exists, insert a pre-existing project before applying 0003 and verify it remains, and assert invalid repeat migration does not fail.

- [ ] **Step 2: Add 0003 SQL**

Create `channels`, `channel_profiles`, and `channel_learning_states`; add nullable `projects.channel_id`; seed `maeumchapter` plus one active profile and one learning-state row with valid JSON strings.

- [ ] **Step 3: Make Python migration idempotent**

When SQL contains `ADD COLUMN channel_id` and `projects.channel_id` already exists, strip only that `ALTER TABLE` line before `executescript`.

- [ ] **Step 4: Make Rust migration idempotent**

Embed `0003_channels.sql` and apply it through a helper that strips `ADD COLUMN channel_id` when the column already exists.

- [ ] **Step 5: Verify**

Run:

```bash
PYTHONPATH=src .venv/bin/python -m pytest tests/db/test_migrate.py tests/db/test_migrate_0002.py tests/db/test_migrate_0003.py
cargo test --manifest-path src-tauri/Cargo.toml db::tests
```

### Task 2: Tauri Channel Resolver and Spawn Injection

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: Add resolver tests**

Add unit tests for default channel resolution, legacy project fallback warning, invalid profile JSON error, and `--channel-context` validator acceptance for Stage 1/2/7.

- [ ] **Step 2: Store project channel**

Add `channel_slug: Option<String>` to `CreateProjectInput`, resolve it to `channels.id`, and insert `projects.channel_id` during project creation.

- [ ] **Step 3: Resolve compact ChannelContext**

Implement helpers that read channel identity, active profile, and latest learning state. Parse JSON columns into `serde_json::Value`; return clear errors for invalid profile JSON and empty defaults for missing learning state.

- [ ] **Step 4: Write snapshot under output boundary**

Before spawning `benchmarker`, `scriptwriter`, or `thumbnailer`, write `output/channel_contexts/run_<run_id>_<stage>.json` and append `--channel-context <snapshot>`, unless the caller already supplied `--channel-context`.

- [ ] **Step 5: Verify**

Run:

```bash
cargo test --manifest-path src-tauri/Cargo.toml commands::tests
```

### Task 3: Python Shared Context Loader

**Files:**
- Create: `src/yt_common/channel_context.py`
- Modify: `src/yt_common/README.md`
- Test: `tests/yt_common/test_channel_context.py`

- [ ] **Step 1: Add loader/render tests**

Test valid JSON object loading, missing path returning `None`, non-object JSON raising `ChannelContextError`, and rendered text containing channel, profile, and learning-state fields.

- [ ] **Step 2: Implement loader**

Expose `load_channel_context(path)` and `render_channel_context_block(context, stage)`. Keep DB loading out of Python v1; `--channel` is accepted for CLI compatibility but not resolved without `--channel-context`.

- [ ] **Step 3: Verify**

Run:

```bash
PYTHONPATH=src .venv/bin/python -m pytest tests/yt_common/test_channel_context.py
```

### Task 4: Stage 1 Prompt Injection

**Files:**
- Modify: `src/yt_benchmarker/cli.py`
- Modify: `src/yt_benchmarker/pass2_brief.py`
- Modify: `src/yt_benchmarker/README.md`
- Test: `tests/test_benchmarker/test_cli.py`
- Test: `tests/test_benchmarker/test_pass2_brief.py`

- [ ] **Step 1: Extend parser tests**

Assert `--channel maeumchapter` and `--channel-context path.json` parse without error and appear in `--help`.

- [ ] **Step 2: Pass context into Pass 2**

Load the context once in `_run_pipeline()` and pass `channel_context=...` into `generate_brief()`.

- [ ] **Step 3: Render channel guidance**

Append a compact `## ChannelContext` block in `_build_prompt()` containing target audience, pillars, weak topics, winning title patterns, retention issues, and retention goal.

- [ ] **Step 4: Verify**

Run:

```bash
PYTHONPATH=src .venv/bin/python -m pytest tests/test_benchmarker/test_cli.py tests/test_benchmarker/test_pass2_brief.py
```

### Task 5: Stage 2 Prompt Injection

**Files:**
- Modify: `src/yt_scriptwriter/cli.py`
- Modify: `src/yt_scriptwriter/generate.py`
- Modify: `src/yt_scriptwriter/README.md`
- Test: `tests/test_scriptwriter/test_cli.py`
- Test: `tests/test_scriptwriter/test_generate.py`

- [ ] **Step 1: Extend parser tests**

Assert `--channel` and `--channel-context` parse, and `--help` exposes them.

- [ ] **Step 2: Include context in cache hash**

Change `input_hash(brief, channel_context=None)` so different channel guidance invalidates script cache.

- [ ] **Step 3: Render script guidance**

Pass `channel_context` through `generate_script()`, `_generate_oneshot()`, `_build_prompt()`, and `render_user_prompt()`. Include voice, intro policy, avoid patterns, and retention goal.

- [ ] **Step 4: Verify**

Run:

```bash
PYTHONPATH=src .venv/bin/python -m pytest tests/test_scriptwriter/test_cli.py tests/test_scriptwriter/test_generate.py
```

### Task 6: Stage 7 Prompt Injection

**Files:**
- Modify: `src/yt_thumbnailer/cli.py`
- Modify: `src/yt_thumbnailer/generate_text.py`
- Modify: `src/yt_thumbnailer/README.md`
- Test: `tests/test_thumbnailer/test_cli.py`
- Test: `tests/test_thumbnailer/test_generate_text.py`

- [ ] **Step 1: Extend parser tests**

Assert `--channel` and `--channel-context` parse. Keep existing OpenAI key tests mocked/no-live.

- [ ] **Step 2: Include context in text cache key**

Change `_text_cache_key(brief, script, variants, channel_context=None)` so changed packaging guidance invalidates text candidate cache.

- [ ] **Step 3: Render packaging guidance**

Pass context into `generate_text_candidates()` and `render_user_prompt()`. Include title role, thumbnail role, avoid-repetition, channel voice, and examples/experiments.

- [ ] **Step 4: Verify**

Run:

```bash
PYTHONPATH=src .venv/bin/python -m pytest tests/test_thumbnailer/test_cli.py tests/test_thumbnailer/test_generate_text.py
```

### Task 7: Final Verification

**Files:**
- All files above

- [ ] **Step 1: Run focused Python suite**

```bash
PYTHONPATH=src .venv/bin/python -m pytest tests/db/test_migrate.py tests/db/test_migrate_0002.py tests/db/test_migrate_0003.py tests/yt_common/test_channel_context.py tests/test_benchmarker/test_cli.py tests/test_benchmarker/test_pass2_brief.py tests/test_scriptwriter/test_cli.py tests/test_scriptwriter/test_generate.py tests/test_thumbnailer/test_cli.py tests/test_thumbnailer/test_generate_text.py
```

- [ ] **Step 2: Run focused Rust suite**

```bash
cargo test --manifest-path src-tauri/Cargo.toml db::tests commands::tests
```

- [ ] **Step 3: Review diff**

Use `git diff --stat` and inspect changed files for accidental unrelated edits.

## Self-Review

- Spec coverage: DB source of truth, default channel, legacy fallback, invalid JSON hard error, stage prompt injection, CLI compatibility, and no live paid API verification all have tasks.
- Placeholder scan: no task uses TBD/fill-in language; every task names files and verification commands.
- Type consistency: Rust context is serialized JSON; Python consumes the same JSON object through `yt_common.channel_context`.
