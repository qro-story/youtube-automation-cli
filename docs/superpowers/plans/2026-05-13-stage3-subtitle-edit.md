# Stage 3 자막 click-seek + inline 편집 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 3 AudioReview 의 cue 행에서 timestamp 클릭으로 audio seek+play, cue text textarea 인라인 편집 → blur 시 disk `subtitles.srt` 자동 저장.

**Architecture:** Backend (`commands.rs`) 가 cues → SRT 직렬화 → `allowlisted_output_path_for_write` 로 path 검증 → `write_no_symlink` 로 disk 덮어쓰기 + `stage_outputs.user_edited=1` 토글. Frontend 는 `SubtitleCueRow` 컴포넌트 추출, `<audio>` ref 로 `currentTime` set + `play()`, textarea `onBlur` 콜백으로 `api.saveSubtitleEdits` IPC. Stage 2 의 `save_script_edits` 와 동일한 snapshot save 패턴.

**Tech Stack:** Rust (Tauri commands, rusqlite), SolidJS + TypeScript (vitest, @solidjs/testing-library). Python 영향 없음.

**Spec:** `docs/superpowers/specs/2026-05-13-stage3-subtitle-edit-design.md`

---

## Task 1: Backend — `SubtitleCue` struct + SRT 직렬화 함수

**Files:**
- Modify: `src-tauri/src/commands.rs` (struct + 2개 함수 추가, `#[cfg(test)] mod tests` 안 테스트 추가)

- [ ] **Step 1: Write the failing test**

`src-tauri/src/commands.rs` 의 `#[cfg(test)] mod tests` 블록 끝부분 (`// ── save_script_edits tests` 섹션 뒤) 에 새 섹션 추가:

```rust
    // ── save_subtitle_edits tests ─────────────────────────────────────────

    #[test]
    fn serialize_srt_produces_standard_format() {
        let cues = vec![
            super::SubtitleCue {
                index: 1,
                start_s: 0.5,
                end_s: 1.75,
                text: "안녕".into(),
            },
            super::SubtitleCue {
                index: 2,
                start_s: 1.75,
                end_s: 3.0,
                text: "여러분".into(),
            },
        ];
        let got = super::serialize_srt(&cues);
        assert_eq!(
            got,
            "1\n00:00:00,500 --> 00:00:01,750\n안녕\n\n\
             2\n00:00:01,750 --> 00:00:03,000\n여러분\n"
        );
    }

    #[test]
    fn serialize_srt_handles_multi_line_text() {
        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "first line\nsecond line".into(),
        }];
        let got = super::serialize_srt(&cues);
        assert_eq!(
            got,
            "1\n00:00:00,000 --> 00:00:01,000\nfirst line\nsecond line\n"
        );
    }
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cargo test --manifest-path src-tauri/Cargo.toml serialize_srt 2>&1 | tail -20
```

Expected: compile error — `cannot find function 'serialize_srt'` / `cannot find type 'SubtitleCue'`.

- [ ] **Step 3: Write minimal implementation**

`src-tauri/src/commands.rs` 의 `save_script_edits_inner` 정의 (대략 line 1925) **직전** 에 새 섹션 추가:

```rust
// ── Stage 3 subtitle inline edit ─────────────────────────────────────────

#[derive(serde::Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleCue {
    pub index: i64,
    pub start_s: f64,
    pub end_s: f64,
    pub text: String,
}

fn format_srt_timestamp(seconds: f64) -> String {
    let total_ms = (seconds.max(0.0) * 1000.0).round() as i64;
    let h = total_ms / 3_600_000;
    let m = (total_ms / 60_000) % 60;
    let s = (total_ms / 1000) % 60;
    let ms = total_ms % 1000;
    format!("{:02}:{:02}:{:02},{:03}", h, m, s, ms)
}

fn serialize_srt(cues: &[SubtitleCue]) -> String {
    let mut out = String::new();
    for (i, c) in cues.iter().enumerate() {
        out.push_str(&format!("{}\n", c.index));
        out.push_str(&format!(
            "{} --> {}\n",
            format_srt_timestamp(c.start_s),
            format_srt_timestamp(c.end_s)
        ));
        out.push_str(&c.text);
        out.push('\n');
        if i + 1 < cues.len() {
            out.push('\n');
        }
    }
    out
}
```

`#[serde(rename_all = "camelCase")]` 가 있긴 하지만 필드명이 한 단어라 영향 없음 — 이후 task 에서 frontend 가 snake_case 로 보낼지 camelCase 로 보낼지 결정.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cargo test --manifest-path src-tauri/Cargo.toml serialize_srt 2>&1 | tail -10
```

Expected: `test result: ok. 2 passed`.

- [ ] **Step 5: Commit**

`/local-commit` skill 호출 → 메시지 미리보기 → 사용자 승인 → 커밋.

권장 메시지:

```
feat(stage3): SRT 직렬화 함수 + SubtitleCue struct 추가

자막 inline 편집의 backend 기반 — cues → SRT 텍스트 변환과
HH:MM:SS,mmm timestamp 포맷팅. round-trip 표준 SRT 포맷 보장.
multi-line cue 텍스트도 그대로 보존.
```

---

## Task 2: Backend — `save_subtitle_edits_inner` + file/DB 갱신 테스트

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: Write the failing test**

`#[cfg(test)] mod tests` 블록의 `// ── save_subtitle_edits tests` 섹션에 helper + test 추가:

```rust
    fn temp_db_with_audio_pack_in_stage3(
        srt_content: &str,
    ) -> (Arc<crate::db::Db>, std::path::PathBuf, i64) {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = BRIEF_TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let unique = format!("yt_audio_test_{}_{}", nanos, seq);

        let stage3_root = super::repo_root()
            .unwrap()
            .join("output")
            .join("stage3")
            .join(&unique);
        std::fs::create_dir_all(&stage3_root).unwrap();
        let meta_path = stage3_root.join("meta.json");
        std::fs::write(&meta_path, "{}").unwrap();
        let srt_path = stage3_root.join("subtitles.srt");
        std::fs::write(&srt_path, srt_content).unwrap();

        let db_dir = temp_test_dir("audio_db");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());
        let oid: i64 = db
            .with(|conn| {
                conn.execute(
                    "INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_runs (run_id, stage, stage_order, status) \
                     VALUES (1,'tts',3,'completed')",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                     VALUES (1, 'audio_pack', '{}', ?1, 'active', 1)",
                    rusqlite::params![meta_path.to_str().unwrap()],
                )?;
                Ok(conn.last_insert_rowid())
            })
            .unwrap();
        (db, srt_path, oid)
    }

    #[test]
    fn save_subtitle_edits_writes_srt_and_flags_db() {
        let (db, srt_path, oid) =
            temp_db_with_audio_pack_in_stage3("1\n00:00:00,000 --> 00:00:01,000\nold\n");
        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "new".into(),
        }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_subtitle_edits_inner(&db, oid, cues).await.unwrap();
        });

        let srt = std::fs::read_to_string(&srt_path).unwrap();
        assert!(srt.contains("new"));
        assert!(!srt.contains("old"));

        let user_edited: i64 = db
            .with(|conn| {
                conn.query_row(
                    "SELECT user_edited FROM stage_outputs WHERE id=?1",
                    rusqlite::params![oid],
                    |r| r.get(0),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        assert_eq!(user_edited, 1);

        let _ = std::fs::remove_dir_all(srt_path.parent().unwrap());
    }
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cargo test --manifest-path src-tauri/Cargo.toml save_subtitle_edits_writes 2>&1 | tail -15
```

Expected: compile error — `cannot find function 'save_subtitle_edits_inner'`.

- [ ] **Step 3: Write minimal implementation**

Task 1 에서 추가한 `// ── Stage 3 subtitle inline edit` 섹션의 `serialize_srt` 함수 **바로 뒤** 에 추가:

```rust
pub(crate) async fn save_subtitle_edits_inner(
    db: &crate::db::Db,
    output_id: i64,
    cues: Vec<SubtitleCue>,
) -> Result<(), String> {
    let meta_path: String = db
        .with(|conn| {
            conn.query_row(
                "SELECT file_path FROM stage_outputs \
                  WHERE id=?1 AND output_type='audio_pack'",
                rusqlite::params![output_id],
                |r| r.get::<_, Option<String>>(0),
            )
            .map(|fp| fp.unwrap_or_default())
            .map_err(|e| anyhow::anyhow!(e))
        })
        .map_err(|e| e.to_string())?;

    if meta_path.is_empty() {
        return Err(format!(
            "audio_pack output {} has no file_path",
            output_id
        ));
    }

    let meta_pathbuf = std::path::PathBuf::from(&meta_path);
    let parent = meta_pathbuf
        .parent()
        .ok_or_else(|| format!("invalid meta path: {}", meta_path))?;
    let srt_str = parent.join("subtitles.srt").to_string_lossy().to_string();

    let abs = allowlisted_output_path_for_write(&srt_str, "stage3")?;
    let content = serialize_srt(&cues);
    write_no_symlink(&abs, content.as_bytes()).map_err(|e| e.to_string())?;

    db.with(|conn| {
        conn.execute(
            "UPDATE stage_outputs SET user_edited=1 WHERE id=?1",
            rusqlite::params![output_id],
        )
        .map(|_| ())
        .map_err(|e| anyhow::anyhow!(e))
    })
    .map_err(|e| e.to_string())?;

    Ok(())
}
```

`allowlisted_output_path_for_write` 가 path 의 parent 를 canonicalize 하므로, srt 파일이 미리 존재해야 (또는 parent 디렉토리가 존재해야) 성공. test 의 helper 가 srt_path 를 미리 write 해두니까 OK.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cargo test --manifest-path src-tauri/Cargo.toml save_subtitle_edits 2>&1 | tail -10
```

Expected: `test result: ok. 1 passed`.

- [ ] **Step 5: Commit**

`/local-commit` 권장 메시지:

```
feat(stage3): save_subtitle_edits_inner — cues 받아 srt 덮어쓰기

audio_pack row 의 file_path 의 parent 디렉토리에서 subtitles.srt
경로를 derive 한 뒤 cues 를 SRT 로 직렬화해 disk 에 덮어쓰고
stage_outputs.user_edited 만 토글. edited_data_json 은 audio meta
보존 위해 건드리지 않는다.
```

---

## Task 3: Backend — path traversal 차단 테스트

**Files:**
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: Write the failing test (실제로는 동작 검증 = 이미 PASS 가능, 명시적 회귀 방어 케이스 추가)**

`save_subtitle_edits` 테스트 섹션에 추가:

```rust
    #[test]
    fn save_subtitle_edits_rejects_path_outside_stage3() {
        let db_dir = temp_test_dir("audio_db_traverse");
        let db = Arc::new(crate::db::Db::open(&db_dir.join("app.db")).unwrap());

        // file_path 가 output/stage3 밖을 가리킴 → traversal
        let attacker_path = "/tmp/not_in_output/meta.json";
        let oid: i64 = db
            .with(|conn| {
                conn.execute(
                    "INSERT INTO runs (keyword, status, started_at) VALUES ('q','completed',1)",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_runs (run_id, stage, stage_order, status) \
                     VALUES (1,'tts',3,'completed')",
                    [],
                )?;
                conn.execute(
                    "INSERT INTO stage_outputs (stage_run_id, output_type, original_data_json, file_path, status, created_at) \
                     VALUES (1, 'audio_pack', '{}', ?1, 'active', 1)",
                    rusqlite::params![attacker_path],
                )?;
                Ok(conn.last_insert_rowid())
            })
            .unwrap();

        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "x".into(),
        }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        let result = rt.block_on(async {
            super::save_subtitle_edits_inner(&db, oid, cues).await
        });

        assert!(result.is_err());
        let err = result.unwrap_err();
        assert!(
            err.contains("path outside output/stage3") || err.contains("No such file"),
            "expected path traversal error, got: {err}"
        );
    }
```

(test 는 두 가지 가능한 에러 메시지 — canonicalize 실패 vs allowlist 거부 — 둘 다 허용. 핵심은 **Err 반환** 자체.)

- [ ] **Step 2: Run test to verify behavior**

```bash
cargo test --manifest-path src-tauri/Cargo.toml save_subtitle_edits_rejects 2>&1 | tail -10
```

Expected: `test result: ok. 1 passed` (이미 Task 2 의 구현이 allowlist 검증을 호출하므로 통과).

- [ ] **Step 3: 추가 회귀 — edited_data_json 보존**

```rust
    #[test]
    fn save_subtitle_edits_preserves_edited_data_json() {
        let (db, srt_path, oid) =
            temp_db_with_audio_pack_in_stage3("1\n00:00:00,000 --> 00:00:01,000\nold\n");

        // 기존 edited_data_json 에 임의 값 미리 박아둠
        db.with(|conn| {
            conn.execute(
                "UPDATE stage_outputs SET edited_data_json='{\"keep\":\"this\"}' WHERE id=?1",
                rusqlite::params![oid],
            )
            .map(|_| ())
            .map_err(|e| anyhow::anyhow!(e))
        })
        .unwrap();

        let cues = vec![super::SubtitleCue {
            index: 1,
            start_s: 0.0,
            end_s: 1.0,
            text: "new".into(),
        }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            super::save_subtitle_edits_inner(&db, oid, cues).await.unwrap();
        });

        let edited: Option<String> = db
            .with(|conn| {
                conn.query_row(
                    "SELECT edited_data_json FROM stage_outputs WHERE id=?1",
                    rusqlite::params![oid],
                    |r| r.get(0),
                )
                .map_err(|e| anyhow::anyhow!(e))
            })
            .unwrap();
        assert_eq!(edited.as_deref(), Some("{\"keep\":\"this\"}"));

        let _ = std::fs::remove_dir_all(srt_path.parent().unwrap());
    }
```

- [ ] **Step 4: Run all subtitle tests**

```bash
cargo test --manifest-path src-tauri/Cargo.toml save_subtitle_edits 2>&1 | tail -10
```

Expected: `test result: ok. 3 passed`.

- [ ] **Step 5: Commit**

권장 메시지:

```
test(stage3): save_subtitle_edits 의 path traversal + edited_data_json 보존 회귀 테스트
```

---

## Task 4: Backend — `#[tauri::command]` wrapper + invoke_handler 등록

**Files:**
- Modify: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs:35-77`

- [ ] **Step 1: Write the failing test (skip — wrapper 만 추가하는 단계, 동작은 inner 가 이미 검증됨. invoke_handler 등록 누락 시 frontend 단계에서 IPC 에러로 표면화)**

대신 lib.rs 변경이 빌드를 깨뜨리는지 확인할 cargo build 만.

- [ ] **Step 2: Add `#[tauri::command]` wrapper in `commands.rs`**

Task 2 의 `save_subtitle_edits_inner` **바로 뒤** 에 추가:

```rust
#[tauri::command]
pub async fn save_subtitle_edits(
    db: tauri::State<'_, std::sync::Arc<crate::db::Db>>,
    output_id: i64,
    cues: Vec<SubtitleCue>,
) -> Result<(), String> {
    save_subtitle_edits_inner(db.inner(), output_id, cues).await
}
```

- [ ] **Step 3: Register in `lib.rs` invoke_handler**

`src-tauri/src/lib.rs` 의 invoke_handler 배열에서 line 53 `commands::set_active_script,` **바로 다음 줄** 에 추가:

```rust
            commands::save_subtitle_edits,
```

- [ ] **Step 4: Run cargo build + tests**

```bash
cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -10
cargo test --manifest-path src-tauri/Cargo.toml save_subtitle_edits 2>&1 | tail -10
```

Expected: build 성공, `test result: ok. 3 passed` 유지.

- [ ] **Step 5: Commit**

권장 메시지:

```
feat(stage3): save_subtitle_edits Tauri command 노출

invoke_handler 에 등록해 frontend 가 호출 가능. 인자는 outputId
와 SubtitleCue 배열, 검증은 inner 의 allowlist + write_no_symlink.
```

---

## Task 5: Frontend — `api.saveSubtitleEdits` wrapper + 테스트

**Files:**
- Modify: `frontend/src/api/commands.ts`
- Modify: `frontend/src/api/__tests__/commands.test.ts`

- [ ] **Step 1: Write the failing test**

`frontend/src/api/__tests__/commands.test.ts` 의 `saveScriptEdits` 테스트 직후 (line 171 의 `saveBriefEdits` 테스트 패턴 참고) 추가:

```typescript
  it("saveSubtitleEdits invokes save_subtitle_edits", async () => {
    invokeMock.mockResolvedValue(undefined);
    await api.saveSubtitleEdits({
      outputId: 42,
      cues: [
        { index: 1, start_s: 0, end_s: 1, text: "안녕" },
        { index: 2, start_s: 1, end_s: 2, text: "여러분" },
      ],
    });
    expect(invokeMock).toHaveBeenCalledWith("save_subtitle_edits", {
      outputId: 42,
      cues: [
        { index: 1, start_s: 0, end_s: 1, text: "안녕" },
        { index: 2, start_s: 1, end_s: 2, text: "여러분" },
      ],
    });
  });
```

(invokeMock 의 정확한 이름은 파일 상단 `vi.mock` 셋업을 확인해서 일치시킨다. `saveBriefEdits` 테스트가 쓰는 변수를 그대로 모방.)

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && pnpm test -- --run src/api/__tests__/commands.test.ts 2>&1 | tail -15
```

Expected: `api.saveSubtitleEdits is not a function`.

- [ ] **Step 3: Add wrapper**

`frontend/src/api/commands.ts` 의 `saveScriptEdits` (line 128) 직후에 추가:

```typescript
  saveSubtitleEdits: (args: {
    outputId: number;
    cues: { index: number; start_s: number; end_s: number; text: string }[];
  }) => invoke<void>("save_subtitle_edits", args),
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd frontend && pnpm test -- --run src/api/__tests__/commands.test.ts 2>&1 | tail -10
```

Expected: 새 테스트 PASS.

- [ ] **Step 5: Commit**

권장 메시지:

```
feat(stage3): saveSubtitleEdits API 래퍼 추가

save_subtitle_edits Tauri command 호출용 frontend wrapper.
outputId + cues 배열을 받아 그대로 invoke.
```

---

## Task 6: Frontend — store `updateCue` + 테스트

**Files:**
- Modify: `frontend/src/views/stage3/store/tts.ts`
- Modify: `frontend/src/views/stage3/store/tts.test.ts`

- [ ] **Step 1: Write the failing test**

`frontend/src/views/stage3/store/tts.test.ts` 끝부분에 새 describe 추가:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
// 기존 import 활용 — 파일 상단 그대로

describe("createTtsStore.updateCue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates only the targeted cue text and preserves others", () => {
    const store = createTtsStore();
    // 내부적으로 cues setter 가 노출되지 않으므로, parseSrt 를 통해 초기값 주입.
    // 대신 store 가 updateCue 호출 전 cues=[] 인 상태에서는 noop 임을 확인.
    expect(store.cues().length).toBe(0);

    // 외부 주입 경로가 없으므로 별도 setter 가 노출돼야 함 — 또는
    // updateCue 가 store 내부적으로만 의미. 이 테스트는 단순 호출이
    // 에러 없이 끝나는지 + 외부에서 관측되는 부작용 확인.
    store.updateCue(0, "new");
    expect(store.cues().length).toBe(0); // 빈 배열엔 영향 없음
  });
});
```

(`createTtsStore` 가 cues setter 를 외부에 노출하지 않으면 의미 있는 테스트가 어려움. 그러면 Step 3 에서 setCues 도 함께 노출하거나, `load` 의 내부 path 를 통해 검증.)

**대안 (권장)**: `load` mock 으로 cues 주입 후 updateCue 동작 확인. 단, `load` 가 `api.readSubtitleFile` 을 호출하므로 mock 셋업 필요. 더 간단히 — store 가 내부에 `setCues` 를 노출하지 않더라도 `load` 직후 `cues()` 가 채워지는 걸 활용.

테스트 단순화 — `load` 흐름 mock 후 검증:

```typescript
import { vi, describe, it, expect, beforeEach } from "vitest";
import { createTtsStore } from "./tts";

vi.mock("@/api/commands", () => ({
  api: {
    listRecentScripts: vi.fn(async () => []),
    listRecentAudioPacks: vi.fn(async () => []),
    readAudioMeta: vi.fn(async () =>
      JSON.stringify({ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 1 })
    ),
    readSubtitleFile: vi.fn(
      async () => "1\n00:00:00,000 --> 00:00:01,000\nold\n\n2\n00:00:01,000 --> 00:00:02,000\nkeep\n"
    ),
    readAudioFile: vi.fn(async () => new Uint8Array().buffer),
  },
}));

describe("createTtsStore.updateCue", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates only the targeted cue text, preserves timestamps and other cues", async () => {
    const store = createTtsStore();
    await store.load({
      id: 1,
      stage_run_id: 1,
      output_type: "audio_pack",
      original_data_json: "{}",
      edited_data_json: null,
      user_edited: false,
      file_path: "output/stage3/run/meta.json",
      status: "active",
      created_at: 1,
    } as any);

    expect(store.cues()).toHaveLength(2);
    expect(store.cues()[0].text).toBe("old");

    store.updateCue(0, "new");

    expect(store.cues()[0].text).toBe("new");
    expect(store.cues()[0].start_s).toBe(0); // timestamp 보존
    expect(store.cues()[0].end_s).toBe(1);
    expect(store.cues()[1].text).toBe("keep"); // 다른 cue 보존
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && pnpm test -- --run src/views/stage3/store/tts.test.ts 2>&1 | tail -15
```

Expected: `store.updateCue is not a function`.

- [ ] **Step 3: Implement `updateCue`**

`frontend/src/views/stage3/store/tts.ts` 의 `clear()` 함수 직전에 추가:

```typescript
  function updateCue(index: number, text: string) {
    setCues((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.slice();
      next[index] = { ...next[index], text };
      return next;
    });
  }
```

그리고 return 객체에 `updateCue` 노출:

```typescript
  return { scripts, audioPacks, meta, cues, audioUrl, refresh, load, clear, updateCue };
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd frontend && pnpm test -- --run src/views/stage3/store/tts.test.ts 2>&1 | tail -10
```

Expected: 새 테스트 PASS.

- [ ] **Step 5: Commit**

권장 메시지:

```
feat(stage3): TTS store 에 updateCue 추가

cue index 와 새 text 받아 해당 cue 의 text 만 갱신하고 timestamp
+ 다른 cue 들은 보존. 인라인 자막 편집의 로컬 시그널 갱신용.
```

---

## Task 7: Frontend — `SubtitleCueRow` 컴포넌트 신규 + 단위 테스트

**Files:**
- Create: `frontend/src/views/stage3/SubtitleCueRow.tsx`
- Create: `frontend/src/views/stage3/__tests__/SubtitleCueRow.test.tsx`

- [ ] **Step 1: Write the failing test**

`frontend/src/views/stage3/__tests__/SubtitleCueRow.test.tsx` 신규 파일:

```tsx
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";

import { SubtitleCueRow } from "../SubtitleCueRow";
import type { Cue } from "../lib/parseAudioMeta";

const cue: Cue = { index: 1, start_s: 3, end_s: 8, text: "그럼 심리아 의 이면" };

describe("SubtitleCueRow", () => {
  it("calls onSeek with start_s when timestamp button clicked", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    fireEvent.click(screen.getByRole("button", { name: /00:03/ }));
    expect(onSeek).toHaveBeenCalledWith(3);
    expect(onCueEdit).not.toHaveBeenCalled();
  });

  it("calls onCueEdit with new text on textarea blur", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    const ta = screen.getByLabelText(/cue 1 text/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "그럼 심리학 의 이면" } });
    fireEvent.blur(ta);
    expect(onCueEdit).toHaveBeenCalledWith(0, "그럼 심리학 의 이면");
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("does not call onCueEdit when text is unchanged on blur", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    const ta = screen.getByLabelText(/cue 1 text/i) as HTMLTextAreaElement;
    fireEvent.focus(ta);
    fireEvent.blur(ta);
    expect(onCueEdit).not.toHaveBeenCalled();
  });

  it("allows empty text", () => {
    const onSeek = vi.fn();
    const onCueEdit = vi.fn();
    render(() => (
      <SubtitleCueRow cue={cue} onSeek={onSeek} onCueEdit={onCueEdit} />
    ));
    const ta = screen.getByLabelText(/cue 1 text/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "" } });
    fireEvent.blur(ta);
    expect(onCueEdit).toHaveBeenCalledWith(0, "");
  });
});
```

`onCueEdit` 의 첫 인자는 cue 배열의 zero-based index. SubtitleCueRow 가 받는 cue 객체에는 1-based `cue.index` 가 들어있지만, 부모(`AudioReview`)가 `For` 안에서 zero-based index 를 함께 넘기는 게 자연스러워 — Step 3 의 시그니처가 그렇게 잡힘.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && pnpm test -- --run src/views/stage3/__tests__/SubtitleCueRow.test.tsx 2>&1 | tail -15
```

Expected: file not found / import resolve 실패.

- [ ] **Step 3: Implement `SubtitleCueRow`**

`frontend/src/views/stage3/SubtitleCueRow.tsx` 신규:

```tsx
import { createSignal } from "solid-js";

import { formatSeconds } from "@/views/common/stageUtils";
import type { Cue } from "./lib/parseAudioMeta";

interface Props {
  cue: Cue;
  rowIndex?: number; // zero-based; AudioReview 의 For index. 미지정 시 cue.index - 1.
  onSeek: (startS: number) => void;
  onCueEdit: (index: number, text: string) => void;
}

export function SubtitleCueRow(props: Props) {
  const [draft, setDraft] = createSignal(props.cue.text);

  const idx = () =>
    props.rowIndex !== undefined ? props.rowIndex : props.cue.index - 1;

  function handleBlur() {
    if (draft() === props.cue.text) return;
    props.onCueEdit(idx(), draft());
  }

  function handleAutoResize(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  return (
    <div class="subtitle-cue-row">
      <button
        type="button"
        class="subtitle-cue-timestamp mono tabnum"
        onClick={() => props.onSeek(props.cue.start_s)}
      >
        {formatSeconds(props.cue.start_s)} - {formatSeconds(props.cue.end_s)}
      </button>
      <textarea
        class="subtitle-cue-text"
        aria-label={`cue ${props.cue.index} text`}
        rows={1}
        value={draft()}
        onInput={(e) => {
          setDraft(e.currentTarget.value);
          handleAutoResize(e.currentTarget);
        }}
        onBlur={handleBlur}
      />
    </div>
  );
}
```

CSS — 기존 `.subtitle-cue-row` 가 timestamp + text 의 grid/flex 였을 가능성. 새 클래스 `.subtitle-cue-timestamp`, `.subtitle-cue-text` 가 필요하면 `frontend/src/styles/components.css` 에 추가 (Step 3 의 sub-step):

```css
.subtitle-cue-timestamp {
  background: transparent;
  border: 0;
  padding: 4px 8px;
  color: var(--text-secondary);
  cursor: pointer;
  text-align: left;
}
.subtitle-cue-timestamp:hover {
  color: var(--text-primary);
  text-decoration: underline;
}
.subtitle-cue-text {
  flex: 1;
  background: transparent;
  border: 0;
  color: var(--text-primary);
  font-family: inherit;
  font-size: inherit;
  line-height: 1.5;
  padding: 4px 8px;
  resize: none;
  outline: none;
}
.subtitle-cue-text:focus {
  background: var(--bg-soft, rgba(255, 255, 255, 0.04));
  outline: 1px solid var(--border-hairline);
}
```

(정확한 CSS 토큰은 기존 파일의 변수 이름에 맞춘다 — Step 3 작업 시 `grep "subtitle-cue-row" frontend/src/styles/` 로 확인.)

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd frontend && pnpm test -- --run src/views/stage3/__tests__/SubtitleCueRow.test.tsx 2>&1 | tail -10
```

Expected: `4 passed`.

- [ ] **Step 5: Commit**

권장 메시지:

```
feat(stage3): SubtitleCueRow 컴포넌트 추출 + 단위 테스트

timestamp button click → onSeek, text textarea blur → onCueEdit
(변경 없으면 noop). aria-label "cue N text" 로 접근성 확보.
빈 텍스트 허용. textarea auto-resize.
```

---

## Task 8: Frontend — `AudioReview` 통합 (audio ref + SubtitleCueRow + 새 props)

**Files:**
- Modify: `frontend/src/views/stage3/AudioReview.tsx`
- Create: `frontend/src/views/stage3/__tests__/AudioReview.test.tsx`

- [ ] **Step 1: Write the failing integration test**

신규 파일 `frontend/src/views/stage3/__tests__/AudioReview.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, it, expect, vi } from "vitest";

import { AudioReview } from "../AudioReview";
import type { Cue } from "../lib/parseAudioMeta";

const cues: Cue[] = [
  { index: 1, start_s: 0, end_s: 3, text: "first cue" },
  { index: 2, start_s: 3, end_s: 6, text: "second cue" },
];

describe("AudioReview cue interactions", () => {
  it("forwards textarea blur to onCueEdit with zero-based index", () => {
    const onCueEdit = vi.fn();
    render(() => (
      <AudioReview
        mode="complete"
        meta={{ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 6, cost_cents: 0 }}
        audioSrc={null}
        cues={cues}
        onRegenerate={() => {}}
        onSendToStage6={() => {}}
        onCueEdit={onCueEdit}
      />
    ));
    const ta = screen.getByLabelText(/cue 2 text/i) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "edited" } });
    fireEvent.blur(ta);
    expect(onCueEdit).toHaveBeenCalledWith(1, "edited");
  });

  it("seeks audio element when timestamp clicked", () => {
    render(() => (
      <AudioReview
        mode="complete"
        meta={{ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 6, cost_cents: 0 }}
        audioSrc="blob:fake"
        cues={cues}
        onRegenerate={() => {}}
        onSendToStage6={() => {}}
        onCueEdit={() => {}}
      />
    ));
    const audio = document.querySelector("audio")!;
    // jsdom 의 <audio> 는 play() 가 미구현이라 mock.
    audio.play = vi.fn().mockResolvedValue(undefined);

    fireEvent.click(screen.getByRole("button", { name: /00:03/ }));
    expect(audio.currentTime).toBe(3);
    expect(audio.play).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && pnpm test -- --run src/views/stage3/__tests__/AudioReview.test.tsx 2>&1 | tail -15
```

Expected: `onCueEdit` prop 없음 또는 timestamp 가 button 이 아님 → 실패.

- [ ] **Step 3: Update `AudioReview.tsx`**

기존 import 보강:

```tsx
import { SubtitleCueRow } from "./SubtitleCueRow";
```

`Props` interface 에 추가:

```tsx
  onCueEdit?: (index: number, text: string) => void;
```

`AudioReview` 함수 본문 안에 audio ref 추가:

```tsx
  let audioRef: HTMLAudioElement | undefined;

  function handleSeek(startS: number) {
    if (!audioRef) return;
    audioRef.currentTime = startS;
    void audioRef.play();
  }
```

`<audio class="audio-player" ...>` 태그에 `ref={audioRef}` 부착:

```tsx
        <audio
          ref={audioRef}
          class="audio-player"
          src={props.audioSrc ?? undefined}
          controls
          preload="metadata"
        />
```

`subtitle-cue-list` 안의 `<For each={props.cues}>` 블록 교체:

```tsx
              <For each={props.cues}>
                {(cue, i) => (
                  <SubtitleCueRow
                    cue={cue}
                    rowIndex={i()}
                    onSeek={handleSeek}
                    onCueEdit={(idx, text) => props.onCueEdit?.(idx, text)}
                  />
                )}
              </For>
```

- [ ] **Step 4: Run tests + 회귀**

```bash
cd frontend && pnpm test -- --run src/views/stage3/__tests__/AudioReview.test.tsx 2>&1 | tail -10
cd frontend && pnpm test -- --run src/views/stage3 2>&1 | grep -E "Test Files|Tests" | head -5
```

Expected: AudioReview.test 의 2 PASS, Stage3 전체 테스트에 새로 깨진 것 없음 (pre-existing 외 추가 실패 없음).

- [ ] **Step 5: Commit**

권장 메시지:

```
feat(stage3): AudioReview 에 audio ref + cue 편집 prop 통합

<audio ref> 로 currentTime seek + play 호출, subtitle-cue-list 의
For 안 인라인 JSX 를 SubtitleCueRow 로 교체. 새 prop onCueEdit 가
zero-based row index + 새 텍스트로 부모에 위임.
```

---

## Task 9: Frontend — `Stage3Canvas` 가 store.updateCue + api.saveSubtitleEdits 묶기

**Files:**
- Modify: `frontend/src/views/stage3/Stage3Canvas.tsx`
- Modify: `frontend/src/views/stage3/__tests__/Stage3Canvas.test.tsx`

- [ ] **Step 1: Write the failing test**

`frontend/src/views/stage3/__tests__/Stage3Canvas.test.tsx` 의 mock 객체에 `saveSubtitleEdits` 추가, 새 it 블록:

```typescript
// 기존 mocks 객체에 추가
saveSubtitleEdits: vi.fn(async () => undefined),
```

기존 describe 의 끝에 추가:

```typescript
  it("calls saveSubtitleEdits when a cue is edited", async () => {
    mocks.api.listRecentRuns.mockResolvedValue([run]);
    mocks.api.listStageRuns.mockResolvedValue([ttsRun]);
    // audio_pack output 이 selected 가 되도록 mock + readSubtitleFile 가 cues 한 개 리턴
    mocks.api.listStageOutputs = vi.fn(async () => [
      {
        id: 55,
        stage_run_id: 40,
        output_type: "audio_pack",
        original_data_json: "{}",
        edited_data_json: null,
        user_edited: false,
        file_path: "output/stage3/run/meta.json",
        status: "completed",
        created_at: 2,
      },
    ]);
    mocks.api.readAudioMeta = vi.fn(async () =>
      JSON.stringify({ brief_id: "x", voice: "nova", model: "tts-1", duration_s: 1 })
    );
    mocks.api.readSubtitleFile = vi.fn(
      async () => "1\n00:00:00,000 --> 00:00:01,000\nold\n"
    );
    mocks.api.readAudioFile = vi.fn(async () => new Uint8Array().buffer);

    render(() => <Stage3Canvas projectId={7} />);

    const ta = (await screen.findByLabelText(/cue 1 text/i)) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "new" } });
    fireEvent.blur(ta);

    await waitFor(() =>
      expect(mocks.api.saveSubtitleEdits).toHaveBeenCalledWith({
        outputId: 55,
        cues: [{ index: 1, start_s: 0, end_s: 1, text: "new" }],
      }),
    );
  });
```

(test 셋업 디테일은 기존 Stage3Canvas.test.tsx 의 mock 셋업과 fixtures 를 일치시키는 방향으로 — 실제 작업 시 파일 상단의 `mocks` 정의를 보고 prop 명, 변수 이름을 정확히 맞춘다.)

- [ ] **Step 2: Run test to verify it fails**

```bash
cd frontend && pnpm test -- --run src/views/stage3/__tests__/Stage3Canvas.test.tsx 2>&1 | tail -20
```

Expected: `saveSubtitleEdits` 호출 없음.

- [ ] **Step 3: Implement in `Stage3Canvas.tsx`**

기존 `selected()` 가 audio_pack RecentStageAsset 을 들고 있음 — id 가 있음. `spawn()` 함수 부근에 새 핸들러 추가:

```tsx
  function handleCueEdit(index: number, text: string) {
    const asset = selected();
    if (!asset) return;
    store.updateCue(index, text);
    void api
      .saveSubtitleEdits({
        outputId: asset.id,
        cues: store.cues().map((c) => ({
          index: c.index,
          start_s: c.start_s,
          end_s: c.end_s,
          text: c.text,
        })),
      })
      .catch((e: unknown) => {
        console.error("saveSubtitleEdits failed", e);
      });
  }
```

(파일 상단 import 에 `api` 가 이미 있는지 확인. 없으면 `import { api } from "@/api/commands";` 추가.)

기존 `<AudioReview ... />` JSX (두 곳: generating 모드와 complete 모드) 에 prop 추가:

```tsx
        onRegenerate={() => setSheetOpen(true)}
        onSendToStage6={sendToStage6}
        onCueEdit={handleCueEdit}
```

(두 호출 지점 — generating + complete — 모두 동일.)

`selected()` 가 정의되어 있지 않다면 `Stage3Canvas` 의 기존 `audio asset selection` 로직을 확인해서 `selected()` 또는 동등한 이름으로 교체한다. (현재 코드는 `function sendToStage6() { const asset = selected(); ... }` 가 존재하므로 그 시그니처 그대로 사용.)

- [ ] **Step 4: Run tests + 회귀**

```bash
cd frontend && pnpm test -- --run src/views/stage3 2>&1 | grep -E "Test Files|Tests" | head -5
```

Expected: 새 테스트 PASS, 기존 Stage3 테스트 회귀 없음.

- [ ] **Step 5: Commit**

권장 메시지:

```
feat(stage3): Stage3Canvas 가 cue 편집을 store + IPC 로 wire 함

AudioReview 의 onCueEdit 콜백을 받아 store.updateCue 로 로컬
시그널 갱신 + api.saveSubtitleEdits 로 disk + DB 영구화.
실패 시 콘솔 에러만 — 낙관적 업데이트 유지.
```

---

## Task 10: 최종 회귀 + 수동 smoke 가이드

**Files:** 변경 없음. 검증 + 문서.

- [ ] **Step 1: Cargo full test**

```bash
cargo test --manifest-path src-tauri/Cargo.toml 2>&1 | tail -10
```

Expected: 모든 backend 테스트 통과, 새로 추가된 3건 (save_subtitle_edits_writes / rejects / preserves) 포함.

- [ ] **Step 2: Frontend full test**

```bash
cd frontend && pnpm test -- --run 2>&1 | grep -E "Test Files|Tests" | head -5
```

Expected: pre-existing 2건 (Stage1Canvas / VideoReview) 외 새로 깨진 테스트 없음.

- [ ] **Step 3: 수동 smoke (사용자 측)**

다음 안내를 사용자에게 전달:

> 1. `pnpm --dir frontend tauri:dev` 로 dev 띄우기
> 2. 기존 Stage 3 결과가 있는 프로젝트 (예: `회피형-연애--20260512-222742`) 에서 AudioReview 진입
> 3. 자막 cue 행의 timestamp 클릭 → audio 가 해당 시간으로 점프 + 재생
> 4. cue text 영역 클릭 → 텍스트 수정 → 다른 곳 클릭 (blur)
> 5. `output/stage3/<brief>/subtitles.srt` 를 외부 편집기로 열어 수정 내용 반영 확인
> 6. app 종료 후 `sqlite3 ~/Library/Application\ Support/<bundle>/app.db 'SELECT user_edited FROM stage_outputs WHERE id=<id>'` 가 `1` 인지 확인 (선택)

- [ ] **Step 4: Commit (변경 없으면 skip)**

이 task 에서 코드 변경은 없으므로 별도 commit 없음. 단계별 commit 이 이미 9개 누적된 상태.

---

## 자가 검토 결과

- **Spec coverage**: spec §2 사용자 흐름 → Task 7+8+9. spec §3 UI 변경 → Task 7+8. spec §4 컴포넌트 → Task 5+6+7+8+9. spec §5 SRT 직렬화 → Task 1. spec §6 Data flow → Task 8+9. spec §7 edge cases → Task 7 (빈 텍스트), Task 3 (edited_data_json 보존, path traversal). spec §8 Testing → 각 task 내 step 1 (TDD). 빠짐 없음.
- **Placeholder scan**: "TBD" / "implement later" 없음. 모든 step 에 실제 code block 또는 명령. CSS step 의 "기존 토큰 확인" 은 작업 시점에 grep 으로 단순 lookup 이라 placeholder 아님.
- **Type consistency**: backend `SubtitleCue { index: i64, start_s: f64, end_s: f64, text: String }` ↔ frontend `{ index: number; start_s: number; end_s: number; text: string }` 일치. 콜백 이름 `onCueEdit` 일관 (Task 7/8/9). `saveSubtitleEdits` 인자 keys `outputId` + `cues` 일관 (Task 5/9).
