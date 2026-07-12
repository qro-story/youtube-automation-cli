# yt-scraper

Step 0 of YouTube video automation pipeline. Takes a search keyword, returns top 30 viral candidate videos as JSON.

## Setup

```bash
pip install -e ".[dev]"
cp .env.example .env  # then edit .env with your API key
```

## Usage

```bash
yt-scraper "AI 뉴스"
yt-scraper "AI 뉴스" --days 7 --type long --region KR --top 20
```

See `docs/specs/2026-05-07-step0-viral-crawler-design.md` for full spec.


# 메모

1. 86.6초의 tts를 만드는데 openai --model tts-1-hd 모델로 만들었을 때 0.03$가 소모됨.

---

## macOS 데스크톱 앱 (Backend Foundation, v1.0)

이 repo 는 Stage 0~7 CLI 묶음 + Tauri v2 데스크톱 앱을 제공한다.

### 빌드

```bash
# Frontend (Solid placeholder)
pnpm --dir frontend install

# Rust toolchain (한 번만)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y

# Tauri dev
cd /Users/kyle/Documents/projects/youtube-automation
pnpm --dir frontend run tauri:dev
```

### 데이터 위치

- `app.db`: `~/Library/Application Support/youtube-automation/db/app.db` (auto-migrate on launch, WAL mode, 5 tables)
- `output/`: 기존 project repo 안의 `output/` 그대로 (1.1 에서 Library 로 이전 예정)
- 기존 cache.db 7개 + 캐시 디렉토리 3개: `data/` 안에 그대로 (LLM/API response cache 역할)
- `data/`, `output/` 는 runtime 산출물이며 `.gitignore` 대상이다.

### Tauri spawn 보안 경계

GUI 의 stage 실행은 `src-tauri/src/commands.rs` 의 allowlist 를 지난다. Webview 는 stage slug 와 제한된 옵션만 보낼 수 있고, 백엔드가 `stage_order`, 실행 program, env 를 결정한다. GUI 경로에서는 `--output`, `--output-dir`, `--cache-db`, `--remotion-dir` 처럼 임의 파일 위치를 바꾸는 flag 를 허용하지 않는다. 입력 artifact path 는 canonicalize 후 `output/` 하위의 해당 stage 산출물만 통과한다.

### Stage CLI 사용 (변경)

각 stage CLI 의 stdout 은 JSON-line protocol, 진행 로그는 stderr.
`--run-id INT` 는 DB 기반 입력 lookup 용 reserved 인자이며, 실제 lookup 은 다음 Tauri command plan 에서 연결한다.

```bash
# 단독 실행 (stdout 은 JSON 이벤트, stderr 는 한국어 로그)
.venv/bin/python -m yt_scraper.cli "AI 뉴스"

# Tauri command plan 에서 연결 예정
process group setsid + stdout pump + app.db lifecycle 관리
```

### Backend 구성 요소

- 8 stage CLIs (Python + Stage 6 Node/Remotion) — 모두 `yt_common.protocol` 로 통일된 stdout 이벤트
- `yt_common/` — dotenv 로더 + JSON-line protocol (11 tests)
- `db/migrate.py` + `db/migrations/0001_init.sql` — app.db schema (4 tests)
- `src-tauri/src/` — Tauri v2 Rust backend (db, spawn, stdout_reader, cancel, recovery, caffeinate, tray, cost, poll, commands)
- `frontend/` — Vite + Solid UI

### 참조

- 설계 결정: `~/.gstack/projects/qro-story-youtube-automation/kyle-main-design-20260509-112320.md`
- 구현 plan: `docs/superpowers/plans/2026-05-09-macos-app-foundation.md`
