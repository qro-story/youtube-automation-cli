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
