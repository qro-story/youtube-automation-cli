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
