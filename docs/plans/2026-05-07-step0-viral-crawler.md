# 0단계: 바이럴 후보 수집기 (yt-scraper) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 검색어 1개를 입력받아 KR+US 시장에서 바이럴 후보 영상 30개를 추출하는 Python CLI 도구를 만든다.

**Architecture:** 단방향 파이프라인 — `검색 → enrich → 1차 게이트 → outlier 점수 → Top 30 출력`. 각 단계는 의존성 주입을 받는 순수 함수 모듈. SQLite TTL 캐시로 quota 절약. 후속 단계 (1단계 벤치마킹) 가 그대로 입력으로 사용할 JSON 출력.

**Tech Stack:** Python 3.10+, `google-api-python-client`, `python-dotenv`, `pytest`, SQLite (stdlib).

**Spec:** [docs/specs/2026-05-07-step0-viral-crawler-design.md](../specs/2026-05-07-step0-viral-crawler-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | 패키지 메타, 의존성, CLI entry point | ~40 |
| `.env.example` | API key placeholder | ~3 |
| `.gitignore` | data/, output/, .env, __pycache__ | ~10 |
| `README.md` | 사용법 요약 | ~30 |
| `src/yt_scraper/__init__.py` | 버전 export | ~3 |
| `src/yt_scraper/config.py` | 임계값/TTL 상수, 프로파일 | ~50 |
| `src/yt_scraper/cache.py` | SQLite TTL 캐시 | ~80 |
| `src/yt_scraper/api/__init__.py` | (빈 파일) | 0 |
| `src/yt_scraper/api/quota.py` | quota 추적 + 경고 | ~50 |
| `src/yt_scraper/api/client.py` | YouTube API 호출 래퍼 | ~150 |
| `src/yt_scraper/pipeline/__init__.py` | (빈 파일) | 0 |
| `src/yt_scraper/pipeline/filter.py` | 1차 게이트 (type별 임계값) | ~50 |
| `src/yt_scraper/pipeline/search.py` | search.list 오케스트레이션 | ~70 |
| `src/yt_scraper/pipeline/enrich.py` | videos.list + cache | ~80 |
| `src/yt_scraper/pipeline/score.py` | 채널 평균 + outlier 점수 | ~120 |
| `src/yt_scraper/pipeline/output.py` | JSON 저장 + stdout 테이블 | ~80 |
| `src/yt_scraper/cli.py` | argparse + 파이프라인 오케스트레이션 | ~100 |
| `tests/` | 모듈별 단위 + e2e 통합 테스트 | ~400 |

---

## Task 1: 프로젝트 스캐폴드 + git 초기화

**Files:**
- Create: `pyproject.toml`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `README.md`
- Create: `src/yt_scraper/__init__.py`
- Create: `src/yt_scraper/api/__init__.py`
- Create: `src/yt_scraper/pipeline/__init__.py`
- Create: `tests/__init__.py`

- [ ] **Step 1: git init + 초기 디렉토리 생성**

```bash
cd ~/projects/youtube
git init
mkdir -p src/yt_scraper/api src/yt_scraper/pipeline tests
```

- [ ] **Step 2: pyproject.toml 작성**

```toml
[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "yt-scraper"
version = "0.1.0"
description = "Step 0: viral candidate crawler for YouTube video automation pipeline"
requires-python = ">=3.10"
dependencies = [
    "google-api-python-client>=2.100.0",
    "python-dotenv>=1.0.0",
]

[project.optional-dependencies]
dev = [
    "pytest>=7.4.0",
    "pytest-mock>=3.12.0",
    "ruff>=0.1.0",
]

[project.scripts]
yt-scraper = "yt_scraper.cli:main"

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
markers = [
    "integration: actual YouTube API calls (skip in CI)",
]
```

- [ ] **Step 3: .gitignore 작성**

```
__pycache__/
*.pyc
*.egg-info/
.pytest_cache/
.ruff_cache/

# Project artifacts
data/
output/
.env

# Editor
.vscode/
.idea/
```

- [ ] **Step 4: .env.example 작성**

```
# Get your API key at https://console.cloud.google.com/apis/credentials
# Enable YouTube Data API v3 for your project
YOUTUBE_API_KEY=your_api_key_here
```

- [ ] **Step 5: README.md 작성**

```markdown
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
```

- [ ] **Step 6: 빈 패키지 init 파일 작성**

`src/yt_scraper/__init__.py`:
```python
__version__ = "0.1.0"
```

`src/yt_scraper/api/__init__.py`: (빈 파일, `touch`)
`src/yt_scraper/pipeline/__init__.py`: (빈 파일, `touch`)
`tests/__init__.py`: (빈 파일, `touch`)

- [ ] **Step 7: 의존성 설치 + 동작 확인**

```bash
pip install -e ".[dev]"
python -c "import yt_scraper; print(yt_scraper.__version__)"
```

Expected: `0.1.0`

- [ ] **Step 8: 첫 commit**

```bash
git add pyproject.toml .gitignore .env.example README.md src/ tests/ docs/
git commit -m "chore: initial project scaffold for yt-scraper"
```

---

## Task 2: config.py — 상수 정의

**Files:**
- Create: `src/yt_scraper/config.py`

- [ ] **Step 1: config.py 작성**

```python
"""Threshold profiles, cache TTLs, and other constants."""

from datetime import timedelta
from pathlib import Path

# 1차 게이트 임계값 (type별 프로파일)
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

# Outlier 점수 계산
CHANNEL_AVG_SAMPLE_SIZE = 15  # 채널 uploads playlist 최근 N개
CHANNEL_AVG_EXCLUDE_DAYS = 7  # 최근 7일 영상은 평균에서 제외 (조회수 미성숙)

# 캐시 TTL
CACHE_TTL = {
    "channel_recent_avg": timedelta(days=3),
    "channel_metadata": timedelta(days=7),
    "video_stats": timedelta(hours=6),
}

# Quota 정책
DAILY_QUOTA_DEFAULT = 10_000
QUOTA_WARN_PCT = 0.80
QUOTA_REFUSE_PCT = 0.95

# 기본 검색 파라미터
DEFAULT_DAYS = 30
DEFAULT_TYPE = "all"  # long | short | all
DEFAULT_REGIONS = ["KR", "US"]
DEFAULT_TOP_N = 30
DEFAULT_RELEVANCE_LANGUAGE = {
    "KR": "ko",
    "US": "en",
}

# 검색 시 페이지당 가져올 결과 수 (search.list maxResults)
SEARCH_MAX_RESULTS_PER_PAGE = 50
SEARCH_MAX_PAGES = 2  # region/type당 최대 100개까지 (= 2페이지)

# 경로
DATA_DIR = Path("data")
OUTPUT_DIR = Path("output")
CACHE_DB_PATH = DATA_DIR / "cache.db"
```

- [ ] **Step 2: import 동작 확인**

```bash
python -c "from yt_scraper.config import THRESHOLDS; print(THRESHOLDS['long'])"
```

Expected: `{'min_views': 10000, 'min_likes': 100, 'min_duration_s': 60, 'max_duration_s': None}`

- [ ] **Step 3: Commit**

```bash
git add src/yt_scraper/config.py
git commit -m "feat(config): add thresholds, TTLs, and default parameters"
```

---

## Task 3: cache.py — SQLite TTL 캐시

**Files:**
- Create: `src/yt_scraper/cache.py`
- Test: `tests/test_cache.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_cache.py`:
```python
import json
import time
from datetime import timedelta

import pytest

from yt_scraper.cache import Cache


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


def test_set_and_get(cache):
    cache.set("ns", "k1", {"foo": "bar"}, ttl=timedelta(seconds=10))
    assert cache.get("ns", "k1") == {"foo": "bar"}


def test_get_returns_none_when_missing(cache):
    assert cache.get("ns", "nonexistent") is None


def test_namespace_isolation(cache):
    cache.set("ns_a", "k", {"v": 1}, ttl=timedelta(seconds=10))
    cache.set("ns_b", "k", {"v": 2}, ttl=timedelta(seconds=10))
    assert cache.get("ns_a", "k") == {"v": 1}
    assert cache.get("ns_b", "k") == {"v": 2}


def test_get_returns_none_when_expired(cache):
    cache.set("ns", "k", {"v": 1}, ttl=timedelta(milliseconds=50))
    time.sleep(0.1)
    assert cache.get("ns", "k") is None


def test_set_overwrites_existing(cache):
    cache.set("ns", "k", {"v": 1}, ttl=timedelta(seconds=10))
    cache.set("ns", "k", {"v": 2}, ttl=timedelta(seconds=10))
    assert cache.get("ns", "k") == {"v": 2}


def test_purge_expired(cache):
    cache.set("ns", "fresh", {"v": 1}, ttl=timedelta(seconds=10))
    cache.set("ns", "stale", {"v": 2}, ttl=timedelta(milliseconds=50))
    time.sleep(0.1)
    deleted = cache.purge_expired()
    assert deleted == 1
    assert cache.get("ns", "fresh") == {"v": 1}
    assert cache.get("ns", "stale") is None
```

- [ ] **Step 2: 테스트 실행해서 실패 확인**

```bash
pytest tests/test_cache.py -v
```

Expected: ImportError or all tests fail (Cache 클래스 없음)

- [ ] **Step 3: cache.py 구현**

`src/yt_scraper/cache.py`:
```python
"""SQLite-backed TTL cache for YouTube API responses."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


class Cache:
    """Namespaced TTL cache. Each entry has its own expiry."""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self.db_path))
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS cache (
                namespace TEXT NOT NULL,
                key TEXT NOT NULL,
                value TEXT NOT NULL,
                expires_at TIMESTAMP NOT NULL,
                PRIMARY KEY (namespace, key)
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_cache_expires ON cache(expires_at)"
        )
        self._conn.commit()

    def get(self, namespace: str, key: str) -> Any | None:
        cur = self._conn.execute(
            "SELECT value, expires_at FROM cache WHERE namespace = ? AND key = ?",
            (namespace, key),
        )
        row = cur.fetchone()
        if row is None:
            return None
        value_json, expires_at_str = row
        expires_at = datetime.fromisoformat(expires_at_str)
        if datetime.now(timezone.utc) >= expires_at:
            return None
        return json.loads(value_json)

    def set(self, namespace: str, key: str, value: Any, ttl: timedelta) -> None:
        expires_at = datetime.now(timezone.utc) + ttl
        self._conn.execute(
            """
            INSERT INTO cache (namespace, key, value, expires_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(namespace, key) DO UPDATE SET
                value = excluded.value,
                expires_at = excluded.expires_at
            """,
            (namespace, key, json.dumps(value), expires_at.isoformat()),
        )
        self._conn.commit()

    def purge_expired(self) -> int:
        now = datetime.now(timezone.utc).isoformat()
        cur = self._conn.execute("DELETE FROM cache WHERE expires_at <= ?", (now,))
        self._conn.commit()
        return cur.rowcount

    def close(self) -> None:
        self._conn.close()
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_cache.py -v
```

Expected: 6 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/cache.py tests/test_cache.py
git commit -m "feat(cache): add SQLite TTL cache with namespace isolation"
```

---

## Task 4: api/quota.py — Quota 추적기

**Files:**
- Create: `src/yt_scraper/api/quota.py`
- Test: `tests/test_quota.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_quota.py`:
```python
import pytest

from yt_scraper.api.quota import QuotaExceededError, QuotaTracker


def test_initial_state():
    tracker = QuotaTracker(daily_limit=10_000)
    assert tracker.used == 0
    assert tracker.remaining == 10_000


def test_charge_accumulates():
    tracker = QuotaTracker(daily_limit=10_000)
    tracker.charge("search.list", 100)
    tracker.charge("videos.list", 1)
    assert tracker.used == 101
    assert tracker.remaining == 9_899


def test_warns_at_80_percent(capsys):
    tracker = QuotaTracker(daily_limit=100, warn_pct=0.80, refuse_pct=0.95)
    tracker.charge("op", 80)
    captured = capsys.readouterr()
    assert "warning" in captured.err.lower() or "80" in captured.err


def test_refuses_at_95_percent():
    tracker = QuotaTracker(daily_limit=100, warn_pct=0.80, refuse_pct=0.95)
    tracker.charge("op", 94)
    # 94/100 = 94% < 95%, should not raise yet
    tracker.charge("op", 1)  # 95/100 = 95%
    with pytest.raises(QuotaExceededError):
        tracker.check_can_continue()


def test_can_continue_when_below_threshold():
    tracker = QuotaTracker(daily_limit=100, refuse_pct=0.95)
    tracker.charge("op", 50)
    tracker.check_can_continue()  # should not raise
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_quota.py -v
```

Expected: all fail (모듈 없음)

- [ ] **Step 3: quota.py 구현**

`src/yt_scraper/api/quota.py`:
```python
"""YouTube Data API quota tracking."""

from __future__ import annotations

import sys


class QuotaExceededError(RuntimeError):
    pass


class QuotaTracker:
    def __init__(
        self,
        daily_limit: int = 10_000,
        warn_pct: float = 0.80,
        refuse_pct: float = 0.95,
    ):
        self.daily_limit = daily_limit
        self.warn_pct = warn_pct
        self.refuse_pct = refuse_pct
        self.used = 0
        self._warned = False

    @property
    def remaining(self) -> int:
        return self.daily_limit - self.used

    @property
    def used_pct(self) -> float:
        return self.used / self.daily_limit

    def charge(self, operation: str, units: int) -> None:
        self.used += units
        if not self._warned and self.used_pct >= self.warn_pct:
            self._warned = True
            print(
                f"⚠️  quota warning: {self.used}/{self.daily_limit} "
                f"({self.used_pct:.0%}) used after '{operation}'",
                file=sys.stderr,
            )

    def check_can_continue(self) -> None:
        if self.used_pct >= self.refuse_pct:
            raise QuotaExceededError(
                f"Quota at {self.used_pct:.0%} ({self.used}/{self.daily_limit}). "
                f"Refusing new operations. Wait until midnight Pacific Time."
            )
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_quota.py -v
```

Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/api/quota.py tests/test_quota.py
git commit -m "feat(quota): add YouTube API quota tracker with warn/refuse thresholds"
```

---

## Task 5: api/client.py — YouTube API 래퍼

**Files:**
- Create: `src/yt_scraper/api/client.py`
- Test: `tests/test_api_client.py`
- Test: `tests/fixtures/__init__.py` (빈 파일)

- [ ] **Step 1: API 응답 fixture 작성**

`tests/fixtures/__init__.py`: (빈 파일)

`tests/fixtures/youtube_responses.py`:
```python
"""Sample YouTube Data API responses for testing."""

SEARCH_RESPONSE = {
    "kind": "youtube#searchListResponse",
    "nextPageToken": "CAUQAA",
    "pageInfo": {"totalResults": 100, "resultsPerPage": 50},
    "items": [
        {
            "kind": "youtube#searchResult",
            "id": {"kind": "youtube#video", "videoId": f"vid{i:03d}"},
            "snippet": {"title": f"Video {i}", "channelId": f"chan{i % 10}"},
        }
        for i in range(50)
    ],
}

VIDEOS_RESPONSE = {
    "kind": "youtube#videoListResponse",
    "items": [
        {
            "kind": "youtube#video",
            "id": "vid001",
            "snippet": {
                "publishedAt": "2026-04-20T12:00:00Z",
                "channelId": "chan1",
                "title": "Test Video",
                "description": "Test description",
                "thumbnails": {"high": {"url": "https://example.com/thumb.jpg"}},
                "channelTitle": "Test Channel",
            },
            "contentDetails": {"duration": "PT8M7S"},
            "statistics": {
                "viewCount": "1200000",
                "likeCount": "45000",
                "commentCount": "2300",
            },
        }
    ],
}

CHANNELS_RESPONSE = {
    "kind": "youtube#channelListResponse",
    "items": [
        {
            "kind": "youtube#channel",
            "id": "chan1",
            "snippet": {"title": "Test Channel"},
            "statistics": {
                "subscriberCount": "150000",
                "viewCount": "50000000",
                "videoCount": "200",
            },
            "contentDetails": {
                "relatedPlaylists": {"uploads": "UU_chan1_uploads"}
            },
        }
    ],
}

PLAYLIST_ITEMS_RESPONSE = {
    "kind": "youtube#playlistItemListResponse",
    "items": [
        {
            "snippet": {
                "resourceId": {"videoId": f"recent{i:03d}"},
                "publishedAt": "2026-03-01T00:00:00Z",
            }
        }
        for i in range(15)
    ],
}
```

- [ ] **Step 2: 실패하는 테스트 작성**

`tests/test_api_client.py`:
```python
from unittest.mock import MagicMock

import pytest

from yt_scraper.api.client import YouTubeClient
from yt_scraper.api.quota import QuotaTracker
from tests.fixtures.youtube_responses import (
    CHANNELS_RESPONSE,
    PLAYLIST_ITEMS_RESPONSE,
    SEARCH_RESPONSE,
    VIDEOS_RESPONSE,
)


@pytest.fixture
def mock_service():
    """A mock googleapiclient discovery service."""
    return MagicMock()


@pytest.fixture
def quota():
    return QuotaTracker(daily_limit=10_000)


@pytest.fixture
def client(mock_service, quota):
    return YouTubeClient(service=mock_service, quota=quota)


def test_search_charges_100_units(client, mock_service, quota):
    mock_service.search.return_value.list.return_value.execute.return_value = (
        SEARCH_RESPONSE
    )
    client.search(query="test", region_code="KR", relevance_language="ko",
                  published_after="2026-04-01T00:00:00Z", max_pages=1)
    assert quota.used == 100


def test_search_returns_video_ids(client, mock_service):
    mock_service.search.return_value.list.return_value.execute.return_value = (
        SEARCH_RESPONSE
    )
    result = client.search(query="test", region_code="KR", relevance_language="ko",
                           published_after="2026-04-01T00:00:00Z", max_pages=1)
    assert len(result) == 50
    assert result[0] == "vid000"


def test_videos_charges_1_unit(client, mock_service, quota):
    mock_service.videos.return_value.list.return_value.execute.return_value = (
        VIDEOS_RESPONSE
    )
    client.videos(video_ids=["vid001"])
    assert quota.used == 1


def test_videos_batches_50_per_call(client, mock_service, quota):
    mock_service.videos.return_value.list.return_value.execute.return_value = (
        VIDEOS_RESPONSE
    )
    # 75 IDs → 2 calls (50 + 25)
    client.videos(video_ids=[f"v{i}" for i in range(75)])
    assert mock_service.videos.return_value.list.return_value.execute.call_count == 2
    assert quota.used == 2


def test_channels_charges_1_unit(client, mock_service, quota):
    mock_service.channels.return_value.list.return_value.execute.return_value = (
        CHANNELS_RESPONSE
    )
    client.channels(channel_ids=["chan1"])
    assert quota.used == 1


def test_playlist_items_charges_1_unit(client, mock_service, quota):
    mock_service.playlistItems.return_value.list.return_value.execute.return_value = (
        PLAYLIST_ITEMS_RESPONSE
    )
    client.playlist_items(playlist_id="UU_chan1_uploads", max_results=15)
    assert quota.used == 1


def test_search_retries_on_429(client, mock_service, quota, monkeypatch):
    """On HTTP 429, the client should retry with backoff and eventually succeed."""
    from googleapiclient.errors import HttpError

    monkeypatch.setattr("yt_scraper.api.client.time.sleep", lambda _: None)

    class FakeResp:
        status = 429
        reason = "Too Many Requests"

    err = HttpError(resp=FakeResp(), content=b"rate limited")
    execute_mock = MagicMock(side_effect=[err, err, SEARCH_RESPONSE])
    mock_service.search.return_value.list.return_value.execute = execute_mock

    result = client.search(query="test", region_code="KR", relevance_language="ko",
                           published_after="2026-04-01T00:00:00Z", max_pages=1)
    assert execute_mock.call_count == 3
    assert len(result) == 50


def test_search_raises_on_non_429_http_error(client, mock_service, quota, monkeypatch):
    """Non-429 HTTP errors (e.g., 403) should NOT be retried."""
    from googleapiclient.errors import HttpError

    monkeypatch.setattr("yt_scraper.api.client.time.sleep", lambda _: None)

    class FakeResp:
        status = 403
        reason = "Forbidden"

    err = HttpError(resp=FakeResp(), content=b"forbidden")
    mock_service.search.return_value.list.return_value.execute.side_effect = err

    with pytest.raises(HttpError):
        client.search(query="test", region_code="KR", relevance_language="ko",
                      published_after="2026-04-01T00:00:00Z", max_pages=1)
```

- [ ] **Step 3: 테스트 실패 확인**

```bash
pytest tests/test_api_client.py -v
```

Expected: all fail (YouTubeClient 없음)

- [ ] **Step 4: client.py 구현**

`src/yt_scraper/api/client.py`:
```python
"""YouTube Data API v3 wrapper with quota tracking and retry."""

from __future__ import annotations

import os
import time
from typing import Any, Callable

from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from yt_scraper.api.quota import QuotaTracker

_RETRY_DELAYS_S = [1, 2, 4]  # exponential backoff for 429
_TIMEOUT_S = 30


def build_service(api_key: str | None = None):
    """Construct the googleapiclient resource for YouTube Data API v3."""
    key = api_key or os.environ.get("YOUTUBE_API_KEY")
    if not key:
        raise RuntimeError(
            "YOUTUBE_API_KEY not set. Copy .env.example to .env and fill it in."
        )
    return build("youtube", "v3", developerKey=key, cache_discovery=False)


def _execute_with_retry(request_fn: Callable):
    """Execute a googleapiclient request, retrying on 429 with exponential backoff."""
    last_exc = None
    for attempt, delay in enumerate([0] + _RETRY_DELAYS_S):
        if delay:
            time.sleep(delay)
        try:
            return request_fn()
        except HttpError as e:
            status = getattr(e.resp, "status", None) if hasattr(e, "resp") else None
            if status == 429:
                last_exc = e
                continue
            # Non-retryable: re-raise immediately
            raise
        except TimeoutError as e:
            # network timeout: retry once total (so attempt 0 catches, attempt 1 retries)
            if attempt >= 1:
                raise
            last_exc = e
            continue
    raise last_exc  # type: ignore[misc]


class YouTubeClient:
    """Thin wrapper that charges quota and returns raw API responses."""

    def __init__(self, service, quota: QuotaTracker):
        self._svc = service
        self._quota = quota

    def search(
        self,
        query: str,
        region_code: str,
        relevance_language: str,
        published_after: str,
        max_pages: int = 2,
    ) -> list[str]:
        """Return video IDs matching the query. Charges 100 units per page."""
        video_ids: list[str] = []
        page_token: str | None = None
        for _ in range(max_pages):
            self._quota.check_can_continue()
            params = {
                "part": "snippet",
                "q": query,
                "type": "video",
                "regionCode": region_code,
                "relevanceLanguage": relevance_language,
                "publishedAfter": published_after,
                "maxResults": 50,
                "order": "viewCount",
            }
            if page_token:
                params["pageToken"] = page_token
            resp = _execute_with_retry(lambda: self._svc.search().list(**params).execute())
            self._quota.charge("search.list", 100)
            for item in resp.get("items", []):
                vid = item.get("id", {}).get("videoId")
                if vid:
                    video_ids.append(vid)
            page_token = resp.get("nextPageToken")
            if not page_token:
                break
        return video_ids

    def videos(self, video_ids: list[str]) -> list[dict[str, Any]]:
        """Return raw video items. Charges 1 unit per call (max 50 IDs/call)."""
        items: list[dict[str, Any]] = []
        for batch in _chunked(video_ids, 50):
            self._quota.check_can_continue()
            resp = _execute_with_retry(
                lambda: self._svc.videos()
                .list(part="snippet,contentDetails,statistics", id=",".join(batch))
                .execute()
            )
            self._quota.charge("videos.list", 1)
            items.extend(resp.get("items", []))
        return items

    def channels(self, channel_ids: list[str]) -> list[dict[str, Any]]:
        """Return raw channel items. Charges 1 unit per call (max 50 IDs/call)."""
        items: list[dict[str, Any]] = []
        for batch in _chunked(channel_ids, 50):
            self._quota.check_can_continue()
            resp = _execute_with_retry(
                lambda: self._svc.channels()
                .list(part="snippet,statistics,contentDetails", id=",".join(batch))
                .execute()
            )
            self._quota.charge("channels.list", 1)
            items.extend(resp.get("items", []))
        return items

    def playlist_items(self, playlist_id: str, max_results: int = 15) -> list[dict[str, Any]]:
        """Return raw playlistItem entries. Charges 1 unit per call."""
        self._quota.check_can_continue()
        resp = _execute_with_retry(
            lambda: self._svc.playlistItems()
            .list(part="snippet", playlistId=playlist_id, maxResults=max_results)
            .execute()
        )
        self._quota.charge("playlistItems.list", 1)
        return resp.get("items", [])


def _chunked(items: list, size: int):
    for i in range(0, len(items), size):
        yield items[i : i + size]
```

- [ ] **Step 5: 테스트 통과 확인**

```bash
pytest tests/test_api_client.py -v
```

Expected: 8 passed

- [ ] **Step 6: Commit**

```bash
git add src/yt_scraper/api/client.py tests/test_api_client.py tests/fixtures/
git commit -m "feat(api): add YouTube Data API client with quota tracking and retry"
```

---

## Task 6: pipeline/filter.py — 1차 게이트

**Files:**
- Create: `src/yt_scraper/pipeline/filter.py`
- Test: `tests/test_filter.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_filter.py`:
```python
import pytest

from yt_scraper.pipeline.filter import classify_type, gate_filter


def make_video(views=20_000, likes=200, duration_s=120):
    """Helper: build a minimal video dict for filter tests."""
    return {
        "video_id": "v1",
        "stats": {"views": views, "likes": likes, "comments": 0},
        "duration_seconds": duration_s,
    }


def test_classify_long():
    assert classify_type(120) == "long"


def test_classify_short():
    assert classify_type(45) == "short"


def test_classify_boundary_60s_is_short():
    assert classify_type(60) == "short"


def test_long_passes_default_thresholds():
    v = make_video(views=20_000, likes=200, duration_s=120)
    result = gate_filter([v], type_filter="all")
    assert len(result) == 1
    assert result[0]["type"] == "long"


def test_long_fails_low_views():
    v = make_video(views=5_000, likes=200, duration_s=120)
    assert gate_filter([v], type_filter="all") == []


def test_long_fails_low_likes():
    v = make_video(views=20_000, likes=50, duration_s=120)
    assert gate_filter([v], type_filter="all") == []


def test_short_passes_high_views():
    v = make_video(views=200_000, likes=2_000, duration_s=45)
    result = gate_filter([v], type_filter="all")
    assert len(result) == 1
    assert result[0]["type"] == "short"


def test_short_fails_when_only_long_filter():
    v = make_video(views=200_000, likes=2_000, duration_s=45)
    assert gate_filter([v], type_filter="long") == []


def test_long_fails_when_only_short_filter():
    v = make_video(views=20_000, likes=200, duration_s=120)
    assert gate_filter([v], type_filter="short") == []


def test_threshold_override():
    v = make_video(views=5_000, likes=200, duration_s=120)
    result = gate_filter([v], type_filter="all", overrides={"long": {"min_views": 1_000}})
    assert len(result) == 1
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_filter.py -v
```

Expected: all fail (모듈 없음)

- [ ] **Step 3: filter.py 구현**

`src/yt_scraper/pipeline/filter.py`:
```python
"""1st-stage gate filter: discard videos that don't pass type-specific thresholds."""

from __future__ import annotations

import copy
from typing import Iterable

from yt_scraper.config import THRESHOLDS


def classify_type(duration_seconds: int) -> str:
    """Return 'short' if duration <= 60s, else 'long'."""
    return "short" if duration_seconds <= 60 else "long"


def gate_filter(
    videos: Iterable[dict],
    type_filter: str = "all",
    overrides: dict[str, dict] | None = None,
) -> list[dict]:
    """Apply type-specific threshold gates.

    Args:
        videos: Video dicts with keys: video_id, stats.views, stats.likes, duration_seconds
        type_filter: 'long' | 'short' | 'all'
        overrides: optional partial override of THRESHOLDS, e.g. {"long": {"min_views": 1000}}

    Returns:
        Videos that pass, with `type` field added.
    """
    thresholds = copy.deepcopy(THRESHOLDS)
    if overrides:
        for type_name, overrides_for_type in overrides.items():
            thresholds[type_name].update(overrides_for_type)

    passed: list[dict] = []
    for v in videos:
        vtype = classify_type(v["duration_seconds"])
        if type_filter != "all" and type_filter != vtype:
            continue
        t = thresholds[vtype]
        views = v["stats"]["views"]
        likes = v["stats"]["likes"]
        duration = v["duration_seconds"]
        if views < t["min_views"]:
            continue
        if likes < t["min_likes"]:
            continue
        if duration < t["min_duration_s"]:
            continue
        if t["max_duration_s"] is not None and duration > t["max_duration_s"]:
            continue
        v_with_type = dict(v)
        v_with_type["type"] = vtype
        passed.append(v_with_type)
    return passed
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_filter.py -v
```

Expected: 10 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/pipeline/filter.py tests/test_filter.py
git commit -m "feat(filter): add type-aware gate filter for video candidates"
```

---

## Task 7: pipeline/search.py — 검색 오케스트레이션

**Files:**
- Create: `src/yt_scraper/pipeline/search.py`
- Test: `tests/test_pipeline_search.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_pipeline_search.py`:
```python
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest

from yt_scraper.pipeline.search import search_candidates


@pytest.fixture
def fake_client():
    return MagicMock()


def test_searches_each_region(fake_client):
    fake_client.search.side_effect = [["v1", "v2"], ["v3", "v4"]]
    result = search_candidates(
        client=fake_client,
        query="test",
        regions=["KR", "US"],
        days=30,
    )
    assert fake_client.search.call_count == 2
    # Each call should specify a different region
    regions_used = {call.kwargs["region_code"] for call in fake_client.search.call_args_list}
    assert regions_used == {"KR", "US"}


def test_dedups_video_ids(fake_client):
    fake_client.search.side_effect = [["v1", "v2"], ["v2", "v3"]]
    result = search_candidates(
        client=fake_client,
        query="test",
        regions=["KR", "US"],
        days=30,
    )
    assert sorted(result) == ["v1", "v2", "v3"]


def test_published_after_uses_days_param(fake_client):
    fake_client.search.return_value = []
    search_candidates(
        client=fake_client,
        query="test",
        regions=["KR"],
        days=7,
    )
    call_args = fake_client.search.call_args
    published_after = datetime.fromisoformat(
        call_args.kwargs["published_after"].replace("Z", "+00:00")
    )
    expected = datetime.now(timezone.utc) - timedelta(days=7)
    # Allow 5s tolerance
    assert abs((published_after - expected).total_seconds()) < 5
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_pipeline_search.py -v
```

Expected: all fail

- [ ] **Step 3: search.py 구현**

`src/yt_scraper/pipeline/search.py`:
```python
"""Orchestrate search.list calls across regions."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Sequence

from yt_scraper.config import (
    DEFAULT_RELEVANCE_LANGUAGE,
    SEARCH_MAX_PAGES,
)


def search_candidates(
    client,
    query: str,
    regions: Sequence[str],
    days: int,
    max_pages_per_region: int = SEARCH_MAX_PAGES,
) -> list[str]:
    """Run search.list for each region, return deduplicated video IDs."""
    published_after = (
        datetime.now(timezone.utc) - timedelta(days=days)
    ).isoformat().replace("+00:00", "Z")

    seen: set[str] = set()
    ordered: list[str] = []
    for region in regions:
        lang = DEFAULT_RELEVANCE_LANGUAGE.get(region, "en")
        ids = client.search(
            query=query,
            region_code=region,
            relevance_language=lang,
            published_after=published_after,
            max_pages=max_pages_per_region,
        )
        for vid in ids:
            if vid not in seen:
                seen.add(vid)
                ordered.append(vid)
    return ordered
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_pipeline_search.py -v
```

Expected: 3 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/pipeline/search.py tests/test_pipeline_search.py
git commit -m "feat(search): orchestrate multi-region search with dedup"
```

---

## Task 8: pipeline/enrich.py — Metadata 채움

**Files:**
- Create: `src/yt_scraper/pipeline/enrich.py`
- Test: `tests/test_pipeline_enrich.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_pipeline_enrich.py`:
```python
import re
from datetime import timedelta
from unittest.mock import MagicMock

import pytest

from yt_scraper.cache import Cache
from yt_scraper.pipeline.enrich import enrich_videos, parse_iso8601_duration


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


@pytest.fixture
def fake_client():
    return MagicMock()


def make_api_video(vid="v1", channel_id="c1", duration="PT8M7S",
                   views=1000, likes=10, comments=5, published="2026-04-20T12:00:00Z"):
    return {
        "id": vid,
        "snippet": {
            "publishedAt": published,
            "channelId": channel_id,
            "title": f"Title {vid}",
            "description": "desc",
            "thumbnails": {"high": {"url": f"https://example.com/{vid}.jpg"}},
            "channelTitle": f"Channel {channel_id}",
        },
        "contentDetails": {"duration": duration},
        "statistics": {
            "viewCount": str(views),
            "likeCount": str(likes),
            "commentCount": str(comments),
        },
    }


def test_parse_duration_minutes_seconds():
    assert parse_iso8601_duration("PT8M7S") == 487
    assert parse_iso8601_duration("PT1H2M3S") == 3723
    assert parse_iso8601_duration("PT45S") == 45
    assert parse_iso8601_duration("PT2M") == 120
    assert parse_iso8601_duration("PT1H") == 3600


def test_enrich_calls_api_when_cache_miss(fake_client, cache):
    fake_client.videos.return_value = [make_api_video("v1"), make_api_video("v2")]
    result = enrich_videos(client=fake_client, cache=cache, video_ids=["v1", "v2"])
    fake_client.videos.assert_called_once_with(["v1", "v2"])
    assert len(result) == 2
    assert result[0]["video_id"] == "v1"
    assert result[0]["duration_seconds"] == 487


def test_enrich_uses_cache_on_hit(fake_client, cache):
    cached = {
        "video_id": "v1",
        "channel_id": "c1",
        "duration_seconds": 487,
        "stats": {"views": 1000, "likes": 10, "comments": 5},
        "published_at": "2026-04-20T12:00:00Z",
        "title": "cached",
        "channel_title": "Channel c1",
        "thumbnail_url": "https://x",
        "description": "",
    }
    cache.set("video_stats", "v1", cached, ttl=timedelta(hours=6))
    result = enrich_videos(client=fake_client, cache=cache, video_ids=["v1"])
    fake_client.videos.assert_not_called()
    assert result[0]["title"] == "cached"


def test_enrich_partial_cache_hit_only_fetches_missing(fake_client, cache):
    cache.set("video_stats", "v1", {
        "video_id": "v1",
        "channel_id": "c1",
        "duration_seconds": 100,
        "stats": {"views": 1, "likes": 1, "comments": 1},
        "published_at": "2026-01-01T00:00:00Z",
        "title": "cached",
        "channel_title": "C",
        "thumbnail_url": "",
        "description": "",
    }, ttl=timedelta(hours=6))
    fake_client.videos.return_value = [make_api_video("v2")]
    result = enrich_videos(client=fake_client, cache=cache, video_ids=["v1", "v2"])
    fake_client.videos.assert_called_once_with(["v2"])
    assert {r["video_id"] for r in result} == {"v1", "v2"}


def test_enrich_populates_cache_on_miss(fake_client, cache):
    fake_client.videos.return_value = [make_api_video("v1")]
    enrich_videos(client=fake_client, cache=cache, video_ids=["v1"])
    cached = cache.get("video_stats", "v1")
    assert cached is not None
    assert cached["video_id"] == "v1"
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_pipeline_enrich.py -v
```

Expected: all fail

- [ ] **Step 3: enrich.py 구현**

`src/yt_scraper/pipeline/enrich.py`:
```python
"""Enrich video IDs with metadata from videos.list, with cache."""

from __future__ import annotations

import re
from typing import Sequence

from yt_scraper.cache import Cache
from yt_scraper.config import CACHE_TTL

_DURATION_RE = re.compile(
    r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"
)


def parse_iso8601_duration(s: str) -> int:
    """Parse 'PT1H2M3S' style duration to total seconds."""
    m = _DURATION_RE.fullmatch(s)
    if not m:
        return 0
    hours = int(m.group(1) or 0)
    minutes = int(m.group(2) or 0)
    seconds = int(m.group(3) or 0)
    return hours * 3600 + minutes * 60 + seconds


def _normalize_video(item: dict) -> dict:
    """Convert raw API video item into pipeline-friendly dict."""
    snippet = item["snippet"]
    stats = item.get("statistics", {})
    return {
        "video_id": item["id"],
        "channel_id": snippet["channelId"],
        "duration_seconds": parse_iso8601_duration(item["contentDetails"]["duration"]),
        "stats": {
            "views": int(stats.get("viewCount", 0)),
            "likes": int(stats.get("likeCount", 0)),
            "comments": int(stats.get("commentCount", 0)),
        },
        "published_at": snippet["publishedAt"],
        "title": snippet["title"],
        "channel_title": snippet["channelTitle"],
        "thumbnail_url": snippet.get("thumbnails", {}).get("high", {}).get("url", ""),
        "description": snippet.get("description", ""),
    }


def enrich_videos(client, cache: Cache, video_ids: Sequence[str]) -> list[dict]:
    """Fetch metadata for each video ID, using cache when fresh."""
    results: list[dict] = []
    missing: list[str] = []

    for vid in video_ids:
        cached = cache.get("video_stats", vid)
        if cached is not None:
            results.append(cached)
        else:
            missing.append(vid)

    if missing:
        api_items = client.videos(missing)
        for item in api_items:
            normalized = _normalize_video(item)
            cache.set(
                "video_stats",
                normalized["video_id"],
                normalized,
                ttl=CACHE_TTL["video_stats"],
            )
            results.append(normalized)

    return results
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_pipeline_enrich.py -v
```

Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/pipeline/enrich.py tests/test_pipeline_enrich.py
git commit -m "feat(enrich): fetch and cache video metadata"
```

---

## Task 9: pipeline/score.py — Outlier 점수 + 채널 평균 계산

**Files:**
- Create: `src/yt_scraper/pipeline/score.py`
- Test: `tests/test_pipeline_score.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_pipeline_score.py`:
```python
from datetime import timedelta
from unittest.mock import MagicMock

import pytest

from yt_scraper.cache import Cache
from yt_scraper.pipeline.score import (
    compute_channel_avg_views,
    score_candidates,
)


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


@pytest.fixture
def fake_client():
    return MagicMock()


# ---- compute_channel_avg_views ----

def test_channel_avg_uses_cache_when_fresh(fake_client, cache):
    cache.set("channel_recent_avg", "c1", {"avg_views": 50000}, ttl=timedelta(days=3))
    avg = compute_channel_avg_views(fake_client, cache, channel_id="c1")
    fake_client.channels.assert_not_called()
    assert avg == 50000


def test_channel_avg_excludes_recent_videos(fake_client, cache):
    fake_client.channels.return_value = [
        {
            "id": "c1",
            "contentDetails": {"relatedPlaylists": {"uploads": "UU_c1"}},
            "statistics": {"subscriberCount": "10000"},
        }
    ]
    # 15 recent items, half are within last 7 days, half are older
    fake_client.playlist_items.return_value = [
        {"snippet": {
            "resourceId": {"videoId": f"recent{i}"},
            "publishedAt": "2026-05-05T00:00:00Z",  # within 7 days of 2026-05-07
        }}
        for i in range(7)
    ] + [
        {"snippet": {
            "resourceId": {"videoId": f"old{i}"},
            "publishedAt": "2026-03-01T00:00:00Z",  # older than 7 days
        }}
        for i in range(8)
    ]
    fake_client.videos.return_value = [
        {
            "id": f"old{i}",
            "snippet": {
                "publishedAt": "2026-03-01T00:00:00Z",
                "channelId": "c1",
                "title": "t", "description": "", "thumbnails": {},
                "channelTitle": "C",
            },
            "contentDetails": {"duration": "PT5M"},
            "statistics": {"viewCount": "100000", "likeCount": "0", "commentCount": "0"},
        }
        for i in range(8)
    ]
    avg = compute_channel_avg_views(fake_client, cache, channel_id="c1",
                                    now_iso="2026-05-07T12:00:00Z")
    assert avg == 100000  # 8 old videos × 100000 / 8 = 100000


# ---- score_candidates ----

def test_score_uses_channel_relative_when_avg_available(fake_client, cache):
    candidates = [
        {
            "video_id": "v1",
            "channel_id": "c1",
            "stats": {"views": 1_000_000, "likes": 5000, "comments": 100},
            "duration_seconds": 480,
            "published_at": "2026-04-20T12:00:00Z",
        }
    ]
    cache.set("channel_recent_avg", "c1", {"avg_views": 100_000}, ttl=timedelta(days=3))
    cache.set("channel_metadata", "c1", {"subscriber_count": 50000, "channel_title": "C"},
              ttl=timedelta(days=7))
    scored = score_candidates(fake_client, cache, candidates)
    assert scored[0]["scores"]["outlier_score"] == 10.0
    assert scored[0]["scores"]["score_method"] == "channel_relative"


def test_score_falls_back_when_avg_zero(fake_client, cache):
    candidates = [
        {
            "video_id": "v1",
            "channel_id": "c1",
            "stats": {"views": 1_000_000, "likes": 5000, "comments": 100},
            "duration_seconds": 480,
            "published_at": "2026-04-20T12:00:00Z",
        }
    ]
    cache.set("channel_recent_avg", "c1", {"avg_views": 0}, ttl=timedelta(days=3))
    cache.set("channel_metadata", "c1", {"subscriber_count": 50000, "channel_title": "C"},
              ttl=timedelta(days=7))
    scored = score_candidates(fake_client, cache, candidates)
    assert scored[0]["scores"]["score_method"] == "fallback_performance_index"
    assert scored[0]["scores"]["outlier_score"] == 1_000_000 / 50000


def test_score_sorts_descending(fake_client, cache):
    candidates = [
        {
            "video_id": "low",
            "channel_id": "c1",
            "stats": {"views": 100_000, "likes": 100, "comments": 0},
            "duration_seconds": 100,
            "published_at": "2026-04-20T12:00:00Z",
        },
        {
            "video_id": "high",
            "channel_id": "c1",
            "stats": {"views": 5_000_000, "likes": 100, "comments": 0},
            "duration_seconds": 100,
            "published_at": "2026-04-20T12:00:00Z",
        },
    ]
    cache.set("channel_recent_avg", "c1", {"avg_views": 100_000}, ttl=timedelta(days=3))
    cache.set("channel_metadata", "c1", {"subscriber_count": 50000, "channel_title": "C"},
              ttl=timedelta(days=7))
    scored = score_candidates(fake_client, cache, candidates)
    assert scored[0]["video_id"] == "high"
    assert scored[1]["video_id"] == "low"


def test_score_engagement_rate_included(fake_client, cache):
    candidates = [
        {
            "video_id": "v1",
            "channel_id": "c1",
            "stats": {"views": 1000, "likes": 50, "comments": 10},
            "duration_seconds": 100,
            "published_at": "2026-04-20T12:00:00Z",
        }
    ]
    cache.set("channel_recent_avg", "c1", {"avg_views": 500}, ttl=timedelta(days=3))
    cache.set("channel_metadata", "c1", {"subscriber_count": 100, "channel_title": "C"},
              ttl=timedelta(days=7))
    scored = score_candidates(fake_client, cache, candidates)
    # engagement_rate = (likes + comments) / views = 60/1000 = 0.06
    assert scored[0]["scores"]["engagement_rate"] == 0.06
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_pipeline_score.py -v
```

Expected: all fail

- [ ] **Step 3: score.py 구현**

`src/yt_scraper/pipeline/score.py`:
```python
"""Channel-relative outlier scoring with fallback."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Sequence

from yt_scraper.cache import Cache
from yt_scraper.config import (
    CACHE_TTL,
    CHANNEL_AVG_EXCLUDE_DAYS,
    CHANNEL_AVG_SAMPLE_SIZE,
)


def _ensure_channel_metadata(client, cache: Cache, channel_id: str) -> dict:
    """Return cached channel metadata, fetching if missing."""
    cached = cache.get("channel_metadata", channel_id)
    if cached is not None:
        return cached
    items = client.channels([channel_id])
    if not items:
        meta = {"subscriber_count": 0, "channel_title": "(unknown)", "uploads_playlist": None}
    else:
        item = items[0]
        meta = {
            "subscriber_count": int(item.get("statistics", {}).get("subscriberCount", 0)),
            "channel_title": item.get("snippet", {}).get("title", "(unknown)"),
            "uploads_playlist": item.get("contentDetails", {})
                .get("relatedPlaylists", {}).get("uploads"),
        }
    cache.set("channel_metadata", channel_id, meta, ttl=CACHE_TTL["channel_metadata"])
    return meta


def compute_channel_avg_views(
    client,
    cache: Cache,
    channel_id: str,
    now_iso: str | None = None,
) -> int | None:
    """Return average view count of channel's recent uploads, excluding videos
    posted within the last `CHANNEL_AVG_EXCLUDE_DAYS` days. Returns None if
    fetching fails."""
    cached = cache.get("channel_recent_avg", channel_id)
    if cached is not None:
        return cached.get("avg_views")

    meta = _ensure_channel_metadata(client, cache, channel_id)
    uploads = meta.get("uploads_playlist")
    if not uploads:
        return None

    items = client.playlist_items(uploads, max_results=CHANNEL_AVG_SAMPLE_SIZE)
    now = (
        datetime.fromisoformat(now_iso.replace("Z", "+00:00"))
        if now_iso
        else datetime.now(timezone.utc)
    )
    cutoff = now - timedelta(days=CHANNEL_AVG_EXCLUDE_DAYS)

    eligible_ids = []
    for it in items:
        snippet = it.get("snippet", {})
        published = datetime.fromisoformat(
            snippet.get("publishedAt", "").replace("Z", "+00:00")
        )
        if published <= cutoff:
            vid = snippet.get("resourceId", {}).get("videoId")
            if vid:
                eligible_ids.append(vid)

    if not eligible_ids:
        cache.set("channel_recent_avg", channel_id, {"avg_views": 0},
                  ttl=CACHE_TTL["channel_recent_avg"])
        return 0

    api_items = client.videos(eligible_ids)
    total = sum(int(v.get("statistics", {}).get("viewCount", 0)) for v in api_items)
    avg = total // len(api_items) if api_items else 0
    cache.set("channel_recent_avg", channel_id, {"avg_views": avg},
              ttl=CACHE_TTL["channel_recent_avg"])
    return avg


def _engagement_rate(stats: dict) -> float:
    views = stats.get("views", 0)
    if views == 0:
        return 0.0
    return (stats.get("likes", 0) + stats.get("comments", 0)) / views


def score_candidates(
    client,
    cache: Cache,
    candidates: Sequence[dict],
) -> list[dict]:
    """Compute outlier scores and return candidates sorted by score (descending)."""
    scored: list[dict] = []
    for c in candidates:
        channel_id = c["channel_id"]
        meta = _ensure_channel_metadata(client, cache, channel_id)
        avg = compute_channel_avg_views(client, cache, channel_id)

        views = c["stats"]["views"]
        subscribers = meta["subscriber_count"]

        if avg and avg > 0:
            score = views / avg
            method = "channel_relative"
        else:
            score = views / max(subscribers, 1000)
            method = "fallback_performance_index"

        c_with_score = dict(c)
        c_with_score["channel_title"] = meta["channel_title"]
        c_with_score["subscriber_count"] = subscribers
        c_with_score["scores"] = {
            "outlier_score": score,
            "score_method": method,
            "channel_recent_avg_views": avg if method == "channel_relative" else None,
            "engagement_rate": _engagement_rate(c["stats"]),
        }
        scored.append(c_with_score)

    scored.sort(key=lambda x: x["scores"]["outlier_score"], reverse=True)
    return scored
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_pipeline_score.py -v
```

Expected: 6 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/pipeline/score.py tests/test_pipeline_score.py
git commit -m "feat(score): add channel-relative outlier scoring with fallback"
```

---

## Task 10: pipeline/output.py — JSON 저장 + stdout 테이블

**Files:**
- Create: `src/yt_scraper/pipeline/output.py`
- Test: `tests/test_pipeline_output.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_pipeline_output.py`:
```python
import json

import pytest

from yt_scraper.pipeline.output import (
    build_output_payload,
    format_summary_table,
    save_payload,
)


def make_scored(rank=1, vid="v1", views=1_000_000, score=10.0,
                channel="C1", title="Test"):
    return {
        "video_id": vid,
        "channel_id": "c1",
        "channel_title": channel,
        "subscriber_count": 50000,
        "duration_seconds": 480,
        "type": "long",
        "published_at": "2026-04-20T12:00:00Z",
        "title": title,
        "thumbnail_url": "https://x",
        "description": "",
        "stats": {"views": views, "likes": 1000, "comments": 100},
        "scores": {
            "outlier_score": score,
            "score_method": "channel_relative",
            "channel_recent_avg_views": 100000,
            "engagement_rate": 0.001,
        },
    }


def test_payload_includes_query_and_params():
    payload = build_output_payload(
        query="AI 뉴스",
        params={"days": 30, "type": "all", "regions": ["KR", "US"], "top": 30},
        scored=[make_scored()],
        quota_used=400,
        region_for_video={"v1": "KR"},
    )
    assert payload["query"] == "AI 뉴스"
    assert payload["params"]["days"] == 30
    assert payload["quota_used"] == 400
    assert "fetched_at" in payload


def test_payload_assigns_rank_and_url():
    scored = [make_scored(vid="v1", score=10.0), make_scored(vid="v2", score=5.0)]
    payload = build_output_payload(
        query="q", params={}, scored=scored, quota_used=0,
        region_for_video={"v1": "KR", "v2": "US"},
    )
    assert payload["candidates"][0]["rank"] == 1
    assert payload["candidates"][0]["url"] == "https://youtube.com/watch?v=v1"
    assert payload["candidates"][0]["region"] == "KR"
    assert payload["candidates"][1]["rank"] == 2


def test_save_writes_file(tmp_path):
    payload = {"query": "x", "candidates": []}
    path = save_payload(payload, output_dir=tmp_path, query="AI 뉴스",
                        timestamp="20260507_103000")
    assert path.exists()
    assert "AI" in path.name
    assert "20260507_103000" in path.name
    loaded = json.loads(path.read_text())
    assert loaded["query"] == "x"


def test_save_replaces_unsafe_chars(tmp_path):
    path = save_payload({"query": "x"}, output_dir=tmp_path,
                        query="hello/world?", timestamp="20260507_103000")
    assert "/" not in path.name
    assert "?" not in path.name


def test_summary_table_includes_rank_and_score():
    scored = [make_scored(vid="v1", score=12.4, views=2_300_000,
                          channel="AI Insights", title="GPT-5 출시일 누설")]
    table = format_summary_table(scored)
    assert "12.4" in table
    assert "AI Insights" in table
    assert "GPT-5" in table
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_pipeline_output.py -v
```

Expected: all fail

- [ ] **Step 3: output.py 구현**

`src/yt_scraper/pipeline/output.py`:
```python
"""Build output JSON payload, save to file, and format stdout summary."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence


def build_output_payload(
    query: str,
    params: dict,
    scored: Sequence[dict],
    quota_used: int,
    region_for_video: dict[str, str] | None = None,
) -> dict:
    """Construct the canonical JSON output for downstream stages."""
    region_for_video = region_for_video or {}
    candidates = []
    for rank, c in enumerate(scored, start=1):
        candidates.append({
            "rank": rank,
            "video_id": c["video_id"],
            "url": f"https://youtube.com/watch?v={c['video_id']}",
            "title": c.get("title", ""),
            "channel_id": c["channel_id"],
            "channel_title": c.get("channel_title", ""),
            "subscriber_count": c.get("subscriber_count", 0),
            "published_at": c.get("published_at", ""),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
            "region": region_for_video.get(c["video_id"], ""),
            "stats": c.get("stats", {}),
            "scores": c.get("scores", {}),
            "thumbnail_url": c.get("thumbnail_url", ""),
            "description": c.get("description", ""),
        })
    return {
        "query": query,
        "fetched_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "params": params,
        "quota_used": quota_used,
        "candidates": candidates,
    }


def save_payload(
    payload: dict,
    output_dir: Path,
    query: str,
    timestamp: str | None = None,
) -> Path:
    """Write payload as JSON to `<output_dir>/<query>__<timestamp>.json`."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    safe_query = re.sub(r"[^\w가-힣ㄱ-ㅎㅏ-ㅣ\-]+", "_", query).strip("_") or "query"
    ts = timestamp or datetime.now().strftime("%Y%m%d_%H%M%S")
    path = output_dir / f"{safe_query}__{ts}.json"
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def _humanize(n: int) -> str:
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n / 1_000:.1f}K"
    return str(n)


def format_summary_table(scored: Sequence[dict]) -> str:
    """Render a stdout-friendly summary of the scored candidates."""
    lines = ["Rank  Outlier  Views     Channel              Title"]
    for rank, c in enumerate(scored, start=1):
        score = c["scores"]["outlier_score"]
        views = _humanize(c["stats"]["views"])
        channel = c.get("channel_title", "")[:18]
        title = c.get("title", "")[:60]
        lines.append(f"{rank:>4}  {score:>5.1f}×   {views:<8}  {channel:<19}  {title}")
    return "\n".join(lines)
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_pipeline_output.py -v
```

Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/pipeline/output.py tests/test_pipeline_output.py
git commit -m "feat(output): add JSON payload builder, file writer, and summary table"
```

---

## Task 11: cli.py — 파이프라인 오케스트레이션

**Files:**
- Create: `src/yt_scraper/cli.py`
- Test: `tests/test_cli.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_cli.py`:
```python
import subprocess
import sys


def test_help_runs_without_error():
    result = subprocess.run(
        [sys.executable, "-m", "yt_scraper.cli", "--help"],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0
    assert "yt-scraper" in result.stdout.lower() or "usage" in result.stdout.lower()


def test_help_lists_key_options():
    result = subprocess.run(
        [sys.executable, "-m", "yt_scraper.cli", "--help"],
        capture_output=True,
        text=True,
    )
    out = result.stdout
    for opt in ["--days", "--type", "--region", "--top", "--output"]:
        assert opt in out, f"missing option: {opt}"
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
pytest tests/test_cli.py -v
```

Expected: fail (모듈 없음)

- [ ] **Step 3: cli.py 구현**

`src/yt_scraper/cli.py`:
```python
"""Command-line entry point: keyword → top-N viral candidates JSON."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from dotenv import load_dotenv

from yt_scraper.api.client import YouTubeClient, build_service
from yt_scraper.api.quota import QuotaTracker
from yt_scraper.cache import Cache
from yt_scraper.config import (
    CACHE_DB_PATH,
    DAILY_QUOTA_DEFAULT,
    DEFAULT_DAYS,
    DEFAULT_REGIONS,
    DEFAULT_TOP_N,
    DEFAULT_TYPE,
    OUTPUT_DIR,
)
from yt_scraper.pipeline.enrich import enrich_videos
from yt_scraper.pipeline.filter import gate_filter
from yt_scraper.pipeline.output import (
    build_output_payload,
    format_summary_table,
    save_payload,
)
from yt_scraper.pipeline.score import score_candidates
from yt_scraper.pipeline.search import search_candidates


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="yt-scraper",
        description="Step 0: viral candidate crawler for YouTube video automation.",
    )
    parser.add_argument("query", help="Search keyword")
    parser.add_argument("--days", type=int, default=DEFAULT_DAYS,
                        help=f"Look back N days (default: {DEFAULT_DAYS})")
    parser.add_argument("--type", default=DEFAULT_TYPE,
                        choices=["long", "short", "all"],
                        help=f"Video type filter (default: {DEFAULT_TYPE})")
    parser.add_argument("--region", default=",".join(DEFAULT_REGIONS),
                        help=f"Comma-separated region codes (default: {','.join(DEFAULT_REGIONS)})")
    parser.add_argument("--top", type=int, default=DEFAULT_TOP_N,
                        help=f"Number of top results (default: {DEFAULT_TOP_N})")
    parser.add_argument("--min-views", type=int, default=None,
                        help="Override min views threshold")
    parser.add_argument("--min-likes", type=int, default=None,
                        help="Override min likes threshold")
    parser.add_argument("--output", type=Path, default=OUTPUT_DIR,
                        help=f"Output directory (default: {OUTPUT_DIR})")
    parser.add_argument("--no-cache", action="store_true",
                        help="Bypass cache (still writes new entries)")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    args = parse_args(argv)

    regions = [r.strip().upper() for r in args.region.split(",") if r.strip()]
    overrides = {}
    for type_name in ("long", "short"):
        opts = {}
        if args.min_views is not None:
            opts["min_views"] = args.min_views
        if args.min_likes is not None:
            opts["min_likes"] = args.min_likes
        if opts:
            overrides[type_name] = opts

    quota = QuotaTracker(daily_limit=DAILY_QUOTA_DEFAULT)
    service = build_service()
    client = YouTubeClient(service=service, quota=quota)
    cache = Cache(db_path=CACHE_DB_PATH if not args.no_cache else Path(":memory:"))

    print(f"🔍 Searching '{args.query}' across {regions} (last {args.days} days)...",
          file=sys.stderr)

    # [2] search → video IDs (track region per video)
    region_for_video: dict[str, str] = {}
    all_ids: list[str] = []
    seen: set[str] = set()
    for region in regions:
        ids = search_candidates(
            client=client, query=args.query, regions=[region], days=args.days,
        )
        for vid in ids:
            if vid not in seen:
                seen.add(vid)
                all_ids.append(vid)
                region_for_video[vid] = region

    if not all_ids:
        print("⚠️  No search results.", file=sys.stderr)
        payload = build_output_payload(
            query=args.query,
            params={"days": args.days, "type": args.type, "regions": regions, "top": args.top},
            scored=[], quota_used=quota.used, region_for_video={},
        )
        path = save_payload(payload, output_dir=args.output, query=args.query)
        print(f"Saved: {path}", file=sys.stderr)
        return 0

    # [3] enrich
    enriched = enrich_videos(client=client, cache=cache, video_ids=all_ids)

    # [4] gate filter
    filtered = gate_filter(enriched, type_filter=args.type, overrides=overrides)

    if not filtered:
        print("⚠️  No candidates passed the gate filter.", file=sys.stderr)

    # [5][6] score
    scored = score_candidates(client=client, cache=cache, candidates=filtered)

    # [7] top N
    top = scored[: args.top]

    payload = build_output_payload(
        query=args.query,
        params={"days": args.days, "type": args.type, "regions": regions, "top": args.top},
        scored=top,
        quota_used=quota.used,
        region_for_video=region_for_video,
    )
    path = save_payload(payload, output_dir=args.output, query=args.query)

    # stdout: summary table + footer
    print()
    print(f'🔍 "{args.query}" — {len(top)} candidates from {"+".join(regions)} '
          f'(last {args.days} days)\n')
    print(format_summary_table(top))
    print()
    print(f"Saved: {path}")
    print(f"Quota used: {quota.used} units (remaining ≈ {quota.remaining})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
pytest tests/test_cli.py -v
```

Expected: 2 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/cli.py tests/test_cli.py
git commit -m "feat(cli): wire pipeline modules into argparse-driven CLI"
```

---

## Task 12: End-to-End 통합 테스트 (mocked API)

**Files:**
- Test: `tests/test_e2e.py`

- [ ] **Step 1: 통합 테스트 작성**

`tests/test_e2e.py`:
```python
"""End-to-end pipeline test with all API responses mocked."""

import json
from unittest.mock import MagicMock

import pytest

from yt_scraper.api.client import YouTubeClient
from yt_scraper.api.quota import QuotaTracker
from yt_scraper.cache import Cache
from yt_scraper.pipeline.enrich import enrich_videos
from yt_scraper.pipeline.filter import gate_filter
from yt_scraper.pipeline.output import build_output_payload, save_payload
from yt_scraper.pipeline.score import score_candidates
from yt_scraper.pipeline.search import search_candidates


def make_search_response(video_ids):
    return {
        "items": [
            {"id": {"videoId": vid}, "snippet": {"title": vid, "channelId": "c1"}}
            for vid in video_ids
        ]
    }


def make_video_item(vid, channel_id="c1", views=500_000, duration="PT8M"):
    return {
        "id": vid,
        "snippet": {
            "publishedAt": "2026-04-20T12:00:00Z",
            "channelId": channel_id,
            "title": f"Title {vid}",
            "description": "",
            "thumbnails": {"high": {"url": "https://x"}},
            "channelTitle": "Test Channel",
        },
        "contentDetails": {"duration": duration},
        "statistics": {
            "viewCount": str(views),
            "likeCount": "5000",
            "commentCount": "200",
        },
    }


@pytest.fixture
def mock_service():
    svc = MagicMock()
    # search returns 3 videos
    svc.search.return_value.list.return_value.execute.return_value = (
        make_search_response(["v1", "v2", "v3"])
    )
    # videos.list returns enriched data
    svc.videos.return_value.list.return_value.execute.return_value = {
        "items": [
            make_video_item("v1", views=2_000_000),
            make_video_item("v2", views=500_000),
            make_video_item("v3", views=15_000),  # passes gate
        ]
    }
    # channels.list returns channel info
    svc.channels.return_value.list.return_value.execute.return_value = {
        "items": [{
            "id": "c1",
            "snippet": {"title": "Test Channel"},
            "statistics": {"subscriberCount": "100000"},
            "contentDetails": {"relatedPlaylists": {"uploads": "UU_c1"}},
        }]
    }
    # playlistItems for channel avg calc
    svc.playlistItems.return_value.list.return_value.execute.return_value = {
        "items": [
            {"snippet": {
                "resourceId": {"videoId": f"old{i}"},
                "publishedAt": "2026-01-01T00:00:00Z",
            }}
            for i in range(15)
        ]
    }
    # When videos.list is called for the channel-avg sample, return same data
    return svc


def test_full_pipeline_produces_sorted_payload(mock_service, tmp_path):
    quota = QuotaTracker(daily_limit=10_000)
    client = YouTubeClient(service=mock_service, quota=quota)
    cache = Cache(db_path=tmp_path / "cache.db")

    # 1. search
    ids = search_candidates(client=client, query="test", regions=["KR"], days=30)
    assert len(ids) == 3

    # 2. enrich
    enriched = enrich_videos(client=client, cache=cache, video_ids=ids)
    assert len(enriched) == 3

    # 3. filter (default thresholds for "long" require views >= 10000)
    filtered = gate_filter(enriched, type_filter="all")
    assert len(filtered) == 3  # all 3 pass with these views

    # 4. score
    scored = score_candidates(client=client, cache=cache, candidates=filtered)
    assert len(scored) == 3
    # sorted descending by outlier_score
    assert scored[0]["stats"]["views"] >= scored[1]["stats"]["views"]

    # 5. payload + save
    payload = build_output_payload(
        query="test", params={"days": 30}, scored=scored,
        quota_used=quota.used,
        region_for_video={vid: "KR" for vid in ids},
    )
    path = save_payload(payload, output_dir=tmp_path / "out", query="test")
    saved = json.loads(path.read_text())
    assert saved["query"] == "test"
    assert len(saved["candidates"]) == 3
    assert saved["candidates"][0]["rank"] == 1


def test_full_pipeline_handles_empty_search(mock_service, tmp_path):
    mock_service.search.return_value.list.return_value.execute.return_value = (
        make_search_response([])
    )
    quota = QuotaTracker(daily_limit=10_000)
    client = YouTubeClient(service=mock_service, quota=quota)
    cache = Cache(db_path=tmp_path / "cache.db")

    ids = search_candidates(client=client, query="test", regions=["KR"], days=30)
    assert ids == []

    payload = build_output_payload(
        query="test", params={"days": 30}, scored=[], quota_used=quota.used,
        region_for_video={},
    )
    assert payload["candidates"] == []
```

- [ ] **Step 2: 테스트 실행**

```bash
pytest tests/test_e2e.py -v
```

Expected: 2 passed

- [ ] **Step 3: 전체 테스트 스위트 실행**

```bash
pytest -v
```

Expected: all tests pass (~30 tests total)

- [ ] **Step 4: Commit**

```bash
git add tests/test_e2e.py
git commit -m "test(e2e): add full pipeline integration test with mocked API"
```

---

## Task 13: 실제 API 동작 확인 (수동 smoke test)

**Files:** (코드 변경 없음, 수동 확인만)

- [ ] **Step 1: .env 파일 작성**

```bash
cp .env.example .env
# 실제 API key를 .env의 YOUTUBE_API_KEY 에 입력
# (https://console.cloud.google.com/apis/credentials 에서 발급, YouTube Data API v3 활성화 필수)
```

- [ ] **Step 2: 실제 검색 1회 실행**

```bash
yt-scraper "AI 뉴스" --top 5
```

Expected:
- stderr에 검색 진행 메시지
- stdout에 5개 영상의 요약 테이블
- `output/AI_뉴스__<timestamp>.json` 파일 생성
- "Quota used: NNN units" 메시지

- [ ] **Step 3: JSON 출력 검증**

```bash
cat output/AI_뉴스__*.json | python -m json.tool | head -50
```

확인 사항:
- `query`, `fetched_at`, `params`, `candidates` 필드 존재
- `candidates[0]`에 `rank: 1`, `outlier_score`, `views`, `title` 등 모두 채워짐
- `region` 필드가 `KR` 또는 `US`로 채워짐

- [ ] **Step 4: 동일 검색어 재실행 (캐시 동작 확인)**

```bash
yt-scraper "AI 뉴스" --top 5
```

Expected: "Quota used" 값이 첫 실행보다 크게 줄어듦 (channel 정보가 캐시되었으므로)

- [ ] **Step 5: README에 실제 출력 샘플 추가**

`README.md` 끝에 섹션 추가:

```markdown
## Sample Output

```bash
$ yt-scraper "AI 뉴스" --top 5
🔍 Searching 'AI 뉴스' across ['KR', 'US'] (last 30 days)...

🔍 "AI 뉴스" — 5 candidates from KR+US (last 30 days)

Rank  Outlier  Views     Channel              Title
   1   12.4×   2.3M      AI Insights          GPT-5 출시일 누설...
   ...

Saved: output/AI_뉴스__20260507_103000.json
Quota used: 412 units (remaining ≈ 9588)
```
```

- [ ] **Step 6: Commit**

```bash
git add README.md
git commit -m "docs(readme): add sample output from real API run"
```

---

## 완료 기준

- [ ] 모든 12개 Task의 Step이 체크됨
- [ ] `pytest -v` 전체 통과 (약 30개 테스트)
- [ ] 실제 API 키로 `yt-scraper "AI 뉴스" --top 5` 실행 시 정상 JSON 생성
- [ ] 두 번째 실행 시 quota 사용량이 명확히 감소 (캐시 동작 확인)
- [ ] git log에 task별 의미 있는 commit 12~13개

## 다음 단계 (본 plan 범위 외)

- 1단계 벤치마킹: 본 plan의 출력 JSON을 입력으로 받아 LLM이 영상을 분석하고 패턴 추출
- 향후: 웹 대시보드 (FastAPI), 키워드 스케줄링, LLM 보강 점수 (spec §9 참조)
