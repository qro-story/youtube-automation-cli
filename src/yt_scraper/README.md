# yt_scraper — Stage 0: 바이럴 후보 영상 크롤러

키워드 한 개를 받아 **YouTube Data API v3** 로 검색하고, 채널 평균 대비 outlier 점수를 매겨 상위 N개 후보 영상을 JSON 으로 떨어뜨린다. 이후 stage (`yt_benchmarker`) 의 입력이 된다.

## 입출력 계약

| 항목 | 값 |
|---|---|
| **입력** | CLI argument `query` (검색 키워드, 한국어/영문 가능) |
| **출력 파일** | `output/<safe_query>__<YYYYMMDD_HHMMSS>.json` |
| **출력 스키마** | `{ query, fetched_at, params, quota_used, diagnostics, candidates: [{ rank, video_id, url, title, channel_*, subscriber_count, published_at, duration_seconds, type, region, stats, scores, thumbnail_url, description }] }` |
| **stdout** | JSON-line 프로토콜 이벤트 (`started`, `progress`, `output_saved`, `completed`) |
| **stderr** | 사람용 검색 로그, 요약 표, 저장 경로, quota 사용량 |
| **환경변수** | `YOUTUBE_API_KEY` (필수, `.env` 에서 로드) |
| **캐시** | `data/cache.db` (SQLite). channel metadata / channel recent avg / video stats 별 TTL 적용 |

> 다운스트림(stage 1) 은 이 JSON 을 그대로 입력으로 사용한다. **`candidates[].video_id`, `url`, `channel_id`, `stats`, `scores`** 필드는 외부 계약이므로 변경 시 반드시 README 갱신. `diagnostics` 는 앱 UI 가 검색 수 → enrich 수 → gate 통과 수 → 저장 수를 보여주기 위한 관찰 필드다.

## 모듈 구조

```
yt_scraper/
├── cli.py             # argparse + 파이프라인 오케스트레이션 (entry point: yt-scraper)
├── config.py          # 임계값 프로파일, 캐시 TTL, quota 정책, 기본 검색 파라미터
├── cache.py           # SQLite 기반 TTL 캐시 (Cache 클래스)
├── api/
│   ├── client.py      # YouTubeClient: search/videos/channels/playlistItems wrapper
│   └── quota.py       # QuotaTracker (warn/refuse 임계 + QuotaExceededError)
└── pipeline/
    ├── search.py      # [2] search.list → video ID 후보 수집
    ├── enrich.py      # [3] videos.list 로 stats/snippet/contentDetails 보강
    ├── filter.py      # [4] type별 1차 게이트 (min_views, min_likes, duration)
    ├── score.py       # [5][6] 채널 최근 N개 평균 대비 outlier 점수 산출
    └── output.py      # [7] JSON payload 생성, 파일 저장, stdout 요약 표
```

오케스트레이션 흐름은 `cli._run_pipeline` 에 그대로 number-step 코멘트로 남아 있다 (`[2]`, `[3]`, `[4]`, `[5][6]`, `[7]`).

## 실행 방법

```bash
# 설치 (저장소 루트에서)
pip install -e ".[dev]"

# 환경변수 세팅
cp .env.example .env  # YOUTUBE_API_KEY 입력

# 기본 실행 (KR+US 30일 long+short 상위 30개)
yt-scraper "AI 뉴스"

# 옵션
yt-scraper "AI 뉴스" --days 7 --type long --region KR --top 20
yt-scraper "AI 뉴스" --min-views 50000 --min-likes 500
yt-scraper "AI 뉴스" --no-cache --output ./tmp
```

CLI 주요 옵션:
- `--days N` (기본 30) — lookback 윈도우
- `--type {long,short,all}` (기본 `all`) — duration 게이트 프로파일 선택
- `--region KR,US` (기본 `KR,US`) — 콤마 구분 region code
- `--top N` (기본 30) — 최종 출력 개수
- `--min-views`, `--min-likes` — 게이트 임계값 override (long/short 양쪽에 동일 적용)
- `--no-cache` — disk cache 무시 (in-memory only)
- `--output DIR` (기본 `output/`) — 저장 위치
- `--run-id INT` — app.db run id reserved 인자. DB 기반 입력 lookup 은 아직 연결되지 않았으므로 현재는 검색어 positional 입력을 사용.

Tauri 앱에서는 `New project` 와 Stage 0 `New Search` 모두 위 옵션 중 `--days`, `--type`, `--region`, `--top`, `--min-views`, `--min-likes`, `--no-cache` 만 노출한다. `--output` 은 backend 가 루트 `output/` 아래로 강제하므로 webview 입력으로 받지 않는다.

## stdout JSON-line 프로토콜

이 stage 의 stdout 은 [yt_common.protocol](../yt_common/README.md) 의 JSON-line 이벤트만 출력. 사람-친화 로그는 stderr 로 분리.

이 stage 가 발행하는 이벤트:
- `started` — main() 진입 시
- `progress` — 검색 중, 채널 메타 수집 중, 점수 산출 중 등 의미있는 단계마다
- `output_saved` — candidates JSON 파일 저장 직후
- `completed` — 정상/취소/실패 종료 시 (`status` 필드: completed | cancelled | failed)

Tauri 가 line-by-line 파싱해 frontend 로 emit + cost_events / stage_runs 테이블 갱신.

## 현재 상태 / 제약

- **Stage 0 완료 상태** — 정상 동작 검증됨, 수동 smoke test 통과.
- **Outlier 점수 fallback** — 채널 최근 영상 데이터가 부족(신생 채널 등)하거나 평균이 0인 경우 fallback path 로 점수를 계산한다. 작은 채널의 잭팟 영상을 식별하는 데 우연히 잘 맞는 휴리스틱으로 관찰됨.
- **Quota 관리** — 일일 10,000 unit 기준, 80% warn / 95% refuse. 댓글은 stage 0 에서 수집하지 않는다 (stage 1 옵션).
- **Region 처리** — region 별로 search 를 따로 돌리고 dedupe. `region_for_video` 매핑은 처음 발견한 region 을 기록한다.
- 한 번 호출에 search × N region × 2페이지 + videos.list 일괄 + channels.list + playlistItems.list 가 들어간다 — quota 가 빠듯하면 `--region` 을 좁히거나 `--days` 를 줄여라.
