# yt_benchmarker — Stage 1: 후보 분석 → brief 생성

Stage 0 가 뽑은 바이럴 후보 JSON 을 입력으로 받아, 자막·메타데이터(·옵션 댓글)를 모은 뒤 긴 자막은 영상별 digest + 근거 chunk 로 압축한다. 이후 **Claude CLI 를 두 단계 이상 호출** (긴 자막 digest, Pass 1: 패턴 추출, Pass 2: 차기 영상 brief 작성) 해서 다음 영상의 기획서(`brief.json`) 를 만들어낸다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument: Stage 0 의 `output/<query>__<ts>.json` 경로 |
| **선택 입력** | `--channel-context output/channel_contexts/*.json` — app.db resolver 가 만든 ChannelContext snapshot. `--channel SLUG` 는 CLI 호환용 slug |
| **출력 디렉토리** | `output/stage1/<run_dir_name>/` |
| **출력 파일** | `patterns.json`, `brief.json`, `brief.md`, `meta.json`, `inputs/transcripts.json`, `inputs/transcript_evidence.json`, (옵션) `inputs/comments.json`. 자연어 재생성 시 추가로 `brief_v{N}.json` / `brief_v{N}.md` |
| **stdout** | `yt_common.protocol` JSON-line 이벤트만 출력 (`output_saved` 포함). 사람용 요약과 저장 경로 트리는 stderr |
| **환경변수** | `YOUTUBE_API_KEY` (자막은 별도 라이브러리 사용, `--with-comments` 시 댓글 fetch 에 필요) |
| **외부 의존** | `claude` CLI 가 `PATH` 에 있어야 함 (Pass 1 / Pass 2 둘 다 호출) |
| **캐시** | `data/stage1_cache.db` (자막/자막 digest/댓글/Pass1 patterns) |

`brief.json` 의 핵심 키는 `brief_id`, `video_proposal` (title_primary / hook_first_5s / target_length_seconds / target_type / style_tone …), `structure` (씬 배열) 등. 이 스키마는 **Stage 2 (`yt_scriptwriter`) 입력 계약**이므로 변경 시 양쪽 README 모두 갱신해야 한다.

## 모듈 구조

```
yt_benchmarker/
├── cli.py              # entry point: yt-benchmarker. 파이프라인 오케스트레이션
├── config.py           # 캐시 TTL, Claude CLI 옵션, 자막 언어/재시도, 댓글 quota
├── transcripts.py      # youtube-transcript-api 기반 자막 수집 (ko/en 우선)
├── transcript_digest.py # 긴 자막 digest 캐시 + query-focused evidence chunk 선별
├── comments.py         # commentThreads.list 기반 상위 댓글 수집 (옵션)
├── pass1_patterns.py   # Pass 1: candidates+transcript_evidence(+comments) → patterns.json
├── pass2_brief.py      # Pass 2: patterns + candidates → brief.json
├── claude_runner.py    # Claude CLI subprocess + JSON 응답 파싱/재시도
├── output.py           # run dir 내 결과물 일괄 저장
└── prompts/
    ├── pass1_system.md / pass1_user.md.tmpl
    └── pass2_system.md / pass2_user.md.tmpl
```

## 실행 방법

```bash
# 기본: 자막만 수집해서 brief 생성
yt-benchmarker output/AI_뉴스__20260507_103000.json

# 댓글까지 포함 (YouTube quota 추가 사용)
yt-benchmarker output/AI_뉴스__20260507_103000.json --with-comments

# 후보 상위 N개만 분석
yt-benchmarker output/AI_뉴스__20260507_103000.json --top 10

# brief target_length_seconds 강제 (미지정 시 기본 180초)
yt-benchmarker output/AI_뉴스__20260507_103000.json --target-length-s 240

# app-launched channel context snapshot 을 Pass 2 brief prompt 에 반영
yt-benchmarker output/AI_뉴스__20260507_103000.json \
  --channel maeumchapter \
  --channel-context output/channel_contexts/run_10_benchmarker.json

# Pass 1 결과(patterns.json) 재사용하고 Pass 2 만 다시
yt-benchmarker output/AI_뉴스__20260507_103000.json --skip-pass1

# 자연어 instructions 와 함께 brief 재생성 (기존 brief.json 보존)
yt-benchmarker output/AI_뉴스__20260507_103000.json \
  --skip-pass1 \
  --regenerate-instructions "hook 좀 더 도발적으로" \
  --brief-version-suffix v2

# 자연어 instructions 와 함께 첫 실행 (Pass 1 부터 새로 돌리면서 brief 가이드 적용)
yt-benchmarker output/AI_뉴스__20260507_103000.json \
  --regenerate-instructions "데쿠 톤으로, hook 은 1인칭 회고"
```

CLI 주요 옵션:
- `stage0_json` (positional, 필수) — Stage 0 출력 JSON 경로
- `--with-comments` — 댓글 수집 활성화 (`commentThreads.list`, 별도 quota)
- `--top N` — 입력 후보 중 상위 N개만 분석
- `--max-comments-per-video N` (기본 15) — 비디오당 최대 댓글 수
- `--target-length-s N` — Pass 2 brief 의 `video_proposal.target_length_seconds` 를 강제 (기본 180초)
- `--channel SLUG` — CLI 호환용 channel slug. v1 Python CLI 는 DB 를 직접 읽지 않으므로, 실제 prompt guidance 는 `--channel-context` 가 있을 때만 적용된다.
- `--channel-context PATH` — Tauri backend 가 app.db 에서 channel/profile/latest learning state 를 resolve 해 저장한 JSON snapshot. Stage 1 은 Pass 2 prompt 에 target audience, content pillars, weak topics, winning title patterns, retention issues/goal 을 compact block 으로 주입한다.
- `--skip-pass1` — 기존 `patterns.json` 재사용, Pass 2 만 재실행
- `--regenerate-instructions <text>` — Pass 2 prompt 끝에 사용자 지시사항 block 을 주입. `--skip-pass1` 와 같이 쓰면 기존 patterns.json 재사용해 brief 만 재생성, 단독으로 쓰면 Pass 1 부터 새로 돌리면서 첫 brief 에 가이드 적용. UI 의 NewRunSheet 가 두 path 모두 이 flag 로 spawn 한다.
- `--brief-version-suffix <s>` — brief 출력 파일명을 `brief_<s>.json` / `brief_<s>.md` 로 저장 (기본 `brief.json` 덮어쓰기 방지). 허용 문자 `[A-Za-z0-9_-]+`. UI 는 자동으로 `v{N+1}` 을 산출해 인자로 넘긴다.
- `--no-cache` / `--cache-db PATH` — 캐시 끄기/경로 override
- `--output-dir DIR` (기본 `output/stage1`)
- `--run-id INT` — app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 Stage 0 JSON positional 입력을 사용.

## stdout JSON-line 프로토콜

이 stage 의 stdout 은 [yt_common.protocol](../yt_common/README.md) 의 JSON-line 이벤트만 출력. 사람-친화 로그는 stderr 로 분리.

이 stage 가 발행하는 이벤트:
- `started` — main() 진입 시
- `progress` — Pass 1 시작, Pass 1 완료, Pass 2 시작, Pass 2 완료, 씬별 처리 중 등 의미있는 단계마다
- `output_saved` — 산출물 파일 저장 직후. 현재 canonical `output_type` 은 `patterns` (`patterns.json`) 와 `brief` (`brief.json`) 이다. Tauri recent-asset 조회는 이전 DB row 호환을 위해 legacy `benchmarker_brief` 도 읽는다.
- `completed` — 정상/취소/실패 종료 시 (`status` 필드: completed | cancelled | failed)

Tauri 가 line-by-line 파싱해 frontend 로 emit + cost_events / stage_runs 테이블 갱신.

## 현재 상태 / 제약

- **Stage 1 완료 상태** — Stage 0 → Stage 1 → Stage 2 수동 통합 검증 완료 (`to_be_rich_man` brief 까지).
- **자막 evidence 압축** — 자막이 있으면 `inputs/transcript_evidence.json` 에 영상별 digest 와 관련 chunk 를 저장하고 Pass 1 에는 이 bounded evidence 만 넣는다. 짧은 자막은 휴리스틱 digest, 긴 자막은 캐시된 LLM digest 를 사용한다.
- **자막 fallback** — 자막이 없으면 메타데이터 only 로 Pass 1 에 들어간다. stdout 에 `OK / 자막 없음` 카운트가 찍힘.
- **댓글은 옵션** — 기본 off. 켜면 별도 `QuotaTracker` (1,000 unit) 로 추적, Stage 0 quota 와 분리 관리.
- **Claude CLI 의존** — `claude` 가 PATH 에 없거나 응답 JSON 파싱이 실패하면 `ClaudeCliError` / `ClaudeOutputParseError` 로 종료. JSON 파싱 실패 시 1회 재시도.
- **ChannelContext v1** — app-launched 실행에서는 Tauri 가 `output/channel_contexts/run_<run_id>_benchmarker.json` 을 쓰고 `--channel-context` 로 넘긴다. CLI 단독 실행에서 이 flag 가 없으면 기존처럼 channel guidance 없이 brief 를 만든다.
- **`run_dir_name`** — Stage 0 JSON 의 stem 을 그대로 디렉토리명으로 사용한다 (예: `AI_뉴스__20260507_103000`). 같은 입력으로 다시 돌리면 결과가 덮어쓰기된다.
- **Pass 결과물 분리 저장** — `inputs/transcripts.json`, `inputs/transcript_evidence.json`, `inputs/comments.json` 은 다음 실행/디버깅 시 재사용/검수 용도.
- **다중 brief 버전과 active 마킹** — Tauri UI 가 자연어 재생성을 트리거하면 같은 run dir 안에 `brief_v2.json`, `brief_v3.json` 식으로 누적된다. DB 의 `stage_outputs.status` 컬럼 enum 에 `'active'` / `'inactive'` 가 추가돼, 같은 stage_run 안의 brief row N 개 중 정확히 1 개만 active. UI 의 V1 / V2 / V3 칩이 그 active 와 매칭. 직접 편집 결과는 `edited_data_json` 에도 반영되지만 `file_path` 의 파일이 항상 latest 라 다음 stage 는 file 만 보면 충분하다.
