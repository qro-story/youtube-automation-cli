from datetime import timedelta
from unittest.mock import patch

import pytest

from yt_scraper.cache import Cache
from yt_benchmarker.transcripts import fetch_transcripts, normalize_transcript


class FakeFetchedTranscript(list):
    def to_raw_data(self):
        return list(self)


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
        mock_api.return_value.fetch.return_value = FakeFetchedTranscript(fake_segments)
        result = fetch_transcripts(["v1"], cache=cache)
    mock_api.return_value.fetch.assert_called_once()
    assert result["v1"] == "hello world"


def test_fetch_caches_result(cache):
    fake_segments = [{"text": "x", "start": 0.0, "duration": 1.0}]
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.return_value.fetch.return_value = FakeFetchedTranscript(fake_segments)
        fetch_transcripts(["v1"], cache=cache)
    cached = cache.get("transcript", "v1")
    assert cached == "x"


def test_fetch_returns_none_when_transcript_disabled(cache):
    from youtube_transcript_api._errors import TranscriptsDisabled
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.return_value.fetch.side_effect = TranscriptsDisabled("v1")
        result = fetch_transcripts(["v1"], cache=cache)
    assert result == {"v1": None}
    # Sentinel check: subsequent calls don't re-fetch
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api2:
        result2 = fetch_transcripts(["v1"], cache=cache)
        mock_api2.return_value.fetch.assert_not_called()
    assert result2 == {"v1": None}


def test_fetch_returns_none_when_no_transcript_found(cache):
    from youtube_transcript_api._errors import NoTranscriptFound
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.return_value.fetch.side_effect = NoTranscriptFound("v1", ["ko"], None)
        result = fetch_transcripts(["v1"], cache=cache)
    assert result == {"v1": None}


def test_fetch_handles_mixed_videos(cache):
    cache.set("transcript", "cached_vid", "from cache", ttl=timedelta(days=30))

    fake_segments = [{"text": "from api", "start": 0.0, "duration": 1.0}]
    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_api:
        mock_api.return_value.fetch.return_value = FakeFetchedTranscript(fake_segments)
        result = fetch_transcripts(["cached_vid", "fresh_vid"], cache=cache)

    assert result["cached_vid"] == "from cache"
    assert result["fresh_vid"] == "from api"
    assert mock_api.return_value.fetch.call_count == 1
