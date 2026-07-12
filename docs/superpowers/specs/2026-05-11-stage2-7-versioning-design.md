# Stage 2~7 버전 관리 / 자연어 재생성 / 인라인 편집 — Design Spec

**Status:** Approved (brainstorming 산출). 각 stage 별 implementation plan 은 별도 (`docs/superpowers/plans/2026-05-11-stage<N>-versioning.md`, 후속 작성).

**Goal:** Stage 1 에서 검증된 4-layer 패턴 (CLI flag + Tauri 3-command + stdout_reader 분기 + Frontend 통합) 을 Stage 2~7 에도 일관 적용해, 사용자가 매 stage 의 결과물을 자연어 instructions 로 다시 만들거나 텍스트 필드를 인라인 편집할 수 있게 한다.

**Scope:**
- 포함:
  - 6 stage (`scriptwriter` / `tts` / `storyboarder` / `imager` / `editor` / `thumbnailer`) 의 결과물에 대해 *적용 가능한 범위 안에서* 다음 두 경로를 추가
    - **자연어 재생성** — 사용자가 textarea 에 자유 텍스트 instructions + 기존 옵션 → 새 V 로 누적 + 자동 active
    - **인라인 편집** — text-primary stage 한정. JSON 텍스트 필드 / md 통째 편집
  - 기존 분리된 entrypoint (NewRun / Regenerate / +새 버전 / Pass2 재실행) → **`↻ Re-run`** 단일 entrypoint 로 통합 (Stage 1 패턴 재사용)
  - `stage_outputs.status` enum 의 `'active'` / `'inactive'` 활용 (마이그레이션 0)
- 제외 (영구):
  - Stage 1 의 patterns.json 같은 base-derived 산출물은 V 적용 안 함
  - scene 별 V (예: image_pack 안의 scene 1 만 V2 로 토글) — 항상 pack 통째 토글
  - WYSIWYG / 마크다운 위지윅 — Stage 2 는 textarea 통째 편집 그대로

**Non-goals:**
- Stage 별 spec 으로 더 분해하지 않음 (공통 패턴 spec 1개 + plan 6개가 결정된 분할)
- 6 stage 의 patterns/brief 같은 *base input* 변경 — 본 spec 은 결과물 V 만 다룸
- Streaming regenerate progress — 기존 stage spawn 패턴 (ActivityFeed event) 그대로

**참조:**
- Stage 1 spec: `docs/superpowers/specs/2026-05-10-stage1-feedback-edit-design.md`
- Stage 1 plan: `docs/superpowers/plans/2026-05-10-stage1-feedback-edit.md`
- Stage 1 commits (검증된 패턴 원본): `641d9f8..3ace9e8 + bfb70af + 38e8cff + 65cfc5a`
- 기존 stage CLI: `src/yt_<stage>/cli.py`, `src/yt_<stage>/output.py`
- 기존 stage UI: `frontend/src/views/stage<N>/{Stage<N>Canvas,NewRunSheet,*Review}.tsx`

---

## 1. Architecture

### 1.1. 한 줄 요약
**DB 스키마 변경 0.** Stage 1 의 4-layer 변경 패턴을 6 stage 의 산출물 (script.md / audio_pack/ / storyboard.json / image_pack/ / video.mp4 / thumbnail_pack/) 에 1:1 매핑. Stage 1 의 `brief` 위치만 stage 별 산출물 `output_type` 으로 치환.

### 1.2. 4-layer 변경 패턴 (Stage 1 검증)

| Layer | 변경 |
|---|---|
| **CLI** | `--regenerate-instructions <text>` (deterministic stage 제외), `--<artifact>-version-suffix <s>` flag. `output.save_*` 가 suffix 받아 `<stem>_<suffix>.<ext>` 저장. prompt 끝에 instructions block 주입. |
| **DB / Tauri** | `stage_outputs.status` 가 `'active'` / `'inactive'` 토글. `save_<artifact>_edits` (편집 가능 stage 만) + `set_active_<artifact>` + `regenerate_<artifact>` command. `stdout_reader.persist_output_saved_event` 가 해당 output_type 의 경우 기존 active 들을 inactive 로 demote + 새 row 를 active 로 INSERT. |
| **Frontend NewRunSheet** | `defaultPass1Mode` / `nextVersionSuffix` / `defaultTargetParams` prop + `Custom instructions` textarea (deterministic stage 제외). Stage 1 의 NewRunSheet 와 동일 패턴. |
| **Frontend Canvas/Review** | 좌측 `VersionRail` (Stage 1 의 `BriefVersionRail` 일반화 또는 stage 별 클론) + 다중 fetch + `selectVersion` dispatch + 인라인 편집 (text-primary stage 만) + ⌘Z 글로벌 핸들러 (편집 가능 stage 만) + Re-run 단일 entrypoint. |

### 1.3. 데이터 흐름 — 자연어 재생성 (공통)

```
[사용자] Re-run 버튼 click → NewRunSheet open
[사용자] 옵션 조정 + instructions 입력 + Run
[Frontend] invoke regenerate_<artifact>({ runId, stageRunId, ... })
            또는 spawnStageRun 직접 (NewRunSheet 가 args 조립)
[Tauri]    next_<artifact>_version_suffix 산출 → v{N+1}
            → spawn_stage_run_inner(stage=<stage>,
                                    args=[base_input,
                                          --regenerate-instructions <text>,
                                          --<artifact>-version-suffix v{N+1},
                                          ...옵션])
[CLI]      base patterns/brief/etc 재사용 → 사용자 instructions 가 prompt
            끝에 주입 → <artifact>_v{N+1}.<ext> 또는 <artifact>_v{N+1}/
            저장 → emit_output_saved
[stdout_reader]
            기존 같은 stage_run 의 같은 output_type row 들 status='inactive'
            로 일괄 UPDATE → 신규 row status='active' 로 INSERT (트랜잭션)
[Frontend] ActivityFeed event → refetch → 새 V 가 timeline 에 합류 + 자동 active
```

### 1.4. 데이터 흐름 — 인라인 편집 (text-primary stage 만)

```
[사용자] *Review 의 텍스트 필드 클릭 → contenteditable
[사용자] blur 또는 ⌘↵
[Frontend] save_<artifact>_edits({ outputId, fieldPath, value })
            (Stage 2 는 textarea 통째라 write_script_file 재사용)
            undoStack.push(prev)
[Tauri]    DB 의 file_path 의 파일 read → JSON path patch (또는 textarea
            content 전체 write) → write → DB row UPDATE
            (edited_data_json, user_edited=1)
[사용자]   ⌘Z → stack.pop → 같은 흐름 역방향
```

### 1.5. 데이터 흐름 — Active 전환 (공통)

```
[사용자] VersionRail 의 V N 칩 click
[Frontend] set_active_<artifact>({ stageRunId, outputId })
[Tauri]    트랜잭션 — 같은 stage_run 의 같은 output_type row 들 inactive →
            target row active → commit
[Frontend] refetch → 우측 패널이 그 V 내용으로 swap
```

### 1.6. Adopt → 다음 stage

기존 패턴과 동일. 단 `briefOut` / `scriptOut` / etc 의 선택 로직이 *active 우선, 없으면 latest by id* fallback (Stage 1 의 §1.7) 로 통일.

---

## 2. Stage 별 특이점 매트릭스

| Stage | 산출물 | 인라인 편집 | 자연어 재생성 | V 단위 | base input |
|---|---|---|---|---|---|
| **2 scriptwriter** | `script.md` | textarea 통째 (이미 동작) | ✓ LLM | `script_v{N}.md` | brief.json |
| **3 tts** | `audio_pack.json` + `*.wav` | ✗ | ✓ TTS (voice/speed/tone 자연어) | `audio_pack_v{N}/` dir | script.md |
| **4 storyboarder** | `storyboard.json` | JSON 텍스트 필드 | ✓ LLM | `storyboard_v{N}.json` | script.md |
| **5 imager** | `image_pack.json` + `scene_*.png` | JSON prompts 텍스트 | ✓ (prompt/style) | `image_pack_v{N}/` dir | storyboard.json |
| **6 editor** | `video.mp4` + `meta.json` | ✗ | △ 옵션만 (ffmpeg deterministic, instructions 없음) | `video_v{N}.mp4` + `meta_v{N}.json` | image_pack + audio_pack |
| **7 thumbnailer** | `thumbnail_pack.json` + `thumbnail_*.png` | JSON prompts 텍스트 | ✓ LLM + 이미지 | `thumbnail_pack_v{N}/` dir | brief + key frame (옵션) |

### 2.1. 편집 가능 stage 의 fieldPath 컨벤션

- **Stage 2** — fieldPath 없음. 통째 markdown content 만. `write_script_file(path, content)` 재사용.
- **Stage 4** (`storyboard.json`):
  - `scenes[i].description`
  - `scenes[i].visual_hint`
  - `scenes[i].camera_cut`
  - (정확한 schema 는 plan 작성 시 storyboard.json 실제 구조 따라 확정)
- **Stage 5** (`image_pack.json`):
  - `scenes[i].prompt`
  - `style_keywords` (있으면)
- **Stage 7** (`thumbnail_pack.json`):
  - `variants[i].prompt`
  - `variants[i].text_overlay`

### 2.2. 자연어 재생성의 prompt 위치

CLI 의 prompt 빌더 끝에 stage 1 의 패턴 그대로:

```
## 사용자 추가 지시사항

이전 <산출물> 을 참고하되, 사용자가 다음 변경을 명시했다. 이 지시를
최우선으로 반영하라:

<text>
```

stage 별 LLM prompt 구조에 맞게 위치 미세 조정.

### 2.3. CLI flag 이름 (stage 별)

| Stage | flag |
|---|---|
| 2 | `--script-version-suffix` |
| 3 | `--audio-pack-version-suffix` |
| 4 | `--storyboard-version-suffix` |
| 5 | `--image-pack-version-suffix` |
| 6 | `--video-version-suffix` |
| 7 | `--thumbnail-pack-version-suffix` |

모든 stage 가 `--regenerate-instructions <text>` 동일 (Stage 6 제외).

---

## 3. Data Model

### 3.1. DB
변경 없음. `stage_outputs.status` 가 stage 마다 `'active'` / `'inactive'` 도 가질 수 있음을 코드 주석으로 명시. 기존 `'ready'` row 들은 fallback (가장 최근 id) 으로 active 간주.

### 3.2. 파일 시스템 컨벤션

```
output/stage2/<run_dir>/
├── script.md                # V1
├── script_v2.md             # 자연어 재생성 결과
├── script_v3.md
└── meta.json

output/stage3/<run_dir>/
├── audio_pack.json          # V1 pack 메타
├── audio_001.wav
├── audio_002.wav
├── audio_pack_v2/           # V2 — 새 디렉토리 안에 자체 pack.json + wav
│   ├── pack.json
│   └── audio_*.wav
└── ...

output/stage4/<run_dir>/
├── storyboard.json          # V1
├── storyboard_v2.json
└── ...

output/stage5/<run_dir>/
├── image_pack.json          # V1
├── scene_01.png
├── ...
├── image_pack_v2/           # V2
│   ├── pack.json
│   └── scene_*.png
└── ...

output/stage6/<run_dir>/
├── video.mp4                # V1
├── meta.json                # V1
├── video_v2.mp4
├── meta_v2.json
└── ...

output/stage7/<run_dir>/
├── thumbnail_pack.json      # V1
├── thumbnail_a.png
├── ...
├── thumbnail_pack_v2/       # V2
│   ├── pack.json
│   └── thumbnail_*.png
└── ...
```

**Stage 3/5/7 (pack dir)**: V2 부터는 디렉토리 안에 자체 pack.json 을 두어 V 마다 독립 unit. V1 만 디렉토리 없이 root 에 (기존 동작 보존).

### 3.3. `stage_outputs.file_path` 의 의미

- **file V** (Stage 2/4/6): file 경로 자체
- **dir V** (Stage 3/5/7): pack 디렉토리 경로. 다음 stage 가 입력으로 받을 때 그 디렉토리 안의 `pack.json` 을 자동 찾음

Tauri `allowlisted_output_path` helper 가 file 과 dir 모두 받는지 확인 (이미 `validate_output_dir` 함수 존재 — Stage 5/6 의 입력이 디렉토리라 검증된 path).

---

## 4. UI / UX

### 4.1. NewRunSheet 일반화

각 stage 의 NewRunSheet 가 모두 동일 prop 셋 받음 (Stage 1 검증):
- `defaultPass1Mode?` — "fresh" / "reuse"
- `nextVersionSuffix?` — undefined (첫 spawn) 또는 `v{N+1}`
- `defaultParams?` — stage 별 기본값 (Stage 1 의 `defaultTargetLengthS` 일반화)
- 본문에 `Custom instructions` textarea (Stage 6 만 숨김)

### 4.2. VersionRail

`BriefVersionRail` (`frontend/src/components/stage1/BriefVersionRail.tsx`) 을 `frontend/src/views/common/VersionRail.tsx` 로 승격 또는 그대로 stage 별 복제. `composeSlot` prop 은 deprecated (`null` 만 들어옴) — Re-run 단일 entrypoint 통합 결과로 더 이상 필요 없음. 제거.

```tsx
interface Props {
  versions: VersionEntry[];   // { id, label, createdAt, isActive }
  onSelect: (id: number) => void;
}
```

각 stage 의 *Review 컴포넌트가 좌측 70px column 에 이 rail 을 넣음. 기존 layout 의 양 옆 column 분배는 stage 별로 미세 조정.

### 4.3. Stage 별 Re-run 통합 변경

- **Stage 2**: `ScriptReview` 의 `⟲ Regenerate` 버튼 → `↻ Re-run`. 같은 NewRunSheet 가 open.
- **Stage 3**: 기존 `+ New Run` 또는 재생성 버튼 → `↻ Re-run`. instructions textarea 활성.
- **Stage 4**: 동일.
- **Stage 5**: 동일.
- **Stage 6**: `↻ Re-run` 단 instructions textarea **숨김** (deterministic). 옵션 (aspect / quality / fps 등) 만.
- **Stage 7**: 동일.

### 4.4. 인라인 편집 trigger 통일

- **Stage 2**: 기존 textarea 그대로 유지. 추가 작업 없음.
- **Stage 4/5/7**: 텍스트 필드를 `EditableText` 로 wrap (`frontend/src/views/common/EditableText.tsx` 재사용). `onEditField` callback 으로 `save_<artifact>_edits` dispatch.
- **Stage 3/6**: 편집 trigger 없음.

---

## 5. Errors / Edge Cases

| 상황 | 처리 |
|---|---|
| Regenerate spawn 실패 | NewRunSheet 가 error 표시 + Retry |
| Regenerate 진행 중 사용자가 다른 V active 토글 | 기존 spawn 그대로 완료. stdout_reader 가 새 row 를 active 로 INSERT 하면서 기존 active 들 (사용자가 토글했던 V 포함) 을 일괄 inactive 로 demote. 즉 **신규 V 가 자동 active** — Stage 1 구현에서 검증된 정책. 사용자가 의도적으로 옛 V 로 돌리려면 spawn 완료 후 다시 토글. |
| 직접 편집 save 실패 | 이전 값 rollback + 토스트 |
| pack dir V 의 일부 파일만 누락 (예: 6 scene 중 4 까지 만들고 CLI 죽음) | `emit_output_saved` 가 pack dir 전체 저장이 끝난 뒤 발행되므로 부분 dir 만 디스크에 남고 DB 에는 row 가 안 생김 → UI 의 timeline 에 V 가 안 나타남. 디스크 partial 잔재는 다음 재실행 시 같은 suffix 가 v{N+2} 로 건너뛰며 무시되고, 운영자가 직접 정리 (별도 cleanup tool 은 본 spec 범위 밖). |
| 마이그레이션 | 기존 brief/script/etc row 1개 = V1 active 또는 fallback. 추가 작업 없음 |
| Stage 5/7 의 dir V — downstream 이 file 가정 | `stage_outputs.file_path` 가 dir 일 때 downstream stage CLI 가 pack.json 자동 탐색. validator (`validate_output_dir`) 활용 |
| Stage 6 deterministic — instructions 비활성 | NewRunSheet 가 `customInstructions` prop 자체 안 받음. UI 에 textarea 안 렌더 |

---

## 6. Testing 정책

각 stage plan 에서 동일 패턴 (Stage 1 사이클 참조):

- **pytest** — pass 함수 instructions 주입, CLI flag 통합, output suffix 파일명 검증
- **cargo test** — `save_<artifact>_edits_inner`, `set_active_<artifact>_inner`, `next_<artifact>_version_suffix`, `output_saved_<artifact>_demotes_previous`, validator allowlist (위 flag 들)
- **vitest** — NewRunSheet 의 instructions textarea / suffix prop, Canvas 의 다중 V fetch + dispatch, EditableText wrap (편집 가능 stage), VersionRail 의 active 토글

수동 검증 — stage 마다 6 step 체크리스트:
1. 진입 시 V1 active
2. Re-run → 옵션/instructions → V2 자동 active
3. V1 click → swap
4. (편집 가능 stage) 텍스트 필드 편집 → 파일 변경 확인
5. (편집 가능 stage) ⌘Z → 복귀
6. Adopt → 다음 stage 가 active V 의 file_path/dir 로 진행

---

## 7. Implementation Order (writing-plans 단계에서 stage 별 분해)

| 순서 | Stage | 이유 |
|---|---|---|
| 1 | **Stage 2 (scriptwriter)** | text-primary, textarea 통째 편집 (path 없는 단순 케이스). Stage 1 패턴의 첫 적용 |
| 2 | **Stage 4 (storyboarder)** | JSON + path edit. Stage 1 brief 와 가장 닮은 형태 |
| 3 | **Stage 7 (thumbnailer)** | pack dir V 의 첫 사례. dir 단위 V 컨벤션 검증 |
| 4 | **Stage 5 (imager)** | Stage 7 dir-V 패턴 재사용 + 더 많은 PNG (scene N) |
| 5 | **Stage 3 (tts)** | 편집 없음 + voice 옵션 처리 |
| 6 | **Stage 6 (editor)** | 가장 이례적 — instructions 없음. 옵션 재실행만. NewRunSheet 의 분기 처리 |

각 stage plan 마치고 사용자 수동 검증 → 다음 plan 작성.

---

## 8. Out of Scope (혹은 후속)

- Stage 1 의 patterns.json 같은 base-derived 산출물 V 적용
- scene 별 V 토글 (image_pack 안에서 scene 1 은 V1, scene 2 는 V2 같은 mix)
- WYSIWYG / 마크다운 위지윅
- Cmd+Shift+Z (redo)
- V 간 visual diff view
- V 별 prompt history 시각화
- streaming regenerate progress
- 같은 stage_run 안의 오래된 V 자동 GC

---

## 9. 공통 Helper / 재사용 정리

본 spec 적용 시 다음 helper 가 stage 별로 동형이거나 일반화 가능:

| Helper | 위치 | 용도 |
|---|---|---|
| `patch_json_at_path` | `src-tauri/src/commands.rs` (이미 존재) | Stage 4/5/7 의 save_*_edits 가 그대로 사용 |
| `EditableText` | `frontend/src/views/common/EditableText.tsx` (이미 존재) | Stage 4/5/7 의 텍스트 필드 wrap |
| `createUndoStack` | `frontend/src/views/common/useUndoStack.ts` (이미 존재) | Stage 4/5/7 의 ⌘Z |
| `BriefVersionRail` → `VersionRail` | `frontend/src/views/common/VersionRail.tsx` (이번에 추출) | 모든 stage 의 좌측 timeline |
| `next_<artifact>_version_suffix` | `src-tauri/src/commands.rs` | stage 별 1개씩 (Stage 1 의 `next_brief_version_suffix` 일반화) |
| `current_<artifact>_target_length_s` 류 | `src-tauri/src/commands.rs` | stage 별 prefill 옵션 추출 (Stage 1 의 helper 일반화) |
| stdout_reader 의 active toggle | `src-tauri/src/stdout_reader.rs` | output_type 별 list 로 확장 — `["brief", "script", "audio_pack", "storyboard", "image_pack", "video", "thumbnail_pack"]` |

`stdout_reader` 변경은 한 군데에서 모든 stage 의 토글을 처리하므로 stage 별 plan 마다 1 줄씩 추가 (전체 patch 는 plan 1 (Stage 2) 에서 미리 일반화하는 게 효율).
