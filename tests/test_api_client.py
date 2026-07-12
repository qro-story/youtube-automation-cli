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
