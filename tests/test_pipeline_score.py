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


# ---- _prefetch_channel_metadata / batching ----

def test_score_batches_channel_metadata_calls(fake_client, cache):
    """3 candidates from 3 distinct channels → exactly 1 call to client.channels."""
    def make_channel_item(cid):
        return {
            "id": cid,
            "snippet": {"title": f"Channel {cid}"},
            "statistics": {"subscriberCount": "10000"},
            "contentDetails": {"relatedPlaylists": {"uploads": f"UU_{cid}"}},
        }

    fake_client.channels.return_value = [
        make_channel_item("c1"),
        make_channel_item("c2"),
        make_channel_item("c3"),
    ]
    # Pre-seed the channel_recent_avg cache so compute_channel_avg_views doesn't
    # trigger additional channels() calls inside the scoring loop.
    for cid in ("c1", "c2", "c3"):
        cache.set("channel_recent_avg", cid, {"avg_views": 100_000}, ttl=timedelta(days=3))

    candidates = [
        {
            "video_id": f"v{i}",
            "channel_id": f"c{i}",
            "stats": {"views": 500_000, "likes": 1000, "comments": 50},
            "duration_seconds": 300,
            "published_at": "2026-04-20T12:00:00Z",
        }
        for i in range(1, 4)
    ]

    score_candidates(fake_client, cache, candidates)

    # All 3 channel IDs were fetched in a single batch call
    assert fake_client.channels.call_count == 1
    called_ids = set(fake_client.channels.call_args[0][0])
    assert called_ids == {"c1", "c2", "c3"}


def test_score_skips_prefetch_when_all_cached(fake_client, cache):
    """If all channel metadata is already cached, client.channels is never called."""
    for cid in ("c1", "c2"):
        cache.set("channel_metadata", cid,
                  {"subscriber_count": 5000, "channel_title": f"Chan {cid}", "uploads_playlist": None},
                  ttl=timedelta(days=7))
        cache.set("channel_recent_avg", cid, {"avg_views": 50_000}, ttl=timedelta(days=3))

    candidates = [
        {
            "video_id": f"v{i}",
            "channel_id": f"c{i}",
            "stats": {"views": 200_000, "likes": 500, "comments": 20},
            "duration_seconds": 240,
            "published_at": "2026-04-20T12:00:00Z",
        }
        for i in range(1, 3)
    ]

    score_candidates(fake_client, cache, candidates)
    fake_client.channels.assert_not_called()
