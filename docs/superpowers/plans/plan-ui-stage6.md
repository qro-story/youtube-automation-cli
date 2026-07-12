# Stage 6 Editor UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Stage 6 Editor canvas so image and audio packs can render draft/final video, show long-running render progress, review the video, and hand final assets to Stage 7.

**Architecture:** Stage 6 is the convergence UI. It uses dual SourcePickers, a dependency check command, long-form render progress components, and a video review screen while preserving free cross-stage navigation.

**Tech Stack:** Rust + Tauri v2 + rusqlite, SolidJS + Vitest, existing `yt-editor` CLI and Remotion output.

---

## File Structure

- Modify: `src-tauri/src/commands.rs` for `list_recent_finals`, `check_dependencies`, `read_final_meta`, and `read_video_file`
- Modify: `src-tauri/src/lib.rs`
- Modify: `frontend/src/api/types.ts` and `frontend/src/api/commands.ts`
- Create: `frontend/src/views/stage6/Stage6Canvas.tsx`
- Create: `frontend/src/views/stage6/NewRunSheet.tsx`
- Create: `frontend/src/views/stage6/RenderProgress.tsx`
- Create: `frontend/src/views/stage6/VideoReview.tsx`
- Create: `frontend/src/views/stage6/components/DependencyCheck.tsx`
- Create: `frontend/src/views/stage6/components/RenderProgressBar.tsx`
- Create: `frontend/src/views/stage6/components/SubPhaseChecklist.tsx`
- Create: `frontend/src/views/stage6/components/RecentLogTail.tsx`
- Create: `frontend/src/views/stage6/components/SceneTimeline.tsx`
- Create: `frontend/src/views/stage6/store/render.ts`
- Create: `frontend/src/views/stage6/lib/parseRenderEvent.ts`
- Create: `frontend/src/views/stage6/lib/parseRenderEvent.test.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/styles/components.css`

## Tasks

### Task 1: Backend Commands

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add dependency status test**

```rust
#[test]
fn dependency_status_shape_contains_required_tools() {
    let names = dependency_names_for_test();
    assert_eq!(names, vec!["node", "npx", "ffprobe"]);
}
```

- [ ] **Step 2: Run failing test**

Run: `cd src-tauri && cargo test dependency_status_shape_contains_required_tools`
Expected: FAIL because `dependency_names_for_test` does not exist.

- [ ] **Step 3: Implement commands**

```rust
#[derive(Debug, Serialize)]
pub struct DependencyStatus { pub node: bool, pub npx: bool, pub ffprobe: bool }

#[tauri::command]
pub async fn check_dependencies() -> Result<DependencyStatus, String> {
    Ok(DependencyStatus { node: command_exists("node"), npx: command_exists("npx"), ffprobe: command_exists("ffprobe") })
}

#[tauri::command]
pub async fn list_recent_finals(db: State<'_, Arc<Db>>, limit: u32) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(db, "editor", "video", limit).await
}

#[tauri::command]
pub async fn read_final_meta(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage6").await
}
```

- [ ] **Step 4: Verify**

Run: `cd src-tauri && cargo test`
Expected: PASS.

### Task 2: Render Event Parser

**Files:**
- Create: `frontend/src/views/stage6/lib/parseRenderEvent.ts`
- Create: `frontend/src/views/stage6/lib/parseRenderEvent.test.ts`

- [ ] **Step 1: Write parser test**

```ts
import { describe, expect, it } from "vitest";
import { parseRenderEvent } from "./parseRenderEvent";

describe("parseRenderEvent", () => {
  it("maps percent progress to rendering_frames phase", () => {
    const state = parseRenderEvent({ event: "progress", stage: "editor", scene: 38, total: 100, message: "Rendering 38%" });
    expect(state.percent).toBe(38);
    expect(state.currentPhase).toBe("rendering_frames");
  });
});
```

- [ ] **Step 2: Run failing test**

Run: `cd frontend && pnpm test -- src/views/stage6/lib/parseRenderEvent.test.ts`
Expected: FAIL because parser files do not exist.

- [ ] **Step 3: Implement parser**

```ts
export interface RenderProgressState { percent: number; currentPhase: string; message: string; }
export function parseRenderEvent(ev: Record<string, unknown>): RenderProgressState {
  const percent = typeof ev.scene === "number" && ev.total === 100 ? ev.scene : 0;
  return { percent, currentPhase: percent > 0 ? "rendering_frames" : "prepare_props", message: String(ev.message ?? "") };
}
```

- [ ] **Step 4: Verify parser**

Run: `cd frontend && pnpm test -- src/views/stage6/lib/parseRenderEvent.test.ts`
Expected: PASS.

### Task 3: New Run Sheet

**Files:**
- Create: `frontend/src/views/stage6/NewRunSheet.tsx`
- Create: `frontend/src/views/stage6/components/DependencyCheck.tsx`

- [ ] **Step 1: Implement dual source pickers**

Use `<SourcePicker stageType="image_pack">` and `<SourcePicker stageType="audio_pack">`. When an image pack has a `brief_id`, auto-select the matching audio pack. If the IDs differ, show an amber warning with `[Continue anyway]`.

- [ ] **Step 2: Implement draft/final controls**

Use aspect radio `9:16/16:9`, quality radio `draft/final`, FPS input, no-burn-in checkbox, output dir, and remotion dir.

- [ ] **Step 3: Verify TypeScript**

Run: `cd frontend && pnpm exec tsc --noEmit`
Expected: PASS.

### Task 4: Render Progress

**Files:**
- Create: `frontend/src/views/stage6/RenderProgress.tsx`
- Create: `frontend/src/views/stage6/components/RenderProgressBar.tsx`
- Create: `frontend/src/views/stage6/components/SubPhaseChecklist.tsx`
- Create: `frontend/src/views/stage6/components/RecentLogTail.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: Implement long-running progress screen**

Render percent bar with scanline, current step, ETA, start distance, six sub-phases, recent log tail, and brick cancel button.

- [ ] **Step 2: Keep it inline**

Render progress inside the main canvas, not a modal, so stage rail navigation remains usable.

- [ ] **Step 3: Verify frontend**

Run: `cd frontend && pnpm test`
Expected: PASS.

### Task 5: Video Review And Handoff

**Files:**
- Create: `frontend/src/views/stage6/VideoReview.tsx`
- Create: `frontend/src/views/stage6/components/SceneTimeline.tsx`
- Create: `frontend/src/views/stage6/Stage6Canvas.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Implement video review**

Render video element, scrubber, proportional scene timeline, cue rail summary, draft pill for draft output, `[Re-render as final]`, and `[Send to Stage 7 ->]`.

- [ ] **Step 2: Implement send to Stage 7**

Set `stage7InitialSources.finalPack` and call `goStage(projectId, 7)`.

- [ ] **Step 3: Verify**

Run: `cd frontend && pnpm test && pnpm run build`
Expected: PASS.

## Self-Review

- Spec coverage: dual source matching, dependency check, draft/final v1 cycle, render progress screen, video review, timeline, cue rail, and Send to Stage 7 are covered.
- V2 exclusions: NLE 4-track edit mode, scene-by-scene re-render, and resume from frame are excluded.
- Type consistency: `DependencyStatus`, `RenderProgressState`, and final asset rows are the only Stage 6 frontend/backend contracts.
