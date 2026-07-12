# yt_storyboarder — Stage 4: script.md → 씬별 영어 이미지 프롬프트

Stage 2 의 `script.md` 를 입력으로 받아, Claude CLI 한 번 호출로 **씬별 영어 이미지 프롬프트가 담긴 `storyboard.json`** 을 만든다. Stage 5 (이미지/영상 생성) 가 이 JSON 을 받아 Flux/Midjourney 같은 이미지 모델을 호출한다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: `script.md` 경로 (Stage 2 출력) |
| **출력 디렉토리** | `output/stage4/<safe_brief_id>/` |
| **출력 파일** | `storyboard.json`, `meta.json`, `inputs/script_snapshot.md` |
| **stdout** | JSON-line 프로토콜 이벤트 (`started`, `progress`, `output_saved`, `completed`) |
| **stderr** | 씬 수 / target_type / aspect_ratio / cache·retry 상태 / global_style 발췌 / 저장 경로 (터미널 확인용) |
| **외부 의존** | `claude` CLI (PATH 에 있어야 함) — `yt_benchmarker.claude_runner` 재사용 |
| **캐시** | `data/stage4_cache.db` — `storyboard_oneshot` 네임스페이스, 7일 TTL |

`storyboard.json` 형식 규약 (`validate.py` 의 `StoryboardFormatError` 가 강제):
- top-level: `schema_version`, `brief_id`, `aspect_ratio`, `global_style`, `scenes`
- 각 scene: `scene_idx`, `label`, `duration_s`, `visual_hint_ko`, `image_prompt`
- `scenes[].scene_idx` 는 script.md 의 `## Scene N` 과 1:1 일치
- `image_prompt` 는 영어, 빈 문자열 금지
- `aspect_ratio` 는 `target_type` 으로부터 자동 결정 (`short` → `9:16`, 그 외 → `16:9`)

## 모듈 구조

```
yt_storyboarder/
├── cli.py        # entry point: yt-storyboarder. 오케스트레이션, exit code 분기
├── config.py     # VERSION, SCHEMA_VERSION, 캐시 경로/TTL/네임스페이스, 정규식, aspect 매핑
├── extract.py    # script.md → ScriptDoc/SceneEntry 파싱 (ScriptParseError)
├── generate.py   # Claude CLI 호출 + 마커 추출 + 캐시 + 통합 retry 1회 (OutputMarkerError)
├── validate.py   # storyboard JSON 형식 검증 (StoryboardFormatError)
├── output.py     # storyboard.json / meta.json / inputs/script_snapshot.md 저장
└── prompts/
    ├── system.md     # Claude system prompt (한 → 영 production prompt 변환 규약)
    └── user.md.tmpl  # ScriptDoc 을 채워 넣는 템플릿
```

## 실행 방법

```bash
# 기본
yt-storyboarder output/stage2/<run_dir>/script.md

# 캐시 무시
yt-storyboarder output/stage2/<run_dir>/script.md --no-cache

# 출력 위치 / 캐시 DB override
yt-storyboarder output/stage2/<run_dir>/script.md --output-dir ./tmp/sb --cache-db ./tmp/c.db

# 자연어 지시로 재생성 — storyboard_v2.json 으로 저장
yt-storyboarder output/stage2/<run>/script.md \
  --regenerate-instructions "scene 3 을 더 어둡게, global_style 에 film grain 추가" \
  --storyboard-version-suffix v2

# instructions 가 있으면 캐시는 자동으로 무시됨 — --no-cache 별도 지정 불필요.
```

CLI 주요 옵션:
- `script_path` (positional, 필수) — Stage 2 `script.md` 경로
- `--output-dir DIR` (기본 `output/stage4`)
- `--no-cache` — 캐시 read·write 모두 skip (강제 재호출)
- `--regenerate-instructions TEXT` — 자연어 재생성 지시. prompt 끝에 "사용자 추가 지시사항" 블록으로 주입. set 되면 cache read/write 모두 skip.
- `--storyboard-version-suffix SUFFIX` — 버전 누적용 파일명 suffix (예: `v2` → `storyboard_v2.json`). 영숫자/'_'/'-' 만 허용. 기존 V1 파일 보존.
- `--cache-db PATH` — 캐시 DB 경로 override
- `--run-id INT` — app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 script.md positional 입력을 사용.

## 현재 상태 / 제약

- **POC 완료** — 3씬 mini fixture 와 6씬 실제 stage 2 산출물(`주식-투자--20260508-083540`) 둘 다로 통합 검증.
- **이미지 프롬프트만** — 비디오 클립 / 차트 데이터 / 인물 모션 별도 자산 타입은 모두 향후 확장. Stage 6 Remotion 이 Ken Burns + 한글 텍스트 오버레이 + 차트 합성을 담당.
- **씬당 이미지 1장 고정** — duration_s 와 무관하게 한 마스터샷.
- **영어 프롬프트** — 한글 텍스트는 이미지에 굽지 않음 (`no text or captions in image`). 한글 자막은 Stage 6 Remotion 별도 레이어로.
- **stdout JSON-line 프로토콜** — `YT_STAGE_RUN_ID` 환경변수를 읽어 `started` → `progress`(Stage 4 시작, Claude 호출, per-scene N개) → `output_saved` → `completed` 이벤트를 순서대로 emit. 산문 로그는 모두 stderr 로 분리.
- **통합 retry 1회** — 마커 추출 → JSON 파싱 → 형식 검증 중 어디서든 실패하면 같은 호출을 한 번 더. 두 번째도 실패 시 exit 2.
- **brief_id → 디렉토리명** — `output.save_result` 가 `[^\w._-]` → `_` 치환. 같은 brief_id 로 다시 돌리면 덮어쓴다.
- **다음 stage** — Stage 5 (이미지 생성) 가 `storyboard.json` 을 입력으로 받는다. 위 형식 규약을 변경할 땐 반드시 README + spec + Stage 5 호환성 같이 점검.
- **버전 누적** — `--regenerate-instructions` + `--storyboard-version-suffix vN` 으로 자연어 재생성 시 `storyboard_v2.json`, `storyboard_v3.json` 누적. `stage_outputs.status` 가 `active`/`inactive` 로 토글되며 (stdout_reader `VERSIONED_OUTPUT_TYPES` 자동 처리), UI 좌측 VersionRail 에서 활성 버전 전환. Tauri command `set_active_storyboard`. Stage 1/2 (brief, scriptwriter_script) 와 동일 패턴.
