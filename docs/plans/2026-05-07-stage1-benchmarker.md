# Stage 1: 벤치마킹 분석기 (`yt-benchmarker`) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 0이 생성한 viral 후보 30개를 입력으로 받아, Claude CLI 기반 Two-Pass LLM 분석을 거쳐 Stage 2(대본)가 받을 다음 영상 brief.json을 생성하는 Python CLI 도구를 만든다.

**Architecture:** 단방향 파이프라인 — `자막 수집 → (옵션) 댓글 수집 → Pass 1 패턴 추출 → Pass 2 brief 생성 → 디스크 저장`. 각 모듈은 의존성 주입을 받는 순수 함수. Stage 0의 `Cache`와 `YouTubeClient`를 재사용. LLM 호출은 `claude -p` subprocess 래퍼 (JSON은 `<output>...</output>` 마커로 추출).

**Tech Stack:** Python 3.10+, `youtube-transcript-api`, `google-api-python-client` (재사용), Claude CLI (subprocess), pytest, SQLite (Stage 0 Cache 재사용).

**Spec:** [docs/specs/2026-05-07-stage1-benchmarker-design.md](../specs/2026-05-07-stage1-benchmarker-design.md)

---

## File Structure

| 파일 | 책임 | 라인 수 (예상) |
|---|---|---|
| `pyproject.toml` | 의존성 + entry point 추가 (수정) | +5 |
| `src/yt_benchmarker/__init__.py` | 버전 export | ~3 |
| `src/yt_benchmarker/config.py` | TTL, 경로, 모델 기본값 | ~40 |
| `src/yt_benchmarker/claude_runner.py` | claude CLI subprocess + JSON 추출 + 재시도 | ~100 |
| `src/yt_benchmarker/transcripts.py` | youtube-transcript-api + 캐시 | ~80 |
| `src/yt_benchmarker/comments.py` | YouTube comments API + 캐시 | ~80 |
| `src/yt_benchmarker/prompts/pass1_system.md` | Pass 1 system prompt | ~30 |
| `src/yt_benchmarker/prompts/pass1_user.md.tmpl` | Pass 1 user prompt 템플릿 | ~20 |
| `src/yt_benchmarker/prompts/pass2_system.md` | Pass 2 system prompt | ~40 |
| `src/yt_benchmarker/prompts/pass2_user.md.tmpl` | Pass 2 user prompt 템플릿 | ~25 |
| `src/yt_benchmarker/pass1_patterns.py` | 패턴 추출 (Pass 1 호출 + 캐시) | ~100 |
| `src/yt_benchmarker/pass2_brief.py` | Brief 생성 (Pass 2 호출) | ~80 |
| `src/yt_benchmarker/output.py` | JSON 저장 + 마크다운 렌더 | ~120 |
| `src/yt_benchmarker/cli.py` | argparse + 파이프라인 오케스트레이션 | ~150 |
| `src/yt_scraper/api/client.py` | `comment_threads` 메서드 추가 (수정) | +20 |
| `tests/test_benchmarker/` | 모듈별 단위 + e2e | ~500 |

**참고**: `yt_benchmarker`는 `yt_scraper.cache.Cache`와 `yt_scraper.api.client.YouTubeClient`를 import 해서 재사용한다. 같은 monorepo 내 import는 OK.

---

## Task 1: 패키지 스캐폴드

**Files:**
- Modify: `pyproject.toml`
- Create: `src/yt_benchmarker/__init__.py`
- Create: `src/yt_benchmarker/prompts/__init__.py`
- Create: `tests/test_benchmarker/__init__.py`
- Create: `tests/test_benchmarker/fixtures/__init__.py`

- [ ] **Step 1: 디렉토리 생성**

```bash
mkdir -p src/yt_benchmarker/prompts \
         tests/test_benchmarker/fixtures
```

- [ ] **Step 2: pyproject.toml 수정**

기존 `pyproject.toml`의 `[project]` 섹션에서 `dependencies` 배열에 추가:

```toml
dependencies = [
    "google-api-python-client>=2.100.0",
    "python-dotenv>=1.0.0",
    "youtube-transcript-api>=0.6.2",
]
```

`[project.scripts]` 섹션에 추가:

```toml
[project.scripts]
yt-scraper = "yt_scraper.cli:main"
yt-benchmarker = "yt_benchmarker.cli:main"
```

- [ ] **Step 3: 빈 init 파일 생성**

`src/yt_benchmarker/__init__.py`:
```python
__version__ = "0.1.0"
```

`src/yt_benchmarker/prompts/__init__.py`: 빈 파일 (touch)
`tests/test_benchmarker/__init__.py`: 빈 파일
`tests/test_benchmarker/fixtures/__init__.py`: 빈 파일

- [ ] **Step 4: 의존성 재설치 + 패키지 인식 확인**

```bash
source .venv/bin/activate
pip install -e ".[dev]"
python -c "import yt_benchmarker; print(yt_benchmarker.__version__)"
python -c "import yt_scraper; print(yt_scraper.__version__)"  # 기존 그대로 작동해야 함
```

Expected: 둘 다 `0.1.0`

- [ ] **Step 5: 기존 테스트 회귀 확인**

```bash
pytest -v 2>&1 | tail -3
```

Expected: 60 passed (Stage 0 테스트 그대로 통과)

- [ ] **Step 6: Commit**

```bash
git add pyproject.toml src/yt_benchmarker/ tests/test_benchmarker/
git commit -m "chore(benchmarker): yt_benchmarker 패키지 스캐폴드 추가"
```

---

## Task 2: config.py

**Files:**
- Create: `src/yt_benchmarker/config.py`

- [ ] **Step 1: config.py 작성**

```python
"""Configuration constants for yt_benchmarker."""

from datetime import timedelta
from pathlib import Path

# Cache
CACHE_DB_PATH = Path("data/stage1_cache.db")

CACHE_TTL = {
    "transcript":      timedelta(days=30),
    "comments":        timedelta(hours=6),
    "pass1_patterns":  timedelta(days=7),
}

# Claude CLI
CLAUDE_CMD = "claude"  # PATH에서 찾음
CLAUDE_TIMEOUT_S = 300  # 5분
CLAUDE_RETRY = 1       # JSON 파싱 실패 시 재시도 횟수

# Transcripts
TRANSCRIPT_LANGUAGES = ["ko", "en"]  # 우선순위 순서
TRANSCRIPT_RETRY = 3
TRANSCRIPT_RETRY_DELAYS_S = [1, 2, 4]

# Comments
DEFAULT_MAX_COMMENTS_PER_VIDEO = 15
COMMENTS_DAILY_QUOTA_DEFAULT = 1_000  # Stage 0과 별개로 사용량 추적

# Output
DEFAULT_OUTPUT_DIR = Path("output/stage1")

# Prompts (패키지 내 prompts/ 디렉토리 기준)
PROMPTS_DIR = Path(__file__).parent / "prompts"
```

- [ ] **Step 2: import 동작 확인**

```bash
source .venv/bin/activate
python -c "from yt_benchmarker.config import CACHE_TTL; print(CACHE_TTL['transcript'])"
```

Expected: `30 days, 0:00:00`

- [ ] **Step 3: Commit**

```bash
git add src/yt_benchmarker/config.py
git commit -m "feat(benchmarker): config 상수 추가 (TTL, claude 옵션, 기본값)"
```

---

## Task 3: claude_runner.py — Claude CLI 래퍼

**Files:**
- Create: `src/yt_benchmarker/claude_runner.py`
- Test: `tests/test_benchmarker/test_claude_runner.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_benchmarker/test_claude_runner.py`:
```python
import subprocess
from unittest.mock import patch, MagicMock

import pytest

from yt_benchmarker.claude_runner import (
    ClaudeCliError,
    ClaudeOutputParseError,
    call_claude,
    call_claude_json,
    extract_json,
)


def test_extract_json_valid():
    response = "thinking...\n<output>\n{\"key\": \"value\"}\n</output>\nmore text"
    assert extract_json(response) == {"key": "value"}


def test_extract_json_multiline():
    response = "<output>\n{\n  \"a\": 1,\n  \"b\": [1, 2]\n}\n</output>"
    assert extract_json(response) == {"a": 1, "b": [1, 2]}


def test_extract_json_no_markers_raises():
    with pytest.raises(ClaudeOutputParseError):
        extract_json("just plain text response")


def test_extract_json_invalid_json_raises():
    with pytest.raises(ClaudeOutputParseError):
        extract_json("<output>not valid json</output>")


def test_call_claude_returns_stdout():
    fake_result = MagicMock(returncode=0, stdout="hello", stderr="")
    with patch("subprocess.run", return_value=fake_result) as mock_run:
        result = call_claude("test prompt")
    assert result == "hello"
    args = mock_run.call_args
    assert args.args[0] == ["claude", "-p", "test prompt"]


def test_call_claude_raises_on_nonzero_exit():
    fake_result = MagicMock(returncode=1, stdout="", stderr="err")
    with patch("subprocess.run", return_value=fake_result):
        with pytest.raises(ClaudeCliError) as exc_info:
            call_claude("test")
    assert "1" in str(exc_info.value)


def test_call_claude_raises_on_filenotfound():
    with patch("subprocess.run", side_effect=FileNotFoundError("no claude")):
        with pytest.raises(ClaudeCliError) as exc_info:
            call_claude("test")
    assert "claude" in str(exc_info.value).lower()


def test_call_claude_json_parses_response():
    fake_result = MagicMock(returncode=0, stdout="<output>{\"x\": 1}</output>", stderr="")
    with patch("subprocess.run", return_value=fake_result):
        result = call_claude_json("prompt")
    assert result == {"x": 1}


def test_call_claude_json_retries_on_parse_error():
    bad = MagicMock(returncode=0, stdout="no markers here", stderr="")
    good = MagicMock(returncode=0, stdout="<output>{\"ok\": true}</output>", stderr="")
    with patch("subprocess.run", side_effect=[bad, good]) as mock_run:
        result = call_claude_json("prompt", retries=1)
    assert result == {"ok": True}
    assert mock_run.call_count == 2


def test_call_claude_json_raises_after_retries():
    bad = MagicMock(returncode=0, stdout="no markers", stderr="")
    with patch("subprocess.run", return_value=bad):
        with pytest.raises(ClaudeOutputParseError):
            call_claude_json("prompt", retries=1)
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_claude_runner.py -v
```

Expected: collection error 또는 모두 실패 (모듈 없음)

- [ ] **Step 3: claude_runner.py 구현**

`src/yt_benchmarker/claude_runner.py`:
```python
"""Claude CLI subprocess wrapper with JSON output extraction."""

from __future__ import annotations

import json
import re
import subprocess

from yt_benchmarker.config import CLAUDE_CMD, CLAUDE_TIMEOUT_S, CLAUDE_RETRY


class ClaudeCliError(RuntimeError):
    """Raised when the claude CLI fails to run or returns non-zero."""


class ClaudeOutputParseError(RuntimeError):
    """Raised when the response cannot be parsed as expected JSON."""


_OUTPUT_RE = re.compile(r"<output>\s*(.+?)\s*</output>", re.DOTALL)


def call_claude(prompt: str, timeout_s: int = CLAUDE_TIMEOUT_S) -> str:
    """Run `claude -p <prompt>` and return stdout."""
    try:
        result = subprocess.run(
            [CLAUDE_CMD, "-p", prompt],
            capture_output=True,
            text=True,
            timeout=timeout_s,
        )
    except FileNotFoundError as e:
        raise ClaudeCliError(
            f"'{CLAUDE_CMD}' command not found. Install Claude Code CLI: "
            "https://docs.anthropic.com/claude/docs/claude-code"
        ) from e
    except subprocess.TimeoutExpired as e:
        raise ClaudeCliError(f"claude timed out after {timeout_s}s") from e

    if result.returncode != 0:
        stderr_excerpt = (result.stderr or "")[:500]
        raise ClaudeCliError(
            f"claude exited with code {result.returncode}: {stderr_excerpt}"
        )
    return result.stdout


def extract_json(response: str) -> dict:
    """Extract a JSON object between <output>...</output> markers."""
    match = _OUTPUT_RE.search(response)
    if not match:
        raise ClaudeOutputParseError(
            f"No <output>...</output> markers found. "
            f"Response excerpt: {response[:300]!r}"
        )
    payload = match.group(1)
    try:
        return json.loads(payload)
    except json.JSONDecodeError as e:
        raise ClaudeOutputParseError(
            f"Invalid JSON between <output> markers: {e}. "
            f"Payload excerpt: {payload[:300]!r}"
        ) from e


def call_claude_json(
    prompt: str,
    timeout_s: int = CLAUDE_TIMEOUT_S,
    retries: int = CLAUDE_RETRY,
) -> dict:
    """Call claude, expect JSON between <output> tags. Retry on parse error."""
    last_err: Exception | None = None
    last_response: str | None = None
    current_prompt = prompt

    for attempt in range(retries + 1):
        try:
            response = call_claude(current_prompt, timeout_s)
            last_response = response
            return extract_json(response)
        except ClaudeOutputParseError as e:
            last_err = e
            current_prompt = (
                "Your previous response did not contain valid JSON between "
                "<output> and </output> tags. Please respond again, this time "
                "putting ONLY a single JSON object between <output> and "
                "</output> tags. No prose outside the tags.\n\n"
                + prompt
            )

    raise ClaudeOutputParseError(
        f"{last_err} | last_response excerpt: "
        f"{(last_response or '')[:500]!r}"
    )
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_claude_runner.py -v
```

Expected: 10 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_benchmarker/claude_runner.py tests/test_benchmarker/test_claude_runner.py
git commit -m "feat(benchmarker): Claude CLI subprocess 래퍼 + JSON 추출 추가"
```

---

## Task 4: yt_scraper.api.client에 `comment_threads` 메서드 추가

**Files:**
- Modify: `src/yt_scraper/api/client.py`
- Modify: `tests/test_api_client.py`

이 task는 Stage 0 코드를 살짝 확장한다. 이유: Stage 1의 `comments.py`에서 `commentThreads.list`를 호출하려면 `YouTubeClient`에 메서드가 필요. quota 추적/재시도 로직을 그대로 활용하기 위해 직접 호출 대신 client 확장을 선택.

- [ ] **Step 1: 실패하는 테스트 추가**

`tests/test_api_client.py` 끝에 추가 (기존 테스트 그대로 두고):

```python
def test_comment_threads_charges_1_unit(client, mock_service, quota):
    fake_response = {
        "items": [
            {
                "id": "Ugw_xxx",
                "snippet": {
                    "topLevelComment": {
                        "snippet": {
                            "authorDisplayName": "user1",
                            "textDisplay": "great video",
                            "likeCount": 42,
                            "publishedAt": "2026-04-21T00:00:00Z",
                        }
                    },
                },
            }
        ]
    }
    mock_service.commentThreads.return_value.list.return_value.execute.return_value = (
        fake_response
    )
    items = client.comment_threads(video_id="abc123", max_results=15)
    assert quota.used == 1
    assert len(items) == 1
    assert items[0]["id"] == "Ugw_xxx"
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_api_client.py::test_comment_threads_charges_1_unit -v
```

Expected: AttributeError (`comment_threads` 메서드 없음)

- [ ] **Step 3: 메서드 추가**

`src/yt_scraper/api/client.py`의 `YouTubeClient` 클래스에 메서드 추가 (`playlist_items` 다음에):

```python
    def comment_threads(self, video_id: str, max_results: int = 15) -> list[dict[str, Any]]:
        """Return raw commentThread items ordered by relevance.
        Charges 1 unit per call. Returns [] on commentsDisabled or 403.
        """
        from googleapiclient.errors import HttpError

        self._quota.check_can_continue()
        try:
            resp = _execute_with_retry(
                lambda: self._svc.commentThreads()
                .list(
                    part="snippet",
                    videoId=video_id,
                    order="relevance",
                    maxResults=max_results,
                    textFormat="plainText",
                )
                .execute()
            )
        except HttpError as e:
            status = getattr(e.resp, "status", None) if hasattr(e, "resp") else None
            content = (e.content or b"").decode("utf-8", errors="replace")
            if status == 403 and "commentsDisabled" in content:
                # Comments disabled by uploader — not a quota error
                self._quota.charge("commentThreads.list", 1)
                return []
            raise
        self._quota.charge("commentThreads.list", 1)
        return resp.get("items", [])
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_api_client.py -v
```

Expected: 9 passed (기존 8 + 새 1)

전체 회귀:
```bash
pytest -v 2>&1 | tail -3
```

Expected: 61 passed (기존 60 + 새 1)

- [ ] **Step 5: Commit**

```bash
git add src/yt_scraper/api/client.py tests/test_api_client.py
git commit -m "feat(api): YouTubeClient에 comment_threads 메서드 추가

Stage 1 벤치마킹의 --with-comments 옵션이 commentThreads.list
API를 호출할 수 있도록 기존 클라이언트를 확장한다.
quotaTracker와 재시도 로직을 그대로 활용한다."
```

---

## Task 5: transcripts.py — 자막 수집 + 캐시

**Files:**
- Create: `src/yt_benchmarker/transcripts.py`
- Test: `tests/test_benchmarker/test_transcripts.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_benchmarker/test_transcripts.py`:
```python
from datetime import timedelta
from unittest.mock import patch

import pytest

from yt_scraper.cache import Cache
from yt_benchmarker.transcripts import fetch_transcripts, normalize_transcript


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


def test_normalize_transcript_joins_segments():
    raw = [
        {"text": "안녕하세요", "start": 0.0, "duration": 1.5},
        {"text": "오늘은 AI 뉴스를 전해드립니다.", "start": 1.5, "duration": 3.0},
    ]
    result = normalize_transcript(raw)
    assert "안녕하세요" in result
    assert "오늘은 AI 뉴스를 전해드립니다." in result


def test_fetch_uses_cache_when_fresh(cache):
    cache.set("transcript", "v1", "cached transcript", ttl=timedelta(days=30))
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        result = fetch_transcripts(["v1"], cache=cache)
    mock_api.get_transcript.assert_not_called()
    assert result == {"v1": "cached transcript"}


def test_fetch_calls_api_on_cache_miss(cache):
    fake_segments = [{"text": "hello world", "start": 0.0, "duration": 1.0}]
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.return_value = fake_segments
        result = fetch_transcripts(["v1"], cache=cache)
    mock_api.get_transcript.assert_called_once()
    assert result["v1"] == "hello world"


def test_fetch_caches_result(cache):
    fake_segments = [{"text": "x", "start": 0.0, "duration": 1.0}]
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.return_value = fake_segments
        fetch_transcripts(["v1"], cache=cache)
    cached = cache.get("transcript", "v1")
    assert cached == "x"


def test_fetch_returns_none_when_transcript_disabled(cache):
    from youtube_transcript_api._errors import TranscriptsDisabled
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.side_effect = TranscriptsDisabled("v1")
        result = fetch_transcripts(["v1"], cache=cache)
    assert result == {"v1": None}
    # Ensure the None result is cached so we don't retry next time
    assert cache.get("transcript", "v1") is None or cache.get("transcript", "v1") == None  # noqa: E711


def test_fetch_returns_none_when_no_transcript_found(cache):
    from youtube_transcript_api._errors import NoTranscriptFound
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.side_effect = NoTranscriptFound("v1", ["ko"], None)
        result = fetch_transcripts(["v1"], cache=cache)
    assert result == {"v1": None}


def test_fetch_handles_mixed_videos(cache):
    cache.set("transcript", "cached_vid", "from cache", ttl=timedelta(days=30))

    fake_segments = [{"text": "from api", "start": 0.0, "duration": 1.0}]
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.return_value = fake_segments
        result = fetch_transcripts(["cached_vid", "fresh_vid"], cache=cache)

    assert result["cached_vid"] == "from cache"
    assert result["fresh_vid"] == "from api"
    assert mock_api.get_transcript.call_count == 1
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_transcripts.py -v
```

Expected: ImportError 또는 모두 실패

- [ ] **Step 3: transcripts.py 구현**

`src/yt_benchmarker/transcripts.py`:
```python
"""Fetch YouTube video transcripts with caching."""

from __future__ import annotations

import time
from typing import Iterable

from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    NoTranscriptFound,
    TranscriptsDisabled,
    VideoUnavailable,
)

from yt_scraper.cache import Cache
from yt_benchmarker.config import (
    CACHE_TTL,
    TRANSCRIPT_LANGUAGES,
    TRANSCRIPT_RETRY,
    TRANSCRIPT_RETRY_DELAYS_S,
)


def normalize_transcript(segments: list[dict]) -> str:
    """Join transcript segments into a single text block."""
    return " ".join(seg.get("text", "").strip() for seg in segments if seg.get("text"))


def _fetch_one(video_id: str) -> str | None:
    """Fetch a single video's transcript with retries. Return None if unavailable."""
    last_exc: Exception | None = None
    for attempt, delay in enumerate([0] + TRANSCRIPT_RETRY_DELAYS_S):
        if delay:
            time.sleep(delay)
        try:
            segments = YouTubeTranscriptApi.get_transcript(
                video_id, languages=TRANSCRIPT_LANGUAGES
            )
            return normalize_transcript(segments)
        except (TranscriptsDisabled, NoTranscriptFound, VideoUnavailable):
            return None  # Not retryable: caption permanently absent
        except Exception as e:
            last_exc = e
            if attempt >= TRANSCRIPT_RETRY:
                break
    # Treat persistent errors as "no transcript available"
    return None


def fetch_transcripts(
    video_ids: Iterable[str],
    cache: Cache,
) -> dict[str, str | None]:
    """Return {video_id: transcript_text or None}.

    Transcripts are cached for `CACHE_TTL['transcript']`. Missing transcripts
    (None) are also cached so we don't repeatedly retry.
    """
    results: dict[str, str | None] = {}
    for vid in video_ids:
        cached = cache.get("transcript", vid)
        # cache.get returns None for both "missing entry" and "stored None value"
        # — distinguish by checking via a sentinel or using a wrapped value.
        # Here we use the convention: cache stores either a string or the literal
        # string "<<UNAVAILABLE>>" to mean "we know there's no transcript".
        if cached is not None:
            if cached == "<<UNAVAILABLE>>":
                results[vid] = None
            else:
                results[vid] = cached
            continue

        transcript = _fetch_one(vid)
        cache.set(
            "transcript",
            vid,
            transcript if transcript is not None else "<<UNAVAILABLE>>",
            ttl=CACHE_TTL["transcript"],
        )
        results[vid] = transcript
    return results
```

- [ ] **Step 4: 테스트 통과 확인**

`test_fetch_returns_none_when_transcript_disabled` 와 `test_fetch_returns_none_when_no_transcript_found` 의 마지막 `assert cache.get(...)` 줄은 sentinel 방식 때문에 추가 검증이 필요하다. 테스트 수정:

```python
def test_fetch_returns_none_when_transcript_disabled(cache):
    from youtube_transcript_api._errors import TranscriptsDisabled
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.side_effect = TranscriptsDisabled("v1")
        result = fetch_transcripts(["v1"], cache=cache)
    assert result == {"v1": None}
    # Sentinel check: subsequent calls don't re-fetch
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api2:
        result2 = fetch_transcripts(["v1"], cache=cache)
        mock_api2.get_transcript.assert_not_called()
    assert result2 == {"v1": None}


def test_fetch_returns_none_when_no_transcript_found(cache):
    from youtube_transcript_api._errors import NoTranscriptFound
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.get_transcript.side_effect = NoTranscriptFound("v1", ["ko"], None)
        result = fetch_transcripts(["v1"], cache=cache)
    assert result == {"v1": None}
```

(두 테스트를 위 내용으로 교체)

- [ ] **Step 5: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_transcripts.py -v
```

Expected: 7 passed

- [ ] **Step 6: Commit**

```bash
git add src/yt_benchmarker/transcripts.py tests/test_benchmarker/test_transcripts.py
git commit -m "feat(benchmarker): YouTube 자막 수집 모듈 추가 (캐시 + fallback)"
```

---

## Task 6: comments.py — 댓글 수집 + 캐시

**Files:**
- Create: `src/yt_benchmarker/comments.py`
- Test: `tests/test_benchmarker/test_comments.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_benchmarker/test_comments.py`:
```python
from datetime import timedelta
from unittest.mock import MagicMock

import pytest

from yt_scraper.cache import Cache
from yt_benchmarker.comments import fetch_comments, normalize_comment_thread


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


@pytest.fixture
def fake_client():
    return MagicMock()


def make_thread(author="alice", text="great video", likes=10, ts="2026-04-20T00:00:00Z"):
    return {
        "id": "Ugw_test",
        "snippet": {
            "topLevelComment": {
                "snippet": {
                    "authorDisplayName": author,
                    "textDisplay": text,
                    "likeCount": likes,
                    "publishedAt": ts,
                }
            }
        }
    }


def test_normalize_extracts_fields():
    thread = make_thread(author="bob", text="hello", likes=42)
    result = normalize_comment_thread(thread)
    assert result["author"] == "bob"
    assert result["text"] == "hello"
    assert result["like_count"] == 42


def test_fetch_uses_cache_when_fresh(fake_client, cache):
    cached_value = [{"author": "x", "text": "y", "like_count": 1, "published_at": "..."}]
    cache.set("comments:max15", "v1", cached_value, ttl=timedelta(hours=6))
    result = fetch_comments(["v1"], client=fake_client, max_per_video=15, cache=cache)
    fake_client.comment_threads.assert_not_called()
    assert result == {"v1": cached_value}


def test_fetch_calls_api_on_cache_miss(fake_client, cache):
    fake_client.comment_threads.return_value = [make_thread()]
    result = fetch_comments(["v1"], client=fake_client, max_per_video=15, cache=cache)
    fake_client.comment_threads.assert_called_once_with(video_id="v1", max_results=15)
    assert len(result["v1"]) == 1
    assert result["v1"][0]["author"] == "alice"


def test_fetch_caches_result(fake_client, cache):
    fake_client.comment_threads.return_value = [make_thread()]
    fetch_comments(["v1"], client=fake_client, max_per_video=15, cache=cache)
    cached = cache.get("comments:max15", "v1")
    assert cached is not None
    assert cached[0]["text"] == "great video"


def test_fetch_handles_empty_response(fake_client, cache):
    fake_client.comment_threads.return_value = []
    result = fetch_comments(["v1"], client=fake_client, max_per_video=15, cache=cache)
    assert result["v1"] == []


def test_fetch_uses_correct_namespace_per_max(fake_client, cache):
    """If max_per_video changes, cache key changes (different namespace suffix)."""
    cache.set("comments:max15", "v1", [{"author": "old", "text": "...", "like_count": 1, "published_at": "..."}],
              ttl=timedelta(hours=6))
    fake_client.comment_threads.return_value = [make_thread(author="new")]
    result = fetch_comments(["v1"], client=fake_client, max_per_video=30, cache=cache)
    # Different max → different cache key → API called fresh
    fake_client.comment_threads.assert_called_once()
    assert result["v1"][0]["author"] == "new"
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_comments.py -v
```

Expected: ImportError or all fail

- [ ] **Step 3: comments.py 구현**

`src/yt_benchmarker/comments.py`:
```python
"""Fetch YouTube top comments per video with caching."""

from __future__ import annotations

from typing import Iterable

from yt_scraper.cache import Cache
from yt_benchmarker.config import CACHE_TTL


def normalize_comment_thread(thread: dict) -> dict:
    """Extract relevant fields from a raw commentThread item."""
    top = thread.get("snippet", {}).get("topLevelComment", {}).get("snippet", {})
    return {
        "author": top.get("authorDisplayName", ""),
        "text": top.get("textDisplay", ""),
        "like_count": int(top.get("likeCount", 0)),
        "published_at": top.get("publishedAt", ""),
    }


def fetch_comments(
    video_ids: Iterable[str],
    client,
    max_per_video: int,
    cache: Cache,
) -> dict[str, list[dict]]:
    """Return {video_id: [normalized_comment, ...]}.

    Cache key includes max_per_video so changing it invalidates appropriately.
    """
    namespace = f"comments:max{max_per_video}"
    results: dict[str, list[dict]] = {}

    for vid in video_ids:
        cached = cache.get(namespace, vid)
        if cached is not None:
            results[vid] = cached
            continue

        threads = client.comment_threads(video_id=vid, max_results=max_per_video)
        normalized = [normalize_comment_thread(t) for t in threads]
        cache.set(namespace, vid, normalized, ttl=CACHE_TTL["comments"])
        results[vid] = normalized

    return results
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_comments.py -v
```

Expected: 6 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_benchmarker/comments.py tests/test_benchmarker/test_comments.py
git commit -m "feat(benchmarker): 댓글 수집 모듈 추가 (캐시 + 정규화)"
```

---

## Task 7: 프롬프트 파일 작성

**Files:**
- Create: `src/yt_benchmarker/prompts/pass1_system.md`
- Create: `src/yt_benchmarker/prompts/pass1_user.md.tmpl`
- Create: `src/yt_benchmarker/prompts/pass2_system.md`
- Create: `src/yt_benchmarker/prompts/pass2_user.md.tmpl`

- [ ] **Step 1: pass1_system.md 작성**

`src/yt_benchmarker/prompts/pass1_system.md`:
```markdown
# Role

당신은 YouTube viral 영상 패턴 분석가다. 30개 안팎의 viral 후보 영상 데이터(메타데이터, 자막, 선택적 댓글)를 보고, **왜 이 영상들이 잘 됐는지** 구체적이고 근거 있는 패턴을 추출한다.

# Output Format

응답은 반드시 `<output>`와 `</output>` 태그 사이의 **단일 JSON 객체**로만 한다. 태그 밖에는 어떤 설명/사고 과정도 적지 않는다.

JSON 스키마:

```json
{
  "patterns_observed": [
    {
      "pattern": "구체적 패턴 (예: '훅이 7초 이내에 핵심 질문 던짐')",
      "evidence": ["video_id_1", "video_id_2"]
    }
  ],
  "top_outlier_insights": [
    {
      "video_id": "...",
      "title": "...",
      "why_it_worked": "이 영상이 평소보다 N배 터진 구체적 이유"
    }
  ],
  "what_to_avoid": ["저성과 영상에서 관찰된 안티패턴"],
  "audience_signals": ["댓글에서 발견된 시청자 반응 패턴 (댓글 없으면 빈 배열)"],
  "topic_clusters": [
    {
      "cluster": "주제 묶음 이름",
      "video_ids": ["..."],
      "shared_theme": "공통 테마"
    }
  ]
}
```

# Rules

1. 모든 `pattern`에는 반드시 구체적 `video_id` 증거를 첨부한다
2. "훅을 잘 써라" 같은 일반론 금지. "훅 평균 길이 7초, 질문형이 73%" 같은 정량적 관찰
3. 데이터가 부족한 섹션은 빈 배열로 둔다. 추측 금지
4. outlier_score 상위 5개 영상은 반드시 `top_outlier_insights`에 포함
5. 한국어로 작성 (단, video_id는 원본 그대로)
```

- [ ] **Step 2: pass1_user.md.tmpl 작성**

`src/yt_benchmarker/prompts/pass1_user.md.tmpl`:
```markdown
# Source query

{source_query}

# Number of candidates

{n_candidates}

# Candidates (Stage 0 output)

```json
{candidates_json}
```

# Transcripts

영상 ID를 키로, 자막 텍스트를 값으로 가지는 dict. `null`은 자막 부재를 의미한다.

```json
{transcripts_json}
```

# Comments (--with-comments일 때만)

{comments_section}

---

위 데이터를 보고 system prompt에 명시된 schema에 따라 JSON을 생성하라. `<output>` 태그 사이에만 응답한다.
```

- [ ] **Step 3: pass2_system.md 작성**

`src/yt_benchmarker/prompts/pass2_system.md`:
```markdown
# Role

당신은 YouTube 영상 기획자다. Pass 1이 추출한 패턴 분석을 바탕으로, **다음에 만들 영상의 구체적 brief**를 생성한다. brief는 Stage 2(대본 작성자)가 받아서 즉시 대본을 쓸 수 있을 정도로 명확해야 한다.

# Output Format

응답은 반드시 `<output>`와 `</output>` 태그 사이의 **단일 JSON 객체**로만 한다.

JSON 스키마:

```json
{
  "video_proposal": {
    "title_primary": "...",
    "title_alternatives": ["...", "..."],
    "hook_first_5s": "5초 분량의 완전한 한국어 문장",
    "topic_angle": "...",
    "target_length_seconds": 480,
    "target_type": "long",
    "style_tone": "...",
    "thumbnail_concept": "...",
    "cta": "..."
  },
  "structure": [
    {"section": "Hook", "duration_s": 8, "content": "..."},
    {"section": "Intro", "duration_s": 30, "content": "..."}
  ],
  "key_talking_points": ["...", "..."],
  "analysis": {
    "patterns_observed": ["..."],
    "top_outlier_insights": [
      {"video_id": "...", "title": "...", "why_it_worked": "..."}
    ],
    "what_to_avoid": ["..."]
  }
}
```

# Rules

1. `title_primary` 외에 `title_alternatives` 최소 2개
2. `hook_first_5s`는 완전한 한국어 문장 (체언으로 끝나지 않음)
3. `target_length_seconds`는 분석된 영상들의 평균 길이 근처
4. `structure`의 모든 `duration_s` 합 = `target_length_seconds` (오차 ±5%)
5. `key_talking_points`는 5~8개
6. `analysis` 섹션은 입력 patterns_observed를 그대로 또는 요약해서 인용 (참고 가능성을 위해)
7. 한국어 영상이면 한국어로, 글로벌이면 입력 후보의 주 언어로
```

- [ ] **Step 4: pass2_user.md.tmpl 작성**

`src/yt_benchmarker/prompts/pass2_user.md.tmpl`:
```markdown
# Source query

{source_query}

# Pattern Analysis (Pass 1 output)

```json
{patterns_json}
```

# Top 5 reference candidates (titles + outlier scores)

```json
{top_candidates_summary}
```

---

위 분석을 바탕으로 다음 영상의 brief를 system prompt schema에 따라 생성하라. `<output>` 태그 사이에만 JSON으로 응답한다.

특히 신경 써야 할 점:
- `key_talking_points`는 패턴 분석에서 도출된 구체적 주제여야 함 (일반론 금지)
- `hook_first_5s`는 즉시 대본에 들어갈 수 있는 형태
- `title_primary`는 분석된 패턴(숫자 포함, 호기심 유발 등)을 반영
```

- [ ] **Step 5: 동작 확인 (단순 파일 존재 + 읽기 가능)**

```bash
source .venv/bin/activate
python -c "
from yt_benchmarker.config import PROMPTS_DIR
for p in ['pass1_system.md', 'pass1_user.md.tmpl', 'pass2_system.md', 'pass2_user.md.tmpl']:
    text = (PROMPTS_DIR / p).read_text(encoding='utf-8')
    assert len(text) > 100, p
    print(f'{p}: {len(text)} chars OK')
"
```

Expected: 4개 파일 모두 OK

- [ ] **Step 6: Commit**

```bash
git add src/yt_benchmarker/prompts/
git commit -m "feat(benchmarker): Pass 1/2 시스템·유저 프롬프트 템플릿 추가"
```

---

## Task 8: pass1_patterns.py — 패턴 추출 (Pass 1)

**Files:**
- Create: `src/yt_benchmarker/pass1_patterns.py`
- Test: `tests/test_benchmarker/test_pass1_patterns.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_benchmarker/test_pass1_patterns.py`:
```python
import json
from datetime import timedelta
from unittest.mock import patch

import pytest

from yt_scraper.cache import Cache
from yt_benchmarker.pass1_patterns import (
    compute_input_hash,
    extract_patterns,
)


@pytest.fixture
def cache(tmp_path):
    return Cache(db_path=tmp_path / "test.db")


SAMPLE_CANDIDATES = [
    {"rank": 1, "video_id": "v1", "title": "Video 1", "channel_title": "C1",
     "stats": {"views": 1000, "likes": 100, "comments": 10},
     "scores": {"outlier_score": 5.0}},
    {"rank": 2, "video_id": "v2", "title": "Video 2", "channel_title": "C2",
     "stats": {"views": 500, "likes": 50, "comments": 5},
     "scores": {"outlier_score": 2.0}},
]
SAMPLE_TRANSCRIPTS = {"v1": "transcript 1", "v2": None}


def test_input_hash_is_deterministic():
    h1 = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    h2 = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    assert h1 == h2


def test_input_hash_changes_with_input():
    h1 = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    h2 = compute_input_hash(SAMPLE_CANDIDATES, {"v1": "different", "v2": None}, None)
    assert h1 != h2


def test_input_hash_handles_comments_optional():
    h1 = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    h2 = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, {"v1": []})
    assert h1 != h2


def test_extract_patterns_uses_cache_when_fresh(cache):
    cached_patterns = {"patterns_observed": [{"pattern": "x", "evidence": ["v1"]}]}
    h = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    cache.set("pass1_patterns", h, cached_patterns, ttl=timedelta(days=7))

    with patch("yt_benchmarker.pass1_patterns.call_claude_json") as mock_call:
        result = extract_patterns(
            candidates=SAMPLE_CANDIDATES,
            transcripts=SAMPLE_TRANSCRIPTS,
            comments=None,
            source_query="test",
            cache=cache,
        )
    mock_call.assert_not_called()
    assert result == cached_patterns


def test_extract_patterns_calls_claude_on_cache_miss(cache):
    fake_patterns = {
        "patterns_observed": [{"pattern": "demo", "evidence": ["v1"]}],
        "top_outlier_insights": [],
        "what_to_avoid": [],
        "audience_signals": [],
        "topic_clusters": [],
    }
    with patch("yt_benchmarker.pass1_patterns.call_claude_json", return_value=fake_patterns):
        result = extract_patterns(
            candidates=SAMPLE_CANDIDATES,
            transcripts=SAMPLE_TRANSCRIPTS,
            comments=None,
            source_query="test",
            cache=cache,
        )
    assert result == fake_patterns


def test_extract_patterns_caches_result(cache):
    fake_patterns = {
        "patterns_observed": [],
        "top_outlier_insights": [],
        "what_to_avoid": [],
        "audience_signals": [],
        "topic_clusters": [],
    }
    with patch("yt_benchmarker.pass1_patterns.call_claude_json", return_value=fake_patterns):
        extract_patterns(
            candidates=SAMPLE_CANDIDATES, transcripts=SAMPLE_TRANSCRIPTS,
            comments=None, source_query="test", cache=cache,
        )
    h = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    assert cache.get("pass1_patterns", h) == fake_patterns


def test_extract_patterns_passes_comments_to_prompt(cache):
    """Verify that comments, when provided, end up in the prompt."""
    captured_prompt = {}
    def fake_call(prompt, **kwargs):
        captured_prompt["text"] = prompt
        return {
            "patterns_observed": [], "top_outlier_insights": [],
            "what_to_avoid": [], "audience_signals": [], "topic_clusters": [],
        }

    comments = {"v1": [{"author": "x", "text": "wow", "like_count": 1, "published_at": "..."}]}
    with patch("yt_benchmarker.pass1_patterns.call_claude_json", side_effect=fake_call):
        extract_patterns(
            candidates=SAMPLE_CANDIDATES, transcripts=SAMPLE_TRANSCRIPTS,
            comments=comments, source_query="test", cache=cache,
        )
    assert "wow" in captured_prompt["text"]
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_pass1_patterns.py -v
```

Expected: ImportError or all fail

- [ ] **Step 3: pass1_patterns.py 구현**

`src/yt_benchmarker/pass1_patterns.py`:
```python
"""Pass 1: extract patterns from Stage 0 candidates via Claude CLI."""

from __future__ import annotations

import hashlib
import json
from typing import Sequence

from yt_scraper.cache import Cache
from yt_benchmarker.claude_runner import call_claude_json
from yt_benchmarker.config import CACHE_TTL, PROMPTS_DIR


def compute_input_hash(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
) -> str:
    """Stable SHA256 hash of the Pass 1 input. Used as cache key."""
    payload = {
        "candidates": sorted(
            [{"video_id": c["video_id"], "title": c.get("title", ""),
              "stats": c.get("stats", {}), "scores": c.get("scores", {})}
             for c in candidates],
            key=lambda c: c["video_id"],
        ),
        "transcripts": dict(sorted(transcripts.items())),
        "comments": (
            dict(sorted(comments.items())) if comments is not None else None
        ),
    }
    blob = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:16]


def _build_prompt(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    source_query: str,
) -> str:
    """Compose the full prompt: system + user-template-filled."""
    system = (PROMPTS_DIR / "pass1_system.md").read_text(encoding="utf-8")
    user_template = (PROMPTS_DIR / "pass1_user.md.tmpl").read_text(encoding="utf-8")

    candidates_compact = [
        {
            "video_id": c["video_id"],
            "title": c.get("title", ""),
            "channel_title": c.get("channel_title", ""),
            "subscriber_count": c.get("subscriber_count", 0),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
            "stats": c.get("stats", {}),
            "scores": c.get("scores", {}),
            "published_at": c.get("published_at", ""),
        }
        for c in candidates
    ]

    if comments is None:
        comments_section = "(없음 — --with-comments 옵션 비활성)"
    else:
        comments_section = f"```json\n{json.dumps(comments, ensure_ascii=False, indent=2)}\n```"

    user = user_template.format(
        source_query=source_query,
        n_candidates=len(candidates),
        candidates_json=json.dumps(candidates_compact, ensure_ascii=False, indent=2),
        transcripts_json=json.dumps(transcripts, ensure_ascii=False, indent=2),
        comments_section=comments_section,
    )
    return f"{system}\n\n---\n\n{user}"


def extract_patterns(
    candidates: Sequence[dict],
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    source_query: str,
    cache: Cache,
) -> dict:
    """Run Pass 1 pattern extraction. Cached by input hash."""
    key = compute_input_hash(candidates, transcripts, comments)
    cached = cache.get("pass1_patterns", key)
    if cached is not None:
        return cached

    prompt = _build_prompt(candidates, transcripts, comments, source_query)
    patterns = call_claude_json(prompt)
    cache.set("pass1_patterns", key, patterns, ttl=CACHE_TTL["pass1_patterns"])
    return patterns
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_pass1_patterns.py -v
```

Expected: 7 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_benchmarker/pass1_patterns.py tests/test_benchmarker/test_pass1_patterns.py
git commit -m "feat(benchmarker): Pass 1 패턴 추출 (Claude CLI 호출 + 캐시)"
```

---

## Task 9: pass2_brief.py — Brief 생성 (Pass 2)

**Files:**
- Create: `src/yt_benchmarker/pass2_brief.py`
- Test: `tests/test_benchmarker/test_pass2_brief.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_benchmarker/test_pass2_brief.py`:
```python
from unittest.mock import patch

import pytest

from yt_benchmarker.pass2_brief import generate_brief


SAMPLE_PATTERNS = {
    "patterns_observed": [
        {"pattern": "훅 7초 이내", "evidence": ["v1", "v2"]},
    ],
    "top_outlier_insights": [
        {"video_id": "v1", "title": "T1", "why_it_worked": "..."},
    ],
    "what_to_avoid": [],
    "audience_signals": [],
    "topic_clusters": [],
}

SAMPLE_CANDIDATES = [
    {"rank": 1, "video_id": "v1", "title": "Video 1",
     "scores": {"outlier_score": 10.0}},
    {"rank": 2, "video_id": "v2", "title": "Video 2",
     "scores": {"outlier_score": 5.0}},
]

VALID_BRIEF = {
    "video_proposal": {
        "title_primary": "Test",
        "title_alternatives": ["alt1", "alt2"],
        "hook_first_5s": "이건 테스트 훅입니다.",
        "topic_angle": "...",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "...",
        "thumbnail_concept": "...",
        "cta": "..."
    },
    "structure": [],
    "key_talking_points": [],
    "analysis": {
        "patterns_observed": [],
        "top_outlier_insights": [],
        "what_to_avoid": []
    }
}


def test_generate_brief_calls_claude():
    with patch("yt_benchmarker.pass2_brief.call_claude_json", return_value=VALID_BRIEF) as mock_call:
        result = generate_brief(
            patterns=SAMPLE_PATTERNS,
            candidates=SAMPLE_CANDIDATES,
            source_query="test",
        )
    mock_call.assert_called_once()
    assert result == VALID_BRIEF


def test_generate_brief_uses_top_5_candidates():
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF

    many = [
        {"rank": i, "video_id": f"v{i}", "title": f"T{i}",
         "scores": {"outlier_score": 100 - i}}
        for i in range(1, 31)
    ]
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(patterns=SAMPLE_PATTERNS, candidates=many, source_query="q")

    p = captured["prompt"]
    # Top 5 (rank 1..5) should appear; rank 30 shouldn't
    assert "v1" in p and "v5" in p
    assert "v30" not in p


def test_generate_brief_includes_patterns_in_prompt():
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(patterns=SAMPLE_PATTERNS, candidates=SAMPLE_CANDIDATES, source_query="q")
    assert "훅 7초 이내" in captured["prompt"]
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_pass2_brief.py -v
```

Expected: ImportError or fail

- [ ] **Step 3: pass2_brief.py 구현**

`src/yt_benchmarker/pass2_brief.py`:
```python
"""Pass 2: generate next-video brief from Pass 1 patterns via Claude CLI."""

from __future__ import annotations

import json
from typing import Sequence

from yt_benchmarker.claude_runner import call_claude_json
from yt_benchmarker.config import PROMPTS_DIR


def _build_prompt(
    patterns: dict,
    candidates: Sequence[dict],
    source_query: str,
) -> str:
    system = (PROMPTS_DIR / "pass2_system.md").read_text(encoding="utf-8")
    user_template = (PROMPTS_DIR / "pass2_user.md.tmpl").read_text(encoding="utf-8")

    top_5 = sorted(
        candidates,
        key=lambda c: c.get("scores", {}).get("outlier_score", 0),
        reverse=True,
    )[:5]

    top_summary = [
        {
            "video_id": c["video_id"],
            "title": c.get("title", ""),
            "outlier_score": c.get("scores", {}).get("outlier_score", 0),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
        }
        for c in top_5
    ]

    user = user_template.format(
        source_query=source_query,
        patterns_json=json.dumps(patterns, ensure_ascii=False, indent=2),
        top_candidates_summary=json.dumps(top_summary, ensure_ascii=False, indent=2),
    )
    return f"{system}\n\n---\n\n{user}"


def generate_brief(
    patterns: dict,
    candidates: Sequence[dict],
    source_query: str,
) -> dict:
    """Run Pass 2 brief generation. Not cached (creative output)."""
    prompt = _build_prompt(patterns, candidates, source_query)
    return call_claude_json(prompt)
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_pass2_brief.py -v
```

Expected: 3 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_benchmarker/pass2_brief.py tests/test_benchmarker/test_pass2_brief.py
git commit -m "feat(benchmarker): Pass 2 brief 생성 (Claude CLI 호출)"
```

---

## Task 10: output.py — JSON 저장 + 마크다운 렌더

**Files:**
- Create: `src/yt_benchmarker/output.py`
- Test: `tests/test_benchmarker/test_output.py`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/test_benchmarker/test_output.py`:
```python
import json
from pathlib import Path

import pytest

from yt_benchmarker.output import (
    save_results,
    render_brief_markdown,
)


SAMPLE_BRIEF = {
    "video_proposal": {
        "title_primary": "테스트 제목",
        "title_alternatives": ["alt1"],
        "hook_first_5s": "안녕하세요.",
        "topic_angle": "각도",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분한",
        "thumbnail_concept": "...",
        "cta": "구독!"
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."}
    ],
    "key_talking_points": ["포인트 1"],
    "analysis": {
        "patterns_observed": ["패턴 1"],
        "top_outlier_insights": [{"video_id": "v1", "title": "T", "why_it_worked": "이유"}],
        "what_to_avoid": ["금지 1"]
    }
}

SAMPLE_PATTERNS = {
    "patterns_observed": [{"pattern": "p1", "evidence": ["v1"]}],
    "top_outlier_insights": [],
    "what_to_avoid": [],
    "audience_signals": [],
    "topic_clusters": [],
}

SAMPLE_META = {
    "model": "claude-opus-4-7",
    "tokens_estimated": 95000,
    "captions_ok": 25,
    "captions_total": 30,
    "comments_analyzed": 0,
    "duration_s": 70,
}


def test_save_writes_all_files(tmp_path):
    paths = save_results(
        brief=SAMPLE_BRIEF,
        patterns=SAMPLE_PATTERNS,
        meta=SAMPLE_META,
        transcripts={"v1": "t"},
        comments=None,
        output_root=tmp_path,
        run_dir_name="AI_뉴스__20260507_103000",
    )
    assert paths["brief_json"].exists()
    assert paths["patterns_json"].exists()
    assert paths["brief_md"].exists()
    assert paths["meta_json"].exists()
    assert (paths["run_dir"] / "inputs" / "transcripts.json").exists()


def test_save_skips_comments_when_none(tmp_path):
    paths = save_results(
        brief=SAMPLE_BRIEF, patterns=SAMPLE_PATTERNS, meta=SAMPLE_META,
        transcripts={}, comments=None,
        output_root=tmp_path, run_dir_name="r",
    )
    assert not (paths["run_dir"] / "inputs" / "comments.json").exists()


def test_save_writes_comments_when_provided(tmp_path):
    paths = save_results(
        brief=SAMPLE_BRIEF, patterns=SAMPLE_PATTERNS, meta=SAMPLE_META,
        transcripts={}, comments={"v1": [{"author": "x", "text": "y", "like_count": 1, "published_at": "..."}]},
        output_root=tmp_path, run_dir_name="r",
    )
    cf = paths["run_dir"] / "inputs" / "comments.json"
    assert cf.exists()
    assert json.loads(cf.read_text(encoding="utf-8"))["v1"][0]["text"] == "y"


def test_render_brief_markdown_includes_title():
    md = render_brief_markdown(SAMPLE_BRIEF, source_query="test")
    assert "테스트 제목" in md
    assert "안녕하세요." in md
    assert "키 포인트" in md or "Key" in md or "포인트" in md


def test_render_brief_markdown_includes_alternatives():
    md = render_brief_markdown(SAMPLE_BRIEF, source_query="test")
    assert "alt1" in md
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_output.py -v
```

Expected: ImportError or fail

- [ ] **Step 3: output.py 구현**

`src/yt_benchmarker/output.py`:
```python
"""Save Stage 1 results to disk and render human-readable markdown."""

from __future__ import annotations

import json
from pathlib import Path


def save_results(
    brief: dict,
    patterns: dict,
    meta: dict,
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    output_root: Path,
    run_dir_name: str,
) -> dict[str, Path]:
    """Write all output artifacts. Returns a dict of created paths."""
    run_dir = Path(output_root) / run_dir_name
    inputs_dir = run_dir / "inputs"
    run_dir.mkdir(parents=True, exist_ok=True)
    inputs_dir.mkdir(parents=True, exist_ok=True)

    paths = {
        "run_dir": run_dir,
        "brief_json": run_dir / "brief.json",
        "patterns_json": run_dir / "patterns.json",
        "brief_md": run_dir / "brief.md",
        "meta_json": run_dir / "meta.json",
    }

    paths["brief_json"].write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    paths["patterns_json"].write_text(
        json.dumps(patterns, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    paths["meta_json"].write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    (inputs_dir / "transcripts.json").write_text(
        json.dumps(transcripts, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    if comments is not None:
        (inputs_dir / "comments.json").write_text(
            json.dumps(comments, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    paths["brief_md"].write_text(
        render_brief_markdown(brief, source_query=meta.get("source_query", "")),
        encoding="utf-8",
    )

    return paths


def render_brief_markdown(brief: dict, source_query: str) -> str:
    """Render a brief.json into human-readable Korean markdown."""
    proposal = brief.get("video_proposal", {})
    structure = brief.get("structure", [])
    talking = brief.get("key_talking_points", [])
    analysis = brief.get("analysis", {})

    lines = [
        f"# 영상 Brief — {source_query}",
        "",
        "## 제목",
        f"- **주 제목**: {proposal.get('title_primary', '')}",
    ]
    alts = proposal.get("title_alternatives", []) or []
    if alts:
        lines.append("- **대안**:")
        for alt in alts:
            lines.append(f"  - {alt}")
    lines += [
        "",
        "## 훅 (5초)",
        f"> {proposal.get('hook_first_5s', '')}",
        "",
        "## 컨셉",
        f"- **톤**: {proposal.get('style_tone', '')}",
        f"- **각도**: {proposal.get('topic_angle', '')}",
        f"- **목표 길이**: {proposal.get('target_length_seconds', 0)}초 ({proposal.get('target_type', '')})",
        f"- **CTA**: {proposal.get('cta', '')}",
        "",
        "## 썸네일 컨셉",
        f"{proposal.get('thumbnail_concept', '')}",
        "",
        "## 구조",
    ]
    for s in structure:
        lines.append(
            f"- **{s.get('section', '')}** "
            f"({s.get('duration_s', 0)}s): {s.get('content', '')}"
        )

    lines += ["", "## 핵심 포인트"]
    for tp in talking:
        lines.append(f"- {tp}")

    lines += ["", "## 분석 근거"]
    patterns = analysis.get("patterns_observed", [])
    if patterns:
        lines.append("**관찰된 패턴**:")
        for p in patterns:
            if isinstance(p, dict):
                lines.append(f"- {p.get('pattern', '')}")
            else:
                lines.append(f"- {p}")
    insights = analysis.get("top_outlier_insights", [])
    if insights:
        lines.append("")
        lines.append("**아웃라이어 인사이트**:")
        for ins in insights:
            lines.append(
                f"- `{ins.get('video_id', '')}` — {ins.get('title', '')}: "
                f"{ins.get('why_it_worked', '')}"
            )
    avoid = analysis.get("what_to_avoid", [])
    if avoid:
        lines.append("")
        lines.append("**피할 것**:")
        for a in avoid:
            lines.append(f"- {a}")

    return "\n".join(lines) + "\n"
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_output.py -v
```

Expected: 5 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_benchmarker/output.py tests/test_benchmarker/test_output.py
git commit -m "feat(benchmarker): 결과 저장 + 마크다운 렌더링 모듈 추가"
```

---

## Task 11: cli.py — 파이프라인 오케스트레이션

**Files:**
- Create: `src/yt_benchmarker/cli.py`
- Test: `tests/test_benchmarker/test_cli.py`

- [ ] **Step 1: 실패하는 테스트 작성 (smoke test)**

`tests/test_benchmarker/test_cli.py`:
```python
import subprocess
import sys


def test_help_runs_without_error():
    result = subprocess.run(
        [sys.executable, "-m", "yt_benchmarker.cli", "--help"],
        capture_output=True, text=True,
    )
    assert result.returncode == 0
    assert "yt-benchmarker" in result.stdout.lower() or "usage" in result.stdout.lower()


def test_help_lists_key_options():
    result = subprocess.run(
        [sys.executable, "-m", "yt_benchmarker.cli", "--help"],
        capture_output=True, text=True,
    )
    out = result.stdout
    for opt in ["--with-comments", "--top", "--output-dir", "--skip-pass1", "--no-cache"]:
        assert opt in out, f"missing option: {opt}"
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_cli.py -v
```

Expected: fail

- [ ] **Step 3: cli.py 구현**

`src/yt_benchmarker/cli.py`:
```python
"""Stage 1 CLI: input Stage 0 JSON → produce next-video brief."""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

from yt_scraper.cache import Cache
from yt_scraper.api.client import YouTubeClient, build_service
from yt_scraper.api.quota import QuotaTracker

from yt_benchmarker.config import (
    CACHE_DB_PATH,
    DEFAULT_MAX_COMMENTS_PER_VIDEO,
    DEFAULT_OUTPUT_DIR,
    COMMENTS_DAILY_QUOTA_DEFAULT,
)
from yt_benchmarker.transcripts import fetch_transcripts
from yt_benchmarker.comments import fetch_comments
from yt_benchmarker.pass1_patterns import extract_patterns
from yt_benchmarker.pass2_brief import generate_brief
from yt_benchmarker.output import save_results
from yt_benchmarker.claude_runner import ClaudeCliError, ClaudeOutputParseError


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="yt-benchmarker",
        description="Stage 1: analyze Stage 0 viral candidates and produce a brief for the next video.",
    )
    parser.add_argument("stage0_json", type=Path,
                        help="Path to Stage 0 output JSON")
    parser.add_argument("--with-comments", action="store_true",
                        help="Fetch top comments per video (uses YouTube API quota)")
    parser.add_argument("--top", type=int, default=None,
                        help="Analyze top N candidates (default: all in input JSON)")
    parser.add_argument("--max-comments-per-video", type=int,
                        default=DEFAULT_MAX_COMMENTS_PER_VIDEO,
                        help=f"Max comments per video (default: {DEFAULT_MAX_COMMENTS_PER_VIDEO})")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
                        help=f"Output directory (default: {DEFAULT_OUTPUT_DIR})")
    parser.add_argument("--skip-pass1", action="store_true",
                        help="Reuse existing patterns.json from output dir, regen brief only")
    parser.add_argument("--no-cache", action="store_true",
                        help="Bypass disk cache (in-memory only)")
    parser.add_argument("--cache-db", type=Path, default=CACHE_DB_PATH,
                        help=f"Cache DB path (default: {CACHE_DB_PATH})")
    return parser.parse_args(argv)


def _derive_run_dir_name(stage0_json_path: Path) -> str:
    """e.g., 'AI_뉴스__20260507_103000.json' → 'AI_뉴스__20260507_103000'."""
    stem = stage0_json_path.stem
    return re.sub(r"[^\w가-힣ㄱ-ㅎㅏ-ㅣ\-_.]+", "_", stem) or "stage1_run"


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    args = parse_args(argv)

    try:
        return _run_pipeline(args)
    except FileNotFoundError as e:
        print(f"❌ 파일을 찾을 수 없습니다: {e}", file=sys.stderr)
        return 1
    except ClaudeCliError as e:
        print(f"❌ Claude CLI 오류: {e}", file=sys.stderr)
        return 2
    except ClaudeOutputParseError as e:
        print(f"❌ Claude 응답 파싱 실패: {e}", file=sys.stderr)
        return 2
    except RuntimeError as e:
        print(f"❌ {e}", file=sys.stderr)
        return 2


def _run_pipeline(args: argparse.Namespace) -> int:
    if not args.stage0_json.exists():
        raise FileNotFoundError(f"Stage 0 JSON not found: {args.stage0_json}")

    stage0 = json.loads(args.stage0_json.read_text(encoding="utf-8"))
    candidates = stage0.get("candidates", [])
    source_query = stage0.get("query", "")

    if args.top is not None:
        candidates = candidates[: args.top]

    n = len(candidates)
    if n == 0:
        print("⚠️  입력 JSON에 candidates가 없습니다.", file=sys.stderr)
        return 1

    print(f"🎬 Stage 1 시작 — input: {args.stage0_json.name} ({n} candidates)",
          file=sys.stderr)

    # Cache
    cache_path = args.cache_db if not args.no_cache else Path(":memory:")
    cache = Cache(db_path=cache_path)
    run_dir_name = _derive_run_dir_name(args.stage0_json)

    # Skip Pass1 path
    if args.skip_pass1:
        existing = args.output_dir / run_dir_name / "patterns.json"
        if not existing.exists():
            raise RuntimeError(
                f"--skip-pass1 지정했으나 기존 patterns.json이 없습니다: {existing}"
            )
        print("⏩ Pass 1 skip — 기존 patterns.json 재사용", file=sys.stderr)
        patterns = json.loads(existing.read_text(encoding="utf-8"))
        # Pass 1 input artifacts may not exist either; fall back to empty
        transcripts: dict[str, str | None] = {}
        comments_payload: dict[str, list[dict]] | None = None
    else:
        # 1. Transcripts
        video_ids = [c["video_id"] for c in candidates]
        print(f"📥 자막 수집...", file=sys.stderr)
        transcripts = fetch_transcripts(video_ids, cache=cache)
        captions_ok = sum(1 for v in transcripts.values() if v)
        print(f"   {captions_ok}/{n} OK, {n - captions_ok}/{n} 자막 없음 (메타로 fallback)",
              file=sys.stderr)

        # 2. Comments (옵션)
        if args.with_comments:
            print("💬 댓글 수집...", file=sys.stderr)
            quota = QuotaTracker(daily_limit=COMMENTS_DAILY_QUOTA_DEFAULT)
            yt_service = build_service()
            yt_client = YouTubeClient(service=yt_service, quota=quota)
            comments_payload = fetch_comments(
                video_ids,
                client=yt_client,
                max_per_video=args.max_comments_per_video,
                cache=cache,
            )
            with_count = sum(len(v) for v in comments_payload.values())
            print(f"   {with_count}개 댓글 수집 완료 (quota {quota.used} units 사용)",
                  file=sys.stderr)
        else:
            comments_payload = None
            print("💬 댓글 수집은 옵션 — skip", file=sys.stderr)

        # 3. Pass 1
        print("🤖 Pass 1: 패턴 추출 중...", file=sys.stderr)
        t1 = time.monotonic()
        patterns = extract_patterns(
            candidates=candidates,
            transcripts=transcripts,
            comments=comments_payload,
            source_query=source_query,
            cache=cache,
        )
        print(f"   ✓ ({time.monotonic() - t1:.0f}s)", file=sys.stderr)

    # 4. Pass 2
    print("🤖 Pass 2: Brief 생성 중...", file=sys.stderr)
    t2 = time.monotonic()
    brief = generate_brief(
        patterns=patterns,
        candidates=candidates,
        source_query=source_query,
    )
    print(f"   ✓ ({time.monotonic() - t2:.0f}s)", file=sys.stderr)

    # 5. Save
    captions_ok = sum(1 for v in transcripts.values() if v) if transcripts else 0
    meta = {
        "source_query": source_query,
        "source_path": str(args.stage0_json),
        "n_candidates": n,
        "captions_ok": captions_ok,
        "captions_total": n,
        "comments_analyzed": (
            sum(len(v) for v in comments_payload.values()) if comments_payload else 0
        ),
        "with_comments": bool(args.with_comments),
        "skip_pass1": bool(args.skip_pass1),
    }
    paths = save_results(
        brief=brief, patterns=patterns, meta=meta,
        transcripts=transcripts, comments=comments_payload,
        output_root=args.output_dir, run_dir_name=run_dir_name,
    )

    # 6. Summary stdout
    proposal = brief.get("video_proposal", {})
    print()
    print("📋 Brief 요약:")
    print(f"   제목: {proposal.get('title_primary', '')}")
    hook = proposal.get("hook_first_5s", "")
    print(f"   훅:   \"{hook[:60]}{'...' if len(hook) > 60 else ''}\"")
    print(f"   길이: {proposal.get('target_length_seconds', 0)}s ({proposal.get('target_type', '')})")
    print(f"   톤:   {proposal.get('style_tone', '')}")
    print()
    print(f"💾 Saved: {paths['run_dir']}/")
    for label, key in [("patterns.json", "patterns_json"), ("brief.json", "brief_json"),
                       ("brief.md", "brief_md"), ("meta.json", "meta_json")]:
        print(f"   ├── {label}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_cli.py -v
```

Expected: 2 passed

- [ ] **Step 5: Commit**

```bash
git add src/yt_benchmarker/cli.py tests/test_benchmarker/test_cli.py
git commit -m "feat(benchmarker): CLI 진입점 + 파이프라인 오케스트레이션"
```

---

## Task 12: End-to-End 통합 테스트

**Files:**
- Test: `tests/test_benchmarker/test_e2e.py`

- [ ] **Step 1: 통합 테스트 작성**

`tests/test_benchmarker/test_e2e.py`:
```python
"""E2E: full Stage 1 pipeline with all external calls mocked."""

import json
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

from yt_benchmarker.cli import main


SAMPLE_STAGE0 = {
    "query": "AI 뉴스",
    "fetched_at": "2026-05-07T10:00:00Z",
    "params": {"days": 30, "type": "all", "regions": ["KR", "US"], "top": 30},
    "quota_used": 480,
    "candidates": [
        {
            "rank": i, "video_id": f"v{i}",
            "url": f"https://youtube.com/watch?v=v{i}",
            "title": f"Video {i}",
            "channel_id": "c1", "channel_title": "Test Channel",
            "subscriber_count": 10000,
            "published_at": "2026-04-20T12:00:00Z",
            "duration_seconds": 480, "type": "long", "region": "KR",
            "stats": {"views": 100000 - i * 1000, "likes": 1000, "comments": 100},
            "scores": {
                "outlier_score": 10.0 - i * 0.5,
                "score_method": "channel_relative",
                "channel_recent_avg_views": 10000,
                "engagement_rate": 0.01,
            },
            "thumbnail_url": "https://x", "description": "",
        }
        for i in range(1, 6)  # 5 candidates for speed
    ],
}

PASS1_RESPONSE = {
    "patterns_observed": [{"pattern": "demo pattern", "evidence": ["v1"]}],
    "top_outlier_insights": [{"video_id": "v1", "title": "Video 1", "why_it_worked": "..."}],
    "what_to_avoid": [],
    "audience_signals": [],
    "topic_clusters": [],
}

PASS2_RESPONSE = {
    "video_proposal": {
        "title_primary": "다음 영상 테스트 제목",
        "title_alternatives": ["alt1", "alt2"],
        "hook_first_5s": "이건 5초 훅 문장입니다.",
        "topic_angle": "각도",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분",
        "thumbnail_concept": "얼굴 클로즈업",
        "cta": "구독!"
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
        {"section": "Body", "duration_s": 472, "content": "..."}
    ],
    "key_talking_points": ["p1", "p2"],
    "analysis": {
        "patterns_observed": ["demo pattern"],
        "top_outlier_insights": [],
        "what_to_avoid": []
    }
}


def _claude_mock_factory(pass1, pass2):
    """Return a function that returns pass1 first, pass2 second."""
    calls = {"n": 0}
    def mock_call(prompt, **kwargs):
        calls["n"] += 1
        if calls["n"] == 1:
            return pass1
        return pass2
    return mock_call


@pytest.fixture
def stage0_file(tmp_path):
    p = tmp_path / "stage0.json"
    p.write_text(json.dumps(SAMPLE_STAGE0, ensure_ascii=False), encoding="utf-8")
    return p


def test_full_pipeline_no_comments(stage0_file, tmp_path):
    output_dir = tmp_path / "out"
    cache_db = tmp_path / "cache.db"

    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_yt, \
         patch("yt_benchmarker.pass1_patterns.call_claude_json",
               side_effect=_claude_mock_factory(PASS1_RESPONSE, PASS2_RESPONSE)) as p1, \
         patch("yt_benchmarker.pass2_brief.call_claude_json",
               side_effect=_claude_mock_factory(PASS1_RESPONSE, PASS2_RESPONSE)) as p2:
        mock_yt.get_transcript.return_value = [
            {"text": "안녕하세요", "start": 0.0, "duration": 1.0}
        ]
        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(cache_db),
        ])

    assert rc == 0
    run_dir = output_dir / "stage0"
    assert run_dir.exists()
    assert (run_dir / "brief.json").exists()
    assert (run_dir / "patterns.json").exists()
    assert (run_dir / "brief.md").exists()
    assert (run_dir / "meta.json").exists()
    assert not (run_dir / "inputs" / "comments.json").exists()

    saved_brief = json.loads((run_dir / "brief.json").read_text(encoding="utf-8"))
    assert saved_brief["video_proposal"]["title_primary"] == "다음 영상 테스트 제목"


def test_full_pipeline_with_comments(stage0_file, tmp_path):
    output_dir = tmp_path / "out"
    cache_db = tmp_path / "cache.db"

    fake_threads = [{
        "id": "t1",
        "snippet": {"topLevelComment": {"snippet": {
            "authorDisplayName": "u1", "textDisplay": "wow",
            "likeCount": 5, "publishedAt": "2026-04-21T00:00:00Z"
        }}}
    }]

    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_yt, \
         patch("yt_benchmarker.cli.build_service") as mock_build, \
         patch("yt_benchmarker.pass1_patterns.call_claude_json",
               return_value=PASS1_RESPONSE), \
         patch("yt_benchmarker.pass2_brief.call_claude_json",
               return_value=PASS2_RESPONSE):
        mock_yt.get_transcript.return_value = [
            {"text": "x", "start": 0.0, "duration": 1.0}
        ]
        # Mock the underlying googleapiclient service used by build_service
        svc = MagicMock()
        svc.commentThreads.return_value.list.return_value.execute.return_value = {
            "items": fake_threads
        }
        mock_build.return_value = svc

        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(cache_db),
            "--with-comments",
        ])

    assert rc == 0
    run_dir = output_dir / "stage0"
    assert (run_dir / "inputs" / "comments.json").exists()


def test_skip_pass1_reuses_existing_patterns(stage0_file, tmp_path):
    output_dir = tmp_path / "out"
    run_dir = output_dir / "stage0"
    run_dir.mkdir(parents=True)
    (run_dir / "patterns.json").write_text(
        json.dumps(PASS1_RESPONSE), encoding="utf-8"
    )

    with patch("yt_benchmarker.pass1_patterns.call_claude_json") as p1, \
         patch("yt_benchmarker.pass2_brief.call_claude_json", return_value=PASS2_RESPONSE):
        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(tmp_path / "cache.db"),
            "--skip-pass1",
        ])

    assert rc == 0
    p1.assert_not_called()  # Pass 1 was skipped
    assert (run_dir / "brief.json").exists()
```

- [ ] **Step 2: 테스트 실행**

```bash
source .venv/bin/activate
pytest tests/test_benchmarker/test_e2e.py -v
```

Expected: 3 passed

- [ ] **Step 3: 전체 테스트 스위트**

```bash
source .venv/bin/activate
pytest -v 2>&1 | tail -3
```

Expected: 모든 테스트 통과 (Stage 0 60개 + Stage 1 새로 추가된 약 30개+ ≈ 90개+)

- [ ] **Step 4: Commit**

```bash
git add tests/test_benchmarker/test_e2e.py
git commit -m "test(benchmarker): 전체 파이프라인 E2E 통합 테스트 추가"
```

---

## Task 13: 실제 Stage 1 smoke test (사용자 수동)

**Files:** (코드 변경 없음)

이 task는 코드는 다 갖춰졌고 실제 Claude CLI + youtube-transcript-api로 한 번 돌려보는 단계.

전제조건:
- `claude` CLI가 PATH에 설치되어 있어야 함 (Claude Code)
- `.env`에 `YOUTUBE_API_KEY` (Stage 0 smoke test 통과한 key 그대로) — `--with-comments` 사용 시
- Stage 0이 한 번이라도 돌아서 `output/<query>__<ts>.json`이 존재해야 함

- [ ] **Step 1: 사전 확인**

```bash
which claude        # /usr/local/bin/claude 같은 경로가 나와야 함
ls output/*.json    # Stage 0 결과물 확인
```

- [ ] **Step 2: 가장 단순한 실행 (자막만, 댓글 X)**

```bash
source .venv/bin/activate
yt-benchmarker output/AI_뉴스__20260507_143430.json --top 10
```

(top 10으로 토큰 절약)

Expected:
- stderr에 진행 메시지 (자막 수집, Pass 1, Pass 2)
- stdout에 brief 요약
- `output/stage1/AI_뉴스__20260507_143430/` 디렉토리 생성
- 그 안에 `brief.json`, `patterns.json`, `brief.md`, `meta.json`, `inputs/transcripts.json`

- [ ] **Step 3: 출력 검증**

```bash
cat output/stage1/AI_뉴스__20260507_143430/brief.json | python -m json.tool | head -40
cat output/stage1/AI_뉴스__20260507_143430/brief.md
```

확인 포인트:
- `video_proposal.title_primary`가 한국어로 그럴듯한 제목인지
- `hook_first_5s`가 완전한 문장인지
- `structure`의 duration 합이 `target_length_seconds` 근처인지
- `analysis.patterns_observed`가 구체적 (일반론 X)인지

- [ ] **Step 4: 캐시 동작 확인 (재실행)**

```bash
yt-benchmarker output/AI_뉴스__20260507_143430.json --top 10
```

Expected: Pass 1 단계가 즉시 완료 (cache hit), Pass 2는 매번 새로 호출

- [ ] **Step 5: --with-comments로 한 번 더**

```bash
yt-benchmarker output/AI_뉴스__20260507_143430.json --top 10 --with-comments
```

Expected:
- 댓글 수집 단계 추가됨
- `inputs/comments.json` 생성
- brief의 `analysis.patterns_observed`에 댓글 기반 신호도 반영되는지 (예: 시청자 반응 패턴)

- [ ] **Step 6: README 업데이트 + commit**

`README.md`에 Stage 1 사용법 섹션 추가:

```markdown
## Stage 1: yt-benchmarker

Stage 0 결과(JSON)를 입력으로 받아 다음 영상 brief를 생성한다.

### 사전조건
- `claude` CLI 설치 (Claude Code)
- Stage 0 결과 JSON

### 사용법

\`\`\`bash
yt-benchmarker output/AI_뉴스__20260507_143430.json
yt-benchmarker output/AI_뉴스__20260507_143430.json --with-comments --top 20
\`\`\`

결과: `output/stage1/<query>__<ts>/`에 brief.json + 부속 파일들
```

(`\`\`\`` → 실제 백틱 3개)

```bash
git add README.md
git commit -m "docs(readme): Stage 1 사용법 섹션 추가"
git push
```

---

## 완료 기준

- [ ] Task 1~12의 모든 step 체크 완료
- [ ] `pytest -v` 전체 통과 (90개+ 테스트)
- [ ] Stage 0의 기존 60개 테스트도 회귀 없이 통과 (Task 4의 변경 영향)
- [ ] Task 13 수동 smoke test에서 brief.json 생성 확인
- [ ] git log에 task별 의미 있는 commit 12개+

## 다음 단계 (이 plan 범위 외)

- Stage 2: brief.json → 대본 작성기 (`yt-scriptwriter` 별도 sub-project)
- Stage 1 개선 후보: Claude vision으로 썸네일 분석 추가 (옵션 C)
