# 0단계 설계: 검색어 → 바이럴 후보 수집기

**작성일**: 2026-05-07
**상태**: Draft (사용자 검토 대기)
**범위**: 유튜브 영상 제작 자동화 파이프라인의 0단계 (1단계 벤치마킹의 입력 생성)

---

## 1. 목적

검색어 1개를 입력받아, 1단계 벤치마킹이 분석할 만한 **바이럴 후보 영상 30개**를 추출하는 CLI 도구를 만든다.

후속 단계는 다음과 같다 (이 문서 범위 외):
- 1단계: 벤치마킹 (LLM 영상 분석, 패턴 추출, 팩트체크)
- 2단계: 대본
- 3단계: 음성+자막
- 4단계: 스토리보드
- 5단계: 이미지+영상
- 7단계: 썸네일

(6단계 편집, 8단계 업로드는 본 자동화 범위에서 제외 — CapCut 자동화 한계로)

## 2. 핵심 설계 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| 데이터 소스 | YouTube Data API v3 only (공식) | TOS 안전, 안정적. retention 데이터는 어차피 어떤 경로로도 못 얻음 |
| 실행 모드 | CLI 일회성 도구 (POC) | 1단계가 시계열 데이터 불필요. 인프라 비용 최소화 |
| 언어/스택 | Python | 후속 AI 단계 SDK 생태계 압도적 |
| Region | KR + US/EN 둘 다 (기본값) | 두 시장 패턴 차이 학습 가치 |
| 시간 범위 | 30일 default, CLI overridable | 트렌드성 + 검증된 패턴 균형 |
| 영상 type | all (long+short) default, type별 임계값 분리 | 두 포맷 절대 수치 차이가 큼 |
| 필터링 전략 | D 패턴: 1차 임계값 게이트 → 2차 Outlier 점수 정렬 | 노이즈 차단 + 채널 대비 잭팟 식별 |
| Outlier 공식 | Channel-Relative: `views / channel_recent_avg_views` | 작은 채널의 잭팟도 공평하게 식별 |
| 출력 개수 | Top 30 | LLM 분석에 통계적 의미 + 토큰 적정 |
| 캐시 | SQLite, TTL 차등 적용 | quota 절약 + 인프라 zero |

## 3. 입출력 명세

### 3.1 입력 (CLI)

```bash
yt-scraper "<검색어>" [OPTIONS]
```

**옵션**:

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `--days <N>` | `30` | 게시일 N일 이내 영상만 |
| `--type <T>` | `all` | `long` \| `short` \| `all` |
| `--region <R>` | `KR,US` | comma-separated. ISO 3166-1 alpha-2 |
| `--top <N>` | `30` | 결과 개수 |
| `--min-views <N>` | (프로파일 기본값) | 1차 게이트 조회수 임계값 오버라이드 |
| `--min-likes <N>` | (프로파일 기본값) | 1차 게이트 좋아요 임계값 오버라이드 |
| `--output <DIR>` | `./output/` | JSON 저장 위치 |
| `--no-cache` | (off) | 캐시 무시하고 모두 새로 fetch |

### 3.2 출력 (JSON 파일)

`output/<query>__<timestamp>.json`

```json
{
  "query": "AI 뉴스",
  "fetched_at": "2026-05-07T10:00:00Z",
  "params": {
    "days": 30,
    "type": "all",
    "regions": ["KR", "US"],
    "top": 30
  },
  "quota_used": 412,
  "candidates": [
    {
      "rank": 1,
      "video_id": "abc123",
      "url": "https://youtube.com/watch?v=abc123",
      "title": "...",
      "channel_id": "...",
      "channel_title": "...",
      "subscriber_count": 150000,
      "published_at": "2026-04-20T12:00:00Z",
      "duration_seconds": 487,
      "type": "long",
      "region": "KR",
      "stats": {
        "views": 1200000,
        "likes": 45000,
        "comments": 2300
      },
      "scores": {
        "outlier_score": 8.7,
        "score_method": "channel_relative",
        "channel_recent_avg_views": 137931,
        "engagement_rate": 0.0395
      },
      "thumbnail_url": "...",
      "description": "..."
    }
  ]
}
```

**주의**: 출력 필드는 실제 API 응답을 보면서 미세조정한다. 위 schema는 v0 가이드라인.

### 3.3 출력 (stdout 요약 테이블)

```
🔍 "AI 뉴스" — 30 candidates from KR+US (last 30 days)

Rank  Outlier  Views     Channel              Title
  1   12.4×    2.3M      AI Insights          GPT-5 출시일 누설
  2    8.7×    1.2M      테크잇슈              "이건 못 막는다" ...
  ...

Saved: output/AI_뉴스__20260507_103000.json (30 items)
Quota used: 412 units (remaining ≈ 9588)
```

## 4. 아키텍처

### 4.1 데이터 흐름

```
[1] 검색어 입력 (CLI)
       ↓
[2] search.list × 2 regions × type별
       → video_id pool (최대 ~500개)
       ↓
[3] videos.list 일괄 조회 → 영상 metadata + stats
       (cache: 6h)
       ↓
[4] 1차 게이트 필터 (type별 임계값)
       → 통과 후보 (~50~200개)
       ↓
[5] 후보 채널들 → channels.list + uploads playlist
       → channel_recent_avg_views 계산
       (cache: 3d)
       ↓
[6] outlier_score = views / channel_recent_avg
       (실패 시 fallback: views / max(subscribers, 1000))
       ↓
[7] 정렬 → Top 30 → JSON 저장 + stdout
```

### 4.2 디렉토리 구조

```
youtube-scraper/
├── pyproject.toml
├── .env.example                # YOUTUBE_API_KEY=
├── .gitignore                  # data/, output/, .env
├── README.md
├── src/yt_scraper/
│   ├── __init__.py
│   ├── cli.py                  # argparse 진입점
│   ├── config.py               # 임계값/TTL 상수, 프로파일
│   ├── api/
│   │   ├── __init__.py
│   │   ├── client.py           # YouTube Data API 래퍼
│   │   └── quota.py            # quota 추적 + 경고
│   ├── pipeline/
│   │   ├── __init__.py
│   │   ├── search.py           # [2] 검색
│   │   ├── enrich.py           # [3] metadata 채움
│   │   ├── filter.py           # [4] 1차 게이트
│   │   ├── score.py            # [5][6] outlier 계산
│   │   └── output.py           # [7] JSON + 테이블
│   └── cache.py                # SQLite TTL 캐시
├── tests/
│   ├── fixtures/               # API 응답 mock JSON
│   ├── test_filter.py
│   ├── test_score.py
│   ├── test_cache.py
│   └── test_pipeline_e2e.py    # 전체 흐름 (mocked API)
├── data/
│   └── cache.db                # SQLite (gitignore)
└── output/                     # 결과 JSON (gitignore)
```

### 4.3 모듈 책임

| 모듈 | 책임 | 부수효과 |
|---|---|---|
| `cli.py` | argparse, 파이프라인 오케스트레이션 | 표준 입출력, 파일 쓰기 |
| `config.py` | 상수 (임계값, TTL, 캐시 경로 등) | 없음 |
| `api/client.py` | YouTube API 호출 래핑, 페이지네이션 | 네트워크 |
| `api/quota.py` | 호출별 quota 비용 누적, 임계값 경고 | 인메모리 |
| `pipeline/search.py` | 검색어 + region + type → video_id 리스트 | 없음 (client 주입) |
| `pipeline/enrich.py` | video_id 리스트 → 영상 메타 | 없음 (client + cache 주입) |
| `pipeline/filter.py` | 메타 리스트 + 임계값 → 통과 후보 | 없음 (순수) |
| `pipeline/score.py` | 후보 + 채널 평균 → outlier 점수 + 정렬 | 없음 (client + cache 주입) |
| `pipeline/output.py` | 정렬된 후보 → JSON + 테이블 | 파일/표준출력 |
| `cache.py` | SQLite TTL 캐시 read/write | 디스크 IO |

**원칙**: pipeline/ 하위는 모두 의존성 주입을 받아 순수 함수처럼 동작 (테스트 용이성). API/cache는 부수효과 격리.

## 5. 핵심 로직 사양

### 5.1 1차 게이트 (type별 프로파일)

`config.py`:

```python
THRESHOLDS = {
    "long": {
        "min_views": 10_000,
        "min_likes": 100,
        "min_duration_s": 60,
        "max_duration_s": None,
    },
    "short": {
        "min_views": 100_000,
        "min_likes": 1_000,
        "min_duration_s": 0,
        "max_duration_s": 60,
    },
}
```

`pipeline/filter.py`:
- 영상의 `duration_seconds`로 type 판정
- 해당 type의 임계값으로 통과/탈락 결정
- 통과 영상에 `type` 필드 부여 (`"long"` | `"short"`)

### 5.2 Outlier 점수

```python
CHANNEL_AVG_SAMPLE_SIZE = 15  # 채널 uploads playlist 최근 15개

def outlier_score(video, channel_recent_avg, subscriber_count):
    if channel_recent_avg and channel_recent_avg > 0:
        return {
            "outlier_score": video.views / channel_recent_avg,
            "score_method": "channel_relative",
            "channel_recent_avg_views": channel_recent_avg,
        }
    # Fallback
    return {
        "outlier_score": video.views / max(subscriber_count, 1000),
        "score_method": "fallback_performance_index",
        "channel_recent_avg_views": None,
    }
```

**채널 평균 계산**:
1. `channels.list(id=...)` → `contentDetails.relatedPlaylists.uploads` (uploads playlist ID)
2. `playlistItems.list(playlistId=..., maxResults=15)` → 최근 15개 video ID
3. `videos.list(id=...)` → 각 영상 viewCount
4. 평균 계산 (단, 최근 7일 이내 게시된 영상은 제외 — 아직 조회수가 누적 안 됐을 수 있음)

### 5.3 캐시 TTL

```python
CACHE_TTL = {
    "channel_recent_avg":  timedelta(days=3),
    "channel_metadata":    timedelta(days=7),
    "video_stats":         timedelta(hours=6),
    # search_results는 캐시하지 않음
}
```

**SQLite 스키마**:

```sql
CREATE TABLE cache (
    namespace TEXT NOT NULL,      -- 'channel_avg' | 'channel_meta' | 'video_stats'
    key TEXT NOT NULL,            -- video_id 또는 channel_id
    value TEXT NOT NULL,          -- JSON serialized
    expires_at TIMESTAMP NOT NULL,
    PRIMARY KEY (namespace, key)
);

CREATE INDEX idx_cache_expires ON cache(expires_at);
```

`cache.py` API:
```python
def get(namespace: str, key: str) -> dict | None  # 만료시 None
def set(namespace: str, key: str, value: dict, ttl: timedelta) -> None
def purge_expired() -> int  # 만료 항목 삭제, 삭제 개수 반환
```

## 6. Quota 운영

### 6.1 비용표 (YouTube Data API v3 공식)

| 메서드 | 비용 (units) |
|---|---|
| `search.list` | 100 |
| `videos.list` | 1 (per call, max 50 IDs/call) |
| `channels.list` | 1 (per call, max 50 IDs/call) |
| `playlistItems.list` | 1 (per call, max 50 items/call) |

### 6.2 Quota 예측 (키워드 1개 처리당)

| 시나리오 | 비용 (units) | 일일 가능 (10K quota) |
|---|---|---|
| Cold cache, type=all, region=KR+US | ~500 | ~20 키워드 |
| Warm cache (반복 채널 재사용) | ~250 | ~40 키워드 |
| type=long만, region=KR | ~150 | ~66 키워드 |

### 6.3 Quota 추적

`api/quota.py`:
- 매 호출마다 비용 누적
- 80% 도달 시 stderr 경고
- 95% 도달 시 새로운 키워드 처리 거부 (현재 처리 중인 건 완료)
- 100% 초과 시 명시적 에러 + 다음날까지 대기 안내

## 7. 에러 처리 정책

| 상황 | 대응 |
|---|---|
| API rate limit (429) | exponential backoff (1s, 2s, 4s), 최대 3회 재시도 |
| API key invalid (403 invalidKey) | 즉시 종료, 명확한 에러 메시지 + .env 확인 안내 |
| Quota exceeded (403 quotaExceeded) | 즉시 종료, 다음날까지 대기 안내 |
| 채널 평균 fetch 실패 (개별 채널) | fallback score 사용, 결과에 `score_method: "fallback_performance_index"` 표시 |
| 검색 결과 0개 | 빈 candidates 배열로 JSON 저장 + stderr 경고, exit code 0 |
| 네트워크 timeout | 30초 timeout, 재시도 1회, 그래도 실패시 exit code 1 |

## 8. 테스트 전략

### 8.1 단위 테스트

- `pipeline/filter.py`: 임계값 경계값 테스트 (정확히 임계값, 미만/초과)
- `pipeline/score.py`: outlier 계산, fallback 동작
- `cache.py`: TTL 동작 (만료 전/후), in-memory SQLite

### 8.2 통합 테스트

- `pipeline/` end-to-end: API client를 mock으로 주입, fixture JSON 사용해 전체 흐름 검증
- 케이스:
  - 정상 케이스 (한 키워드 → 30개 결과)
  - 검색 결과 0개
  - 일부 영상이 임계값 탈락
  - 일부 채널 평균 fetch 실패 (fallback 발동)

### 8.3 수동 통합 테스트

- 실제 API 호출 1~2개 (실행 권장만, CI에서는 skip): `pytest -m integration`

## 9. 향후 확장 고려

본 spec 범위는 아니지만 설계가 막지 않도록:

- **웹 대시보드**: `pipeline/` 모듈 그대로 재사용, `cli.py`만 FastAPI 라우터로 교체
- **스케줄링 크롤러**: 동일하게 `pipeline/` 재사용, 워커가 키워드 큐를 소비
- **LLM 보강 점수 (Q2 옵션 C)**: `score.py`에 LLM 추정 단계 추가
- **VidIQ/SocialBlade 보강 (Q2 옵션 B)**: `api/`에 추가 어댑터
- **Quota 분산**: 여러 API key 로테이션, `api/client.py` 내부에서 처리

## 10. 다음 단계

이 spec 승인 후, `writing-plans` skill을 통해 구체적인 구현 plan을 작성한다.
