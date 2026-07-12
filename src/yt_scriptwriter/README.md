# yt_scriptwriter — Stage 2: brief → 씬 단위 한국어 대본

Stage 1 의 `brief.json` 을 입력으로 받아, Claude CLI 를 호출해 **씬 단위로 분할된 한국어 마크다운 대본 (`script.md`)** 을 만든다. 각 씬에는 발화 길이 추정(`duration_s`)과 비주얼 힌트가 메타 주석으로 붙고, 마크다운 상단에는 트레이서빌리티 헤더(`<!-- yt-scriptwriter@<ver> / brief:<id> / generated:<ts> -->`) 가 박힌다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: `brief.json` 경로 (Stage 1 출력) |
| **선택 입력** | `--channel-context output/channel_contexts/*.json` — app.db resolver 가 만든 ChannelContext snapshot. `--channel SLUG` 는 CLI 호환용 slug |
| **필수 입력 키** | `brief_id`, `video_proposal`, `structure` (배열 비어 있으면 거부) |
| **출력 디렉토리** | `output/stage2/<safe_brief_id>/` |
| **출력 파일** | `script.md`, `meta.json`, `inputs/brief_snapshot.json`. 자연어 재생성 시 추가로 `script_v{N}.md` |
| **stdout** | 씬 수 / 길이(target 대비 ±%) / 글자 수 / 저장 경로 트리 |
| **외부 의존** | `claude` CLI (PATH 에 있어야 함). YouTube API 의존 **없음** |
| **캐시** | `data/stage2_cache.db` — `script_oneshot` 키, 7일 TTL |

`script.md` 형식 규약 (`render.py` 의 `ScriptFormatError` 가 강제):
- 상단 1줄: 트레이서빌리티 HTML 코멘트 (`config.TRACEABILITY_PATTERN` regex 매칭)
- 각 씬: `## Scene N — <라벨>` 헤더 → 메타 코멘트 (`<!-- duration_s: X, visual_hint: ... -->`) → 발화 본문
- 한국어 발화 속도 가이드: 5–6자/초 (`KOREAN_CHARS_PER_SECOND_LOW/HIGH`) — OpenAI `tts-1` / `tts-1-hd` (nova @ speed=1.0) 기준 실측. E2E 검증 (825자 → 146.7s = 5.6자/s) 으로 보정

## 모듈 구조

```
yt_scriptwriter/
├── cli.py        # entry point: yt-scriptwriter. brief 로드/검증 + 오케스트레이션
├── config.py     # VERSION, 캐시 TTL/경로, 길이 가이드 상수, regex 패턴
├── generate.py   # Claude CLI 호출 → 마커 사이 마크다운 추출, 캐시, 재시도
├── render.py     # 마크다운 형식 검증 (ScriptFormatError), 씬 파싱, 길이 집계
├── output.py     # script.md / meta.json / inputs/brief_snapshot.json 저장
└── prompts/
    ├── system.md       # Claude system prompt (한국어 대본 작성 규약)
    └── user.md.tmpl    # brief 를 템플릿에 끼워 넣어 user message 구성
```

## 실행 방법

```bash
# 기본 (oneshot 전략)
yt-scriptwriter output/stage1/<run_dir>/brief.json

# 캐시 무시
yt-scriptwriter output/stage1/<run_dir>/brief.json --no-cache

# 출력 위치 override
yt-scriptwriter output/stage1/<run_dir>/brief.json --output-dir ./tmp/script

# app-launched channel context snapshot 을 script prompt 에 반영
yt-scriptwriter output/stage1/<run_dir>/brief.json \
  --channel maeumchapter \
  --channel-context output/channel_contexts/run_10_scriptwriter.json

# 자연어 instructions 와 함께 script 재생성 (기존 script.md 보존)
yt-scriptwriter output/stage1/<run_dir>/brief.json \
  --regenerate-instructions "톤 좀 더 캐주얼하게" \
  --script-version-suffix v2
```

CLI 주요 옵션:
- `brief_path` (positional, 필수) — `brief.json` 경로
- `--strategy {oneshot,per_scene,hybrid}` (기본 `oneshot`) — **현재 POC 는 `oneshot` 만 구현**, 나머지는 `NotImplementedError`
- `--output-dir DIR` (기본 `output/stage2`)
- `--channel SLUG` — CLI 호환용 channel slug. v1 Python CLI 는 DB 를 직접 읽지 않으므로, 실제 prompt guidance 는 `--channel-context` 가 있을 때만 적용된다.
- `--channel-context PATH` — Tauri backend 가 app.db 에서 channel/profile/latest learning state 를 resolve 해 저장한 JSON snapshot. Stage 2 는 voice, intro policy, avoid patterns, retention goal/issues 를 prompt 에 주입하고 cache key 에도 포함한다.
- `--no-cache` / `--cache-db PATH` — 캐시 끄기/경로 override
- `--target-length-s N` — 대본 목표 길이 강제 (초). brief 의 target_length_seconds 와 structure duration_s 를 비율 조정한 뒤 생성.
- `--regenerate-instructions <text>` — 사용자 자연어 지시사항을 prompt 끝에 주입해 script 재생성. UI 의 Re-run modal 이 이 flag 로 spawn. instructions 가 있으면 캐시 자동 우회.
- `--script-version-suffix <s>` — 출력 파일명을 `script_<s>.md` 로 저장 (기본 script.md 덮어쓰기 방지). 허용 `[A-Za-z0-9_-]+`. UI 는 자동으로 `v{N+1}` 산출.
- `--run-id INT` — app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 brief.json positional 입력을 사용.

## stdout JSON-line 프로토콜

이 stage 의 stdout 은 [yt_common.protocol](../yt_common/README.md) 의 JSON-line 이벤트만 출력. 사람-친화 로그는 stderr 로 분리.

이 stage 가 발행하는 이벤트:
- `started` — main() 진입 시
- `progress` — Claude 호출 시작, 씬 N 생성 중 등 의미있는 단계마다
- `output_saved` — script.md 및 산출물 파일 저장 직후
- `completed` — 정상/취소/실패 종료 시 (`status` 필드: completed | cancelled | failed)

Tauri 가 line-by-line 파싱해 frontend 로 emit + cost_events / stage_runs 테이블 갱신.

## 현재 상태 / 제약

- **Stage 2 완료 상태** — `to_be_rich_man` brief 입력으로 7씬 / 180s 대본 생성·수동 검증 완료. E2E 통합 테스트 추가됨 (`tests/`).
- **`oneshot` 전략 한정** — `per_scene`, `hybrid` 는 자리만 잡혀 있고 호출 시 `NotImplementedError`.
- **형식 검증 실패 시 재시도 1회** — Claude 응답 마커 추출 실패 (`OutputMarkerError`) 또는 마크다운 형식 위반 (`ScriptFormatError`) 시 한 번 재시도하고도 실패하면 exit 2.
- **ChannelContext v1** — app-launched 실행에서는 Tauri 가 `output/channel_contexts/run_<run_id>_scriptwriter.json` 을 쓰고 `--channel-context` 로 넘긴다. 이 context 는 첫 15초 도입 정책, channel voice, retention target 을 prompt 에 더하며 cache key 를 바꾼다. flag 가 없으면 기존처럼 channel guidance 없이 실행한다.
- **brief_id → 디렉토리명** — `output.save_result` 가 `[^\w._-]` 를 `_` 로 치환. 같은 brief_id 로 다시 돌리면 덮어쓰기된다.
- **트레이서빌리티 강제** — 헤더에 패키지 버전(`yt_scriptwriter.__version__`)과 brief_id 가 박히므로, 후속 stage 가 어느 brief 에서 어느 버전으로 생성됐는지 역추적 가능.
- **다음 stage** — Stage 3 (TTS) 가 `script.md` 의 씬 본문 + `duration_s` 를 입력으로 받을 예정. 형식 규약을 깨면 다운스트림이 같이 깨지므로, 위 형식 패턴을 변경할 땐 반드시 README 갱신.
- **다중 script 버전과 active 마킹** — Tauri UI 의 Re-run 흐름에서 자연어 재생성을 트리거하면 같은 run dir 안에 `script_v2.md`, `script_v3.md` 식으로 누적된다. DB 의 `stage_outputs.status` 가 `'active'`/`'inactive'` 로 토글되어, 같은 stage_run 안의 script row 중 정확히 1 개만 active. UI 의 V1/V2/V3 칩이 그 active 와 매칭. textarea 통째 편집은 active script.md 의 파일과 DB `edited_data_json` 를 동시에 patch.
