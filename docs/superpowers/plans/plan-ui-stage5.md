# Stage 5 Imager UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Stage 5 Imager canvas so storyboard prompts generate scene images, show per-scene review state, and hand image packs to Stage 6.

**Architecture:** Add image pack listing and manifest reading commands with output allowlisting. The frontend keeps manifest parsing, quality/cost controls, image grid rendering, and Stage 6 handoff in `frontend/src/views/stage5`.

**Tech Stack:** Rust + Tauri v2 + rusqlite, SolidJS + Vitest, existing `yt-imager` CLI.

---

## File Structure

- Modify: `src-tauri/src/commands.rs` for `list_recent_image_packs`, `read_image_manifest`, and `read_image_file`
- Modify: `src-tauri/src/lib.rs`
- Modify: `frontend/src/api/types.ts` and `frontend/src/api/commands.ts`
- Create: `frontend/src/views/stage5/Stage5Canvas.tsx`
- Create: `frontend/src/views/stage5/NewRunSheet.tsx`
- Create: `frontend/src/views/stage5/ImageReview.tsx`
- Create: `frontend/src/views/stage5/components/ImageSceneCard.tsx`
- Create: `frontend/src/views/stage5/store/imager.ts`
- Create: `frontend/src/views/stage5/lib/parseImageManifest.ts`
- Create: `frontend/src/views/stage5/lib/parseImageManifest.test.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/styles/components.css`

## Tasks

### Task 1: Backend Commands

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add allowlist tests**

```rust
#[test]
fn stage5_image_manifest_allows_only_stage5_output() {
    let ok = output_stage_segment_for_type("image_pack");
    assert_eq!(ok, "stage5");
}
```

- [ ] **Step 2: Run failing test**

Run: `cd src-tauri && cargo test stage5_image_manifest_allows_only_stage5_output`
Expected: FAIL because the helper does not exist.

- [ ] **Step 3: Implement commands**

```rust
#[tauri::command]
pub async fn list_recent_image_packs(db: State<'_, Arc<Db>>, limit: u32) -> Result<Vec<RecentStageAsset>, String> {
    list_recent_assets(db, "imager", "image", limit).await
}

#[tauri::command]
pub async fn read_image_manifest(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage5").await
}

#[tauri::command]
pub async fn read_image_file(path: String) -> Result<Vec<u8>, String> {
    read_allowlisted_output_bytes(path, "stage5").await
}
```

- [ ] **Step 4: Verify**

Run: `cd src-tauri && cargo test`
Expected: PASS.

### Task 2: Manifest Parser

**Files:**
- Create: `frontend/src/views/stage5/lib/parseImageManifest.ts`
- Create: `frontend/src/views/stage5/lib/parseImageManifest.test.ts`

- [ ] **Step 1: Write parser test**

```ts
import { describe, expect, it } from "vitest";
import { parseImageManifest } from "./parseImageManifest";

describe("parseImageManifest", () => {
  it("extracts scene count and regen state", () => {
    const doc = parseImageManifest(JSON.stringify({
      brief_id: "b1",
      quality: "medium",
      aspect_ratio: "9:16",
      scenes: [{ scene_idx: 1, label: "Hook", filename: "scene_01.png", cache_hit: false, elapsed_s: 12.4 }]
    }));
    expect(doc.scenes[0].elapsed_s).toBe(12.4);
  });
});
```

- [ ] **Step 2: Run failing test**

Run: `cd frontend && pnpm test -- src/views/stage5/lib/parseImageManifest.test.ts`
Expected: FAIL because parser files do not exist.

- [ ] **Step 3: Implement parser**

```ts
export interface ImageScene { scene_idx: number; label: string; filename: string; cache_hit: boolean; elapsed_s: number; bytes?: number; }
export interface ImageManifest { brief_id: string; quality: string; aspect_ratio: string; scenes: ImageScene[]; }

export function parseImageManifest(raw: string): ImageManifest {
  const data = JSON.parse(raw) as ImageManifest;
  return { ...data, scenes: Array.isArray(data.scenes) ? data.scenes : [] };
}
```

- [ ] **Step 4: Verify parser**

Run: `cd frontend && pnpm test -- src/views/stage5/lib/parseImageManifest.test.ts`
Expected: PASS.

### Task 3: New Run Sheet

**Files:**
- Create: `frontend/src/views/stage5/NewRunSheet.tsx`

- [ ] **Step 1: Implement storyboard source picker**

Use `<SourcePicker stageType="storyboard">`, quality radio `low/medium/high/auto`, engine `gpt-image-2` enabled, disabled future engines, and advanced output dir / no-cache.

- [ ] **Step 2: Map CLI args**

```ts
const args = [selectedStoryboard().file_path, "--quality", quality()];
if (skipCache()) args.push("--no-cache");
if (outputDir()) args.push("--output-dir", outputDir());
```

- [ ] **Step 3: Verify TypeScript**

Run: `cd frontend && pnpm exec tsc --noEmit`
Expected: PASS.

### Task 4: Image Review

**Files:**
- Create: `frontend/src/views/stage5/ImageReview.tsx`
- Create: `frontend/src/views/stage5/components/ImageSceneCard.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: Implement image grid**

Render scene cards with stable 9:16 or 16:9 aspect ratio, `<RegenLED state="cached|elapsed">`, prompt copy, and image path metadata.

- [ ] **Step 2: Implement cost and cache indicators**

Use `<CostChip>` for total estimate and `<CacheBadge>` when `cache_hit` count is greater than zero.

- [ ] **Step 3: Verify frontend**

Run: `cd frontend && pnpm test`
Expected: PASS.

### Task 5: Canvas Routing And Handoff

**Files:**
- Create: `frontend/src/views/stage5/Stage5Canvas.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/router.tsx`

- [ ] **Step 1: Implement 4-state branch**

Use idle sheet, generating sequential cards, complete image review, and error brick.

- [ ] **Step 2: Implement send to Stage 6**

Set `stage6InitialSources.imagePack` and call `goStage(projectId, 6)`.

- [ ] **Step 3: Verify**

Run: `cd frontend && pnpm test && pnpm run build`
Expected: PASS.

## Self-Review

- Spec coverage: SourcePicker, CostChip, CacheBadge, RegenLED for scene cards, sequential image review, regenerate sheet prefill, and Send to Stage 6 are covered.
- V2 exclusions: per-scene multi-select regeneration, resume from failed scene, and prompt back-link to Stage 4 are excluded.
- Type consistency: `ImageManifest` follows `yt_imager` README `manifest.json`.
