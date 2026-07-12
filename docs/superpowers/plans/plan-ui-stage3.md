# Stage 3 TTS UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Stage 3 TTS canvas so a script can be selected, synthesized, reviewed with audio/cues, and sent to Stage 6.

**Architecture:** Add a small read-only/file backend surface and a frontend-heavy SolidJS canvas. Shared stage primitives live under `frontend/src/views/common`, while Stage 3 keeps audio parsing, state, sheet, and review UI under `frontend/src/views/stage3`.

**Tech Stack:** Rust + Tauri v2 + rusqlite, SolidJS + Vitest, existing `yt-tts` CLI and JSON-line events.

---

## File Structure

- Modify: `src-tauri/src/commands.rs` for `list_recent_scripts`, `list_recent_audio_packs`, and `read_audio_meta`
- Modify: `src-tauri/src/lib.rs` to register the commands
- Modify: `frontend/src/api/types.ts` and `frontend/src/api/commands.ts` for typed wrappers
- Create: `frontend/src/views/common/SourcePicker.tsx`
- Create: `frontend/src/views/common/StagePrimitives.tsx`
- Create: `frontend/src/views/stage3/Stage3Canvas.tsx`
- Create: `frontend/src/views/stage3/NewRunSheet.tsx`
- Create: `frontend/src/views/stage3/AudioReview.tsx`
- Create: `frontend/src/views/stage3/store/tts.ts`
- Create: `frontend/src/views/stage3/lib/parseAudioMeta.ts`
- Create: `frontend/src/views/stage3/lib/parseAudioMeta.test.ts`
- Modify: `frontend/src/App.tsx` to route stage 3
- Modify: `frontend/src/styles/components.css` for shared stage layout and waveform rows

## Tasks

### Task 1: Backend Commands

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add command tests**

```rust
#[test]
fn stage3_recent_audio_query_filters_completed_tts() {
    let rows = recent_outputs_for_stage_sql("tts", "audio_pack", 5).unwrap();
    assert!(rows.sql.contains("sr.stage = ?1"));
    assert!(rows.sql.contains("so.output_type = ?2"));
    assert_eq!(rows.limit, 5);
}
```

- [ ] **Step 2: Run failing Rust test**

Run: `cd src-tauri && cargo test stage3_recent_audio_query_filters_completed_tts`
Expected: FAIL because `recent_outputs_for_stage_sql` does not exist.

- [ ] **Step 3: Implement command surface**

```rust
#[derive(Debug, Serialize)]
pub struct RecentStageAsset {
    pub id: i64,
    pub run_id: i64,
    pub stage_run_id: i64,
    pub title: String,
    pub brief_id: Option<String>,
    pub file_path: String,
    pub created_at: i64,
    pub meta_json: String,
}

#[tauri::command]
pub async fn list_recent_scripts(db: State<'_, Arc<Db>>, limit: u32) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(db, "scriptwriter", "scriptwriter_script", limit).await
}

#[tauri::command]
pub async fn list_recent_audio_packs(db: State<'_, Arc<Db>>, limit: u32) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(db, "tts", "audio", limit).await
}

#[tauri::command]
pub async fn read_audio_meta(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage3").await
}
```

- [ ] **Step 4: Register commands**

Run: `rg -n "list_recent_audio_packs|read_audio_meta" src-tauri/src/lib.rs`
Expected: each command appears in `tauri::generate_handler!`.

- [ ] **Step 5: Verify**

Run: `cd src-tauri && cargo test`
Expected: PASS.

### Task 2: Parser And Store

**Files:**
- Create: `frontend/src/views/stage3/lib/parseAudioMeta.ts`
- Create: `frontend/src/views/stage3/lib/parseAudioMeta.test.ts`
- Create: `frontend/src/views/stage3/store/tts.ts`

- [ ] **Step 1: Write parser test**

```ts
import { describe, expect, it } from "vitest";
import { parseAudioMeta, parseSrt } from "./parseAudioMeta";

describe("parseAudioMeta", () => {
  it("extracts duration, voice, and cue rows", () => {
    const meta = parseAudioMeta(JSON.stringify({ brief_id: "b1", voice: "nova", duration_s: 472.3 }));
    const cues = parseSrt("1\n00:00:01,000 --> 00:00:03,000\n첫 문장\n");
    expect(meta.voice).toBe("nova");
    expect(meta.duration_s).toBe(472.3);
    expect(cues[0].text).toBe("첫 문장");
  });
});
```

- [ ] **Step 2: Run failing test**

Run: `cd frontend && pnpm test -- src/views/stage3/lib/parseAudioMeta.test.ts`
Expected: FAIL because parser files do not exist.

- [ ] **Step 3: Implement parser and store**

```ts
export interface AudioMeta { brief_id: string; voice: string; duration_s: number; model?: string; cost_cents?: number; }
export interface Cue { index: number; start_s: number; end_s: number; text: string; }

export function parseAudioMeta(raw: string): AudioMeta {
  const data = JSON.parse(raw) as Partial<AudioMeta>;
  return { brief_id: String(data.brief_id ?? ""), voice: String(data.voice ?? "nova"), duration_s: Number(data.duration_s ?? 0), model: data.model, cost_cents: data.cost_cents };
}
```

- [ ] **Step 4: Verify frontend parser**

Run: `cd frontend && pnpm test -- src/views/stage3/lib/parseAudioMeta.test.ts`
Expected: PASS.

### Task 3: New Run Sheet

**Files:**
- Create: `frontend/src/views/stage3/NewRunSheet.tsx`
- Create: `frontend/src/views/common/SourcePicker.tsx`
- Create: `frontend/src/views/common/StagePrimitives.tsx`

- [ ] **Step 1: Implement SourcePicker and TTS sheet**

```tsx
<SourcePicker
  label="Script"
  stageType="script"
  selectedId={selectedScript()?.id ?? null}
  sources={scripts()}
  onSelect={setSelectedScript}
/>
```

- [ ] **Step 2: Include fixed v1 controls**

Use voice select `nova/alloy/echo/fable/onyx/shimmer`, model radio `tts-1/tts-1-hd`, speed input, language `ko`, and cache toggles for `--no-tts-cache`, `--no-align-cache`, and `--no-cache`.

- [ ] **Step 3: Verify TypeScript**

Run: `cd frontend && pnpm exec tsc --noEmit`
Expected: PASS.

### Task 4: Audio Review

**Files:**
- Create: `frontend/src/views/stage3/AudioReview.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: Implement complete and generating review states**

```tsx
<AudioReview
  mode="complete"
  title="Stage 3 · TTS"
  meta={audioMeta()}
  cues={cues()}
  onRegenerate={() => setSheetOpen(true)}
  onSendToStage6={sendToStage6}
/>
```

- [ ] **Step 2: Render waveform and cue rail**

Use deterministic amplitude bars from cue index, blueprint bars for waveform body, amber only for playhead/current cue, and a 260px cue rail.

- [ ] **Step 3: Verify UI tests**

Run: `cd frontend && pnpm test`
Expected: PASS.

### Task 5: Canvas Routing And Handoff

**Files:**
- Create: `frontend/src/views/stage3/Stage3Canvas.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/router.tsx`

- [ ] **Step 1: Implement 4-state canvas branch**

```tsx
<Switch fallback={<NewRunSheet open onOpenChange={setOpen} />}>
  <Match when={latestRun()?.status === "running"}><AudioReview mode="generating" /></Match>
  <Match when={latestRun()?.status === "completed"}><AudioReview mode="complete" /></Match>
  <Match when={latestRun()?.status === "failed"}><AudioReview mode="error" /></Match>
</Switch>
```

- [ ] **Step 2: Implement send to Stage 6 prefill signal**

Set `stage6InitialSources.audioPack` and call `goStage(projectId, 6)`.

- [ ] **Step 3: Verify**

Run: `cd frontend && pnpm test && pnpm run build`
Expected: PASS.

## Self-Review

- Spec coverage: SourcePicker, CostChip, CacheBadge, two-step TTS/alignment progress, waveform, cue rail, Now Playing, regenerate sheet prefill, and Send to Stage 6 are covered.
- V2 exclusions: partial alignment retry UI, cue editing, cue keyboard shortcuts beyond space/arrow, and external deep links are excluded.
- Type consistency: `RecentStageAsset`, `AudioMeta`, and `Cue` are the only Stage 3 data contracts consumed by the UI.
