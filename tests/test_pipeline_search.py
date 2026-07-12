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
