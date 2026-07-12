# Stage 3 자막 click-seek + inline 편집 — Design Spec

**Date**: 2026-05-13
**Stage**: 3 (yt_tts / AudioReview)
**Scope**: 자막 cue 행의 timestamp 클릭으로 audio seek + cue text 인라인 편집

## 1. 동기 (Why)

Stage 3 가 만드는 `subtitles.srt` 는 Whisper alignment 결과로, 대부분 정확하지만 **음성은 옳은데 자막만 오타** 인 cue 가 간헐적으로 섞인다. 예: 음성에서 "심리학" 이라 발화했는데 자막은 "심리아". 현재 AudioReview 는 cue 를 read-only 로만 표시해, 이 미스매치를 발견해도 디스크의 `.srt` 를 외부 편집기로 직접 고치고 다시 Stage 6 로 보내야 한다.

동시에 cue 를 들으며 검토하려면 audio player 의 진행 막대를 매번 드래그해야 한다. 자막 옆 timestamp 를 클릭하면 곧장 그 구간으로 점프하는 것이 자연스럽다.

두 기능을 한 번에 도입한다.

## 2. 사용자 흐름

1. 사용자가 Stage 3 AudioReview 진입 — audio + subtitle cue list 표시
2. **검토**: 자막을 읽어 내려가다 의심되는 cue 의 **timestamp (mono 영역)** 를 클릭 → audio 가 그 시각으로 점프 + 자동 재생
3. **편집**: 음성과 자막이 다르면 cue 의 **text 영역** 을 클릭 → textarea 에 커서 진입 → 텍스트 수정 → 다른 곳 클릭/탭 (blur)
4. blur 시점에 디스크 `subtitles.srt` 가 갱신된 cue 전체로 덮어쓰임, DB row 에 `user_edited=1` 표시
5. 이후 Stage 6 영상 편집은 갱신된 srt 를 자동으로 사용 (file 기반)

## 3. UI 변경

```
┌──── subtitle-cue-list 한 행 ─────────────────────────────────┐
│  [00:03 - 00:08]    그럼 심리아 의 이면을 살펴봅시다       │
│   ↑                  ↑                                       │
│   button             textarea (single-line auto-resize)      │
│   click → seek+play  click → focus → edit → blur=save        │
└──────────────────────────────────────────────────────────────┘
```

- **Timestamp 영역**
  - 기존 `<span class="mono tabnum">` → semantic button (또는 click 가능한 span + role="button")
  - hover 시 underline + 커서 pointer 로 시각화
  - click handler: `audioRef.currentTime = cue.start_s` → `audioRef.play()`
- **Text 영역**
  - 기존 `<span>` → `<textarea>` (CSS 로 border 없이 in-place 느낌, rows=1 + auto-resize)
  - 항상 편집 가능 — 별도 "edit 모드" 없음
  - blur 시 부모로 `onSave(index, newText)` 전파

행 hover 시 약간의 background 강조로 click target 임을 암시 (기존 스타일 활용).

## 4. 컴포넌트 구조 변경

### Frontend

**`frontend/src/views/stage3/AudioReview.tsx`**
- `<audio>` element 에 `let audioRef: HTMLAudioElement | undefined` ref 부착
- `subtitle-cue-list` 의 `For` 안 inline JSX → 새 sub-component `SubtitleCueRow` 추출
- `SubtitleCueRow` props:
  - `cue: Cue`
  - `onSeek: (startS: number) => void`
  - `onCueEdit: (index: number, text: string) => void`
- AudioReview 의 새 prop: `outputId?: number` — 저장 대상 audio_pack row id
- AudioReview 의 새 prop: `onCueEdit?: (index: number, text: string) => void` — SubtitleCueRow 의 콜백을 그대로 부모 (Stage3Canvas) 로 forward (이름 통일)

**`frontend/src/views/stage3/store/tts.ts`**
- `updateCue(index: number, text: string)`: 로컬 cues 시그널의 해당 인덱스 text 만 갱신 (다른 필드 보존)

**`frontend/src/views/stage3/Stage3Canvas.tsx`**
- AudioReview 에 `outputId={selected()?.id}` + `onCueEdit={handleCueEdit}` 전달
- `handleCueEdit`: store.updateCue 호출 후 `api.saveSubtitleEdits` 호출

**`frontend/src/api/commands.ts`**
- `saveSubtitleEdits({ outputId, cues })`: `invoke("save_subtitle_edits", { outputId, cues })`

### Backend

**`src-tauri/src/commands.rs`**
- 새 struct `SubtitleCue { index: i64, start_s: f64, end_s: f64, text: String }`
- 새 fn `save_subtitle_edits_inner(db, output_id, cues: Vec<SubtitleCue>) -> Result<(), String>`:
  1. `stage_outputs` 에서 `id=output_id AND output_type='audio_pack'` 로 `file_path` 조회
  2. file_path 의 parent 디렉토리 + `/subtitles.srt` 절대경로 derive
  3. `allowlisted_output_path_for_write(_, "stage3")` 로 path traversal 차단
  4. cues → SRT 텍스트 직렬화 (아래 §5 형식)
  5. `write_no_symlink(&abs, srt.as_bytes())` 로 disk 덮어쓰기
  6. `UPDATE stage_outputs SET user_edited=1 WHERE id=?` (edited_data_json 은 건드리지 않음 — audio meta 보존)
- 새 #[tauri::command] wrapper `save_subtitle_edits`

## 5. SRT 직렬화 규약

각 cue:
```
<index>
<HH:MM:SS,mmm> --> <HH:MM:SS,mmm>
<text (multi-line 허용)>

```
- 마지막 행 뒤 빈 줄로 cue 분리 (SRT 표준)
- `start_s` / `end_s` 는 `f64` → `HH:MM:SS,mmm` 포맷팅 (`format!("{:02}:{:02}:{:02},{:03}", h, m, s, ms)`)
- text 내부에 줄바꿈이 있으면 그대로 보존
- 마지막 cue 뒤에도 단일 newline 으로 종료

검증: `parseSrt(serialize(cues))` round-trip 동일성을 test 로 보장.

## 6. Data Flow

```
사용자 text textarea click → focus → 텍스트 수정 → blur
  │
  ▼
SubtitleCueRow textarea.onblur → props.onCueEdit(index, newText)
  │
  ▼
AudioReview props.onCueEdit(index, newText)
  │
  ▼  (Stage3Canvas)
store.updateCue(index, newText)              ← 로컬 시그널 갱신 (UI 즉시 반영)
api.saveSubtitleEdits({ outputId, cues })
  │
  ▼  (Tauri IPC)
backend save_subtitle_edits_inner:
  1. audio_pack row 의 file_path 조회
  2. parent/subtitles.srt path derive (allowlist 검증)
  3. cues → SRT 직렬화
  4. disk 덮어쓰기 (write_no_symlink)
  5. user_edited=1 UPDATE
  │
  ▼
Stage 6 가 이후 동작 시 disk 의 갱신된 srt 자동 사용
```

## 7. Edge cases / 결정 사항

| 항목 | 결정 | 근거 |
|---|---|---|
| start_s / end_s 편집 | 불허 (UI 상 button, 입력 불가) | 음성 alignment 보호 |
| cue 추가 / 삭제 | 불허 (UI 에 add/del 버튼 없음) | Stage 6 영상 자막 분기 정합성 |
| empty text 저장 | 허용 | SRT spec 가능, 사용자 use case 다양성 수용 |
| multi-line text | 허용 (textarea auto-resize) | SRT 한 cue 내 줄바꿈 표준 |
| seek 후 자동 play | 한다 | "구간으로 이동해서 들을 수 있는" 사용자 의도 |
| 저장 실패 시 UX | 콘솔 에러 + 로컬 시그널은 그대로 (낙관적 업데이트 유지) | 사용자가 다시 blur 하면 재시도. 너무 시끄러운 toast 회피 |
| ESC 키 rollback | P2 (시간 되면) | 현재 use case 는 단순 오타 수정, blur 자동 저장으로 충분 |
| edited_data_json 컬럼 | 건드리지 않음 | audio_pack 의 그 컬럼은 audio meta 보존용. srt 는 disk 가 SoT |

## 8. Testing

### Backend (`src-tauri/src/commands.rs` test module)
- `save_subtitle_edits_writes_srt_and_flags_db`: cues 입력 → disk srt 갱신 + DB user_edited=1
- `save_subtitle_edits_rejects_path_outside_output`: 조작된 file_path 의 path traversal 차단
- `srt_serialize_round_trip`: serialize → parse 후 cues 동일성
- `save_subtitle_edits_preserves_existing_edited_data_json`: 기존 edited_data_json 값 보존

### Frontend (vitest)
- `SubtitleCueRow.test.tsx`: timestamp click → onSeek 호출 / text blur → onSave 호출 / 빈 텍스트 허용
- `AudioReview.test.tsx` 추가 case: `onCueEdit` mock 이 올바른 (index, text) 로 호출
- `Stage3Canvas.test.tsx` 추가 case: `handleCueEdit` → `api.saveSubtitleEdits` 호출

## 9. 비범위 (Non-goals)

- 자막 retiming / 시간 분할
- 자막 자동 맞춤법 검사
- 여러 srt 버전 (active/inactive) — Stage 1/2 의 버전 시스템과 달리 단일 srt 직접 편집만
- 다국어 자막 — 현재 ko 한 줄만
- 자막을 위한 새 stage_outputs row 도입 — disk 가 SoT, audio_pack row 의 user_edited 플래그로 충분

## 10. 구현 규모 추정

- Backend: ~80 LOC + 테스트 30 LOC
- Frontend: ~100 LOC + 테스트 60 LOC
- 약 1.5~2시간 작업 추정

## 11. Follow-up — Raw SRT 통째 편집 모드 (Stage 4 storyboard 패턴 모방)

§3 의 행-단위 cue 인라인 편집 외에, Stage 4 의 storyboard JSON 편집과 동일한 패턴으로 `subtitles.srt` 통째 textarea 편집 모드를 추가한다.

### 11.1 UX

- AudioReview 헤더에 토글 버튼 추가: **`Edit SRT` ↔ `Preview`**
- 토글 ON 상태에서는 cue 리스트 대신 `<textarea>` 한 개가 `subtitles.srt` raw 텍스트를 보여줌 (storyboard 의 `.storyboard-json-editor` CSS 그대로 재활용)
- 토글 ON 일 때 헤더에 명시 **"SRT 저장"** 버튼 노출 (storyboard 의 `JSON 저장` 패턴)
- blur 또는 명시 저장 버튼 → parse → cues 갱신 → 기존 `save_subtitle_edits` 호출
- parse 실패 시 인라인 에러 표시, 저장 차단, raw textarea 그대로 유지

### 11.2 Data flow

```
사용자 토글 ON → AudioReview 가 cues → SRT serialize 해서 textarea 에 표시
사용자 raw 편집 → 텍스트 입력 (로컬 raw 시그널)
blur 또는 "SRT 저장" 클릭
  ↓
parseSrt(raw) 시도
  ├── 실패 → 에러 메시지 표시, 저장 안 함, 토글 유지
  └── 성공 → cues 전체 교체 → api.saveSubtitleEdits({ outputId, cues })
       ↓
backend 가 disk + DB 갱신 (기존 path 그대로)
```

### 11.3 모듈 변경

- `frontend/src/views/stage3/lib/parseAudioMeta.ts` — 역방향 `serializeSrt(cues): string` 추가 (preview ↔ raw 왕복용). Backend 의 Rust `serialize_srt` 와 동일 규약을 TS 로 구현.
- `frontend/src/views/stage3/store/tts.ts` — `setCues(cues: Cue[])` 또는 `replaceCues` 노출 (raw save 후 전체 교체용)
- `frontend/src/views/stage3/AudioReview.tsx` — 헤더에 Edit SRT 토글, raw textarea, parse 에러 inline 표시
- `frontend/src/views/stage3/Stage3Canvas.tsx` — `handleRawSave(rawText)` 핸들러 — parseSrt → replaceCues → saveSubtitleEdits
- (선택) `frontend/src/styles/components.css` — `.subtitle-raw-editor` 또는 storyboard 의 `.storyboard-json-editor` 재활용

### 11.4 결정 사항

| 항목 | 결정 |
|---|---|
| Backend 새 command | 추가하지 않음 — frontend 가 parse 후 기존 `save_subtitle_edits` 호출 |
| Parse 실패 시 저장 | 차단 (낙관적 업데이트 X) — 잘못된 SRT 로 disk 덮어쓰면 위험 |
| 토글 default | `Preview` (행 단위 편집) — 기존 UX 유지 |
| Cue 추가/삭제 | Raw 모드에서는 **허용** (parse 통과만 하면 됨) — §7 의 "cue add/del 금지" 제약은 행 단위 인라인 편집에만 적용 |
| Timestamp 편집 | Raw 모드에서는 **허용** — 음성 alignment 깨질 위험 있으나 사용자 책임 |
| 행 단위 ↔ raw 양방향 | 토글 시 자동 동기 (preview → raw 진입 시 `serializeSrt(cues)`, raw → preview 시 마지막 parse 결과 cues 그대로) |

### 11.5 Testing

- Frontend unit: `serializeSrt` 역방향 round-trip (`parseSrt(serializeSrt(cues)) === cues`)
- Frontend unit: AudioReview 의 Edit SRT 토글 → textarea 노출, parse 성공 시 saveSubtitleEdits 호출, parse 실패 시 에러 표시 + saveSubtitleEdits 미호출
- Frontend unit: Stage3Canvas handleRawSave wiring

### 11.6 구현 규모

- Frontend: ~80 LOC + 테스트 40 LOC
- 약 30~45분 작업 추정
