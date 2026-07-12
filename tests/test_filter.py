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
