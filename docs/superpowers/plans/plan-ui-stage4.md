# Stage 4 Storyboarder UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Stage 4 Storyboarder canvas so a script can become a storyboard, be reviewed as prompt cards, and be sent to Stage 5.

**Architecture:** Reuse Stage 3/Stage 2 recent script source picking and add Stage 4 read commands for storyboard output. Stage 4 owns its parser, sheet, global style banner, scene card grid, and send-to-Stage-5 handoff.

**Tech Stack:** Rust + Tauri v2 + rusqlite, SolidJS + Vitest, existing `yt-storyboarder` CLI.

---

## File Structure

- Modify: `src-tauri/src/commands.rs` for `list_recent_storyboards` and `read_storyboard_file`
- Modify: `src-tauri/src/lib.rs`
- Modify: `frontend/src/api/types.ts` and `frontend/src/api/commands.ts`
- Create: `frontend/src/views/stage4/Stage4Canvas.tsx`
- Create: `frontend/src/views/stage4/NewRunSheet.tsx`
- Create: `frontend/src/views/stage4/StoryboardReview.tsx`
- Create: `frontend/src/views/stage4/components/GlobalStyleBanner.tsx`
- Create: `frontend/src/views/stage4/components/SceneCard.tsx`
- Create: `frontend/src/views/stage4/store/storyboard.ts`
- Create: `frontend/src/views/stage4/lib/parseStoryboard.ts`
- Create: `frontend/src/views/stage4/lib/parseStoryboard.test.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/styles/components.css`

## Tasks

### Task 1: Backend Commands

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add command tests**

```rust
#[test]
fn stage4_read_storyboard_rejects_outside_stage4() {
    let err = allowlisted_output_path_for_test("../secret.json", "stage4").unwrap_err();
    assert!(err.contains("outside output/stage4"));
}
```

- [ ] **Step 2: Run failing test**

Run: `cd src-tauri && cargo test stage4_read_storyboard_rejects_outside_stage4`
Expected: FAIL because the allowlist helper is absent.

- [ ] **Step 3: Implement commands**

```rust
#[tauri::command]
pub async fn list_recent_storyboards(db: State<'_, Arc<Db>>, limit: u32) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(db, "storyboarder", "storyboard", limit).await
}

#[tauri::command]
pub async fn read_storyboard_file(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage4").await
}
```

- [ ] **Step 4: Verify**

Run: `cd src-tauri && cargo test`
Expected: PASS.

### Task 2: Parser

**Files:**
- Create: `frontend/src/views/stage4/lib/parseStoryboard.ts`
- Create: `frontend/src/views/stage4/lib/parseStoryboard.test.ts`

- [ ] **Step 1: Write parser test**

```ts
import { describe, expect, it } from "vitest";
import { parseStoryboard } from "./parseStoryboard";

describe("parseStoryboard", () => {
  it("normalizes global style and scene prompts", () => {
    const doc = parseStoryboard(JSON.stringify({
      brief_id: "b1",
      aspect_ratio: "9:16",
      global_style: "cinematic documentary",
      scenes: [{ scene_idx: 1, label: "Hook", duration_s: 8, visual_hint_ko: "차트", image_prompt: "cinematic chart" }]
    }));
    expect(doc.scenes[0].image_prompt).toContain("chart");
  });
});
```

- [ ] **Step 2: Run failing test**

Run: `cd frontend && pnpm test -- src/views/stage4/lib/parseStoryboard.test.ts`
Expected: FAIL because parser files do not exist.

- [ ] **Step 3: Implement parser**

```ts
export interface StoryboardScene { scene_idx: number; label: string; duration_s: number; visual_hint_ko: string; image_prompt: string; }
export interface StoryboardDoc { brief_id: string; aspect_ratio: string; global_style: string; scenes: StoryboardScene[]; }

export function parseStoryboard(raw: string): StoryboardDoc {
  const data = JSON.parse(raw) as StoryboardDoc;
  return { ...data, scenes: Array.isArray(data.scenes) ? data.scenes : [] };
}
```

- [ ] **Step 4: Verify parser**

Run: `cd frontend && pnpm test -- src/views/stage4/lib/parseStoryboard.test.ts`
Expected: PASS.

### Task 3: New Run Sheet

**Files:**
- Create: `frontend/src/views/stage4/NewRunSheet.tsx`

- [ ] **Step 1: Implement script source picker and sheet controls**

Use `<SourcePicker stageType="script">`, a collapsed script preview, engine radio with `claude` enabled, disabled future engines labeled `(coming soon)`, and advanced output dir / skip cache fields.

- [ ] **Step 2: Map CLI args**

```ts
const args = [selectedScript().file_path];
if (skipCache()) args.push("--no-cache");
if (outputDir()) args.push("--output-dir", outputDir());
```

- [ ] **Step 3: Verify TypeScript**

Run: `cd frontend && pnpm exec tsc --noEmit`
Expected: PASS.

### Task 4: Storyboard Review

**Files:**
- Create: `frontend/src/views/stage4/StoryboardReview.tsx`
- Create: `frontend/src/views/stage4/components/GlobalStyleBanner.tsx`
- Create: `frontend/src/views/stage4/components/SceneCard.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: Implement review layout**

Render a status row, `GlobalStyleBanner`, 2/3-column scene card grid, and action bar with `[View .json]`, `[View meta.json]`, `[Regenerate]`, and `[Send to Stage 5 ->]`.

- [ ] **Step 2: Implement copy actions**

```ts
async function copyPrompt(prompt: string) {
  await navigator.clipboard?.writeText(prompt);
}
```

- [ ] **Step 3: Verify frontend**

Run: `cd frontend && pnpm test`
Expected: PASS.

### Task 5: Canvas Routing And Handoff

**Files:**
- Create: `frontend/src/views/stage4/Stage4Canvas.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/router.tsx`

- [ ] **Step 1: Implement 4-state branch**

Use idle sheet, generating skeleton, complete storyboard review, and error brick using the Stage 2 branch pattern.

- [ ] **Step 2: Implement send to Stage 5**

Set `stage5InitialStoryboard` with the selected storyboard asset and call `goStage(projectId, 5)`.

- [ ] **Step 3: Verify**

Run: `cd frontend && pnpm test && pnpm run build`
Expected: PASS.

## Self-Review

- Spec coverage: script source, storyboard JSON parser, global style banner, scene cards, copy prompt, regenerate sheet prefill, and Send to Stage 5 are covered.
- V2 exclusions: card expansion, ok toggles, context menus, and prompt deep-links are excluded.
- Type consistency: `StoryboardDoc` and `StoryboardScene` match the CLI README schema.
