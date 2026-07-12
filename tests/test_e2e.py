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
