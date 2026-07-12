# Stage 7 Thumbnailer UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Stage 7 Thumbnailer canvas so brief/script/final sources generate thumbnail assets, review variants and text candidates, and open the selected asset in an external macOS app using v1 `open`.

**Architecture:** Stage 7 reuses SourcePicker twice and adds thumbnail pack read/open commands. The frontend keeps thumbnail manifest parsing, quick combo selection, text candidate panel, and external handoff under `frontend/src/views/stage7`.

**Tech Stack:** Rust + Tauri v2 + rusqlite, SolidJS + Vitest, existing `yt-thumbnailer` CLI.

---

## File Structure

- Modify: `src-tauri/src/commands.rs` for `read_thumbnail_pack` and `open_in_external`
- Modify: `src-tauri/src/lib.rs`
- Modify: `frontend/src/api/types.ts` and `frontend/src/api/commands.ts`
- Create: `frontend/src/views/stage7/Stage7Canvas.tsx`
- Create: `frontend/src/views/stage7/NewRunSheet.tsx`
- Create: `frontend/src/views/stage7/ThumbnailReview.tsx`
- Create: `frontend/src/views/stage7/components/ThumbnailCard.tsx`
- Create: `frontend/src/views/stage7/components/TextCandidatePanel.tsx`
- Create: `frontend/src/views/stage7/store/thumbnailer.ts`
- Create: `frontend/src/views/stage7/lib/parseThumbnailPack.ts`
- Create: `frontend/src/views/stage7/lib/parseThumbnailPack.test.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/styles/components.css`

## Tasks

### Task 1: Backend Commands

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add external-open allowlist test**

```rust
#[test]
fn open_external_uses_stage7_allowlist() {
    assert_eq!(output_stage_segment_for_type("thumbnail"), "stage7");
}
```

- [ ] **Step 2: Run failing test**

Run: `cd src-tauri && cargo test open_external_uses_stage7_allowlist`
Expected: FAIL because the helper does not exist.

- [ ] **Step 3: Implement commands**

```rust
#[tauri::command]
pub async fn read_thumbnail_pack(path: String) -> Result<String, String> {
    read_allowlisted_output_file(path, "stage7").await
}

#[tauri::command]
pub async fn open_in_external(path: String) -> Result<(), String> {
    let p = allowlisted_output_path(&path, "stage7")?;
    std::process::Command::new("open").arg(p).status().map_err(|e| e.to_string())?;
    Ok(())
}
```

- [ ] **Step 4: Verify**

Run: `cd src-tauri && cargo test`
Expected: PASS.

### Task 2: Thumbnail Pack Parser

**Files:**
- Create: `frontend/src/views/stage7/lib/parseThumbnailPack.ts`
- Create: `frontend/src/views/stage7/lib/parseThumbnailPack.test.ts`

- [ ] **Step 1: Write parser test**

```ts
import { describe, expect, it } from "vitest";
import { parseThumbnailPack } from "./parseThumbnailPack";

describe("parseThumbnailPack", () => {
  it("extracts thumbnails and text candidates", () => {
    const pack = parseThumbnailPack(JSON.stringify({
      brief_id: "b1",
      thumbnails: [{ variant_idx: 1, concept_label: "face", filename: "thumbnail_v01_native.png", image_prompt: "face", cache_hit: false, elapsed_s: 22 }],
      text_candidates: { main_text: ["폭락"], sub_label: ["지금"] }
    }));
    expect(pack.main_text[0]).toBe("폭락");
  });
});
```

- [ ] **Step 2: Run failing test**

Run: `cd frontend && pnpm test -- src/views/stage7/lib/parseThumbnailPack.test.ts`
Expected: FAIL because parser files do not exist.

- [ ] **Step 3: Implement parser**

```ts
export interface ThumbnailVariant { variant_idx: number; concept_label: string; filename?: string; image_prompt: string; cache_hit: boolean; elapsed_s?: number; error?: string; }
export interface ThumbnailPack { brief_id: string; thumbnails: ThumbnailVariant[]; main_text: string[]; sub_label: string[]; }

export function parseThumbnailPack(raw: string): ThumbnailPack {
  const data = JSON.parse(raw);
  return { brief_id: String(data.brief_id ?? ""), thumbnails: data.thumbnails ?? [], main_text: data.text_candidates?.main_text ?? [], sub_label: data.text_candidates?.sub_label ?? [] };
}
```

- [ ] **Step 4: Verify parser**

Run: `cd frontend && pnpm test -- src/views/stage7/lib/parseThumbnailPack.test.ts`
Expected: PASS.

### Task 3: New Run Sheet

**Files:**
- Create: `frontend/src/views/stage7/NewRunSheet.tsx`

- [ ] **Step 1: Implement brief and script pickers**

Use `<SourcePicker stageType="brief">` and `<SourcePicker stageType="script">`, auto-match by `brief_id`, and show amber warning plus `[Continue anyway]` when mismatched.

- [ ] **Step 2: Implement v1 generation controls**

Use variants stepper `1..8`, quality radio `low/medium/high/auto`, engine `gpt-image-2`, strategy mix display, and advanced output dir / no-cache.

- [ ] **Step 3: Verify TypeScript**

Run: `cd frontend && pnpm exec tsc --noEmit`
Expected: PASS.

### Task 4: Thumbnail Review

**Files:**
- Create: `frontend/src/views/stage7/ThumbnailReview.tsx`
- Create: `frontend/src/views/stage7/components/ThumbnailCard.tsx`
- Create: `frontend/src/views/stage7/components/TextCandidatePanel.tsx`
- Modify: `frontend/src/styles/components.css`

- [ ] **Step 1: Implement review split layout**

Render left thumbnail variant grid, right 340px text candidate panel, quick combo slots, and action bar.

- [ ] **Step 2: Implement quick combo actions**

```ts
setCombo({ imagePath: variant.filename ?? "", mainText: selectedMain, subText: selectedSub });
await navigator.clipboard?.writeText(`${combo.imagePath}\n${combo.mainText}\n${combo.subText}`);
```

- [ ] **Step 3: Implement external open**

Call `api.openInExternal(combo.imagePath)` for v1. Do not add Photoshop/Figma fallback logic in this plan.

- [ ] **Step 4: Verify frontend**

Run: `cd frontend && pnpm test`
Expected: PASS.

### Task 5: Canvas Routing

**Files:**
- Create: `frontend/src/views/stage7/Stage7Canvas.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Implement 4-state branch**

Use idle sheet, generating split view where text can appear before images, complete thumbnail review, and error brick.

- [ ] **Step 2: Wire activity copy**

When external open succeeds, push a local activity row with `stage: "thumbnailer"` and `status: "ready_for_compose"`.

- [ ] **Step 3: Verify**

Run: `cd frontend && pnpm test && pnpm run build`
Expected: PASS.

## Self-Review

- Spec coverage: brief/script pickers, auto-match warning, variants/quality/cost controls, thumbnail cards, text candidates, quick combo, and v1 macOS `open` are covered.
- V2 exclusions: Photoshop/Figma fallback chain, text compositing inside the UI, card context menus, and selected-variant partial regeneration are excluded.
- Type consistency: `ThumbnailPack`, `ThumbnailVariant`, and `openInExternal(path)` are the only Stage 7 contracts.
