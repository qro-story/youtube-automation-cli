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
    assert payload["candidates"][0]["source"] == "search"
    assert payload["candidates"][1]["rank"] == 2


def test_payload_includes_manual_source_url():
    scored = [
        {
            **make_scored(vid="0xAH1onGyi8"),
            "source": "manual_url",
            "source_url": "https://www.youtube.com/watch?v=0xAH1onGyi8",
        }
    ]
    payload = build_output_payload(query="q", params={}, scored=scored, quota_used=0)

    assert payload["candidates"][0]["source"] == "manual_url"
    assert payload["candidates"][0]["source_url"] == (
        "https://www.youtube.com/watch?v=0xAH1onGyi8"
    )


def test_payload_includes_pipeline_diagnostics():
    payload = build_output_payload(
        query="q",
        params={"days": 30},
        scored=[],
        quota_used=204,
        diagnostics={
            "searched": 42,
            "enriched": 12,
            "passed": 3,
            "saved": 0,
        },
    )

    assert payload["diagnostics"] == {
        "searched": 42,
        "enriched": 12,
        "passed": 3,
        "saved": 0,
    }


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
