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
     "description": "Video 1 description",
     "stats": {"views": 1000, "likes": 100, "comments": 10},
     "scores": {"outlier_score": 5.0}},
    {"rank": 2, "video_id": "v2", "title": "Video 2", "channel_title": "C2",
     "description": "Video 2 description",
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


def test_input_hash_changes_with_description():
    h1 = compute_input_hash(SAMPLE_CANDIDATES, SAMPLE_TRANSCRIPTS, None)
    changed = [dict(c) for c in SAMPLE_CANDIDATES]
    changed[0]["description"] = "different description"
    h2 = compute_input_hash(changed, SAMPLE_TRANSCRIPTS, None)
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


def test_extract_patterns_passes_candidate_descriptions_to_prompt(cache):
    captured_prompt = {}

    def fake_call(prompt, **kwargs):
        captured_prompt["text"] = prompt
        return {
            "patterns_observed": [], "top_outlier_insights": [],
            "what_to_avoid": [], "audience_signals": [], "topic_clusters": [],
        }

    with patch("yt_benchmarker.pass1_patterns.call_claude_json", side_effect=fake_call):
        extract_patterns(
            candidates=SAMPLE_CANDIDATES,
            transcripts={"v1": None, "v2": None},
            comments=None,
            source_query="test",
            cache=cache,
        )

    assert "Video 1 description" in captured_prompt["text"]
    assert "description" in captured_prompt["text"]


def test_extract_patterns_uses_evidence_packs_instead_of_raw_transcripts(cache):
    captured_prompt = {}

    def fake_call(prompt, **kwargs):
        captured_prompt["text"] = prompt
        return {
            "patterns_observed": [], "top_outlier_insights": [],
            "what_to_avoid": [], "audience_signals": [], "topic_clusters": [],
        }

    evidence_packs = [
        {
            "video_id": "v1",
            "transcript_available": True,
            "digest": {"overall_summary": "전체 요약", "method": "llm_digest"},
            "evidence_chunks": [{"index": 0, "text": "선택 근거"}],
        }
    ]
    with patch("yt_benchmarker.pass1_patterns.call_claude_json", side_effect=fake_call):
        extract_patterns(
            candidates=SAMPLE_CANDIDATES,
            transcripts={"v1": "원문 전체 자막", "v2": None},
            comments=None,
            source_query="test",
            cache=cache,
            evidence_packs=evidence_packs,
        )

    assert "digest_plus_evidence_chunks" in captured_prompt["text"]
    assert "전체 요약" in captured_prompt["text"]
    assert "선택 근거" in captured_prompt["text"]
    assert "원문 전체 자막" not in captured_prompt["text"]
