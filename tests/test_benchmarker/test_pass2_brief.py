from unittest.mock import patch

import pytest

from yt_benchmarker.pass2_brief import generate_brief


SAMPLE_PATTERNS = {
    "patterns_observed": [
        {"pattern": "훅 7초 이내", "evidence": ["v1", "v2"]},
    ],
    "top_outlier_insights": [
        {"video_id": "v1", "title": "T1", "why_it_worked": "..."},
    ],
    "what_to_avoid": [],
    "audience_signals": [],
    "topic_clusters": [],
}

SAMPLE_CANDIDATES = [
    {"rank": 1, "video_id": "v1", "title": "Video 1",
     "description": "Video 1 description",
     "scores": {"outlier_score": 10.0}},
    {"rank": 2, "video_id": "v2", "title": "Video 2",
     "description": "Video 2 description",
     "scores": {"outlier_score": 5.0}},
]

VALID_BRIEF = {
    "video_proposal": {
        "title_primary": "Test",
        "title_alternatives": ["alt1", "alt2"],
        "hook_first_5s": "이건 테스트 훅입니다.",
        "topic_angle": "...",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "...",
        "thumbnail_concept": "...",
        "cta": "..."
    },
    "structure": [],
    "key_talking_points": [],
    "analysis": {
        "patterns_observed": [],
        "top_outlier_insights": [],
        "what_to_avoid": []
    }
}

CHANNEL_CONTEXT = {
    "channel": {"slug": "maeumchapter", "display_name": "마음챕터"},
    "profile": {
        "target_audience": ["관계 기준이 필요한 시청자"],
        "content_pillars": ["회피형"],
        "avoid_patterns": ["초반 정의 설명"],
        "script_rules": {"retention_goal_avg_percentage": 35},
    },
    "learning_state": {
        "weak_topics": ["추상적 감정 분석"],
        "winning_title_patterns": ["~해도 되는 타이밍 N가지"],
        "retention_issues": ["초반 30~60초 이탈"],
    },
}


def test_generate_brief_calls_claude():
    with patch("yt_benchmarker.pass2_brief.call_claude_json", return_value=VALID_BRIEF) as mock_call:
        result = generate_brief(
            patterns=SAMPLE_PATTERNS,
            candidates=SAMPLE_CANDIDATES,
            source_query="test",
        )
    mock_call.assert_called_once()
    assert result == VALID_BRIEF


def test_generate_brief_uses_top_5_candidates():
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF

    many = [
        {"rank": i, "video_id": f"v{i}", "title": f"T{i}",
         "scores": {"outlier_score": 100 - i}}
        for i in range(1, 31)
    ]
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(patterns=SAMPLE_PATTERNS, candidates=many, source_query="q")

    p = captured["prompt"]
    # Top 5 (rank 1..5) should appear; rank 30 shouldn't
    assert "v1" in p and "v5" in p
    assert "v30" not in p


def test_generate_brief_includes_patterns_in_prompt():
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(patterns=SAMPLE_PATTERNS, candidates=SAMPLE_CANDIDATES, source_query="q")
    assert "훅 7초 이내" in captured["prompt"]


def test_generate_brief_includes_candidate_descriptions_in_prompt():
    captured = {}

    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF

    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(
            patterns=SAMPLE_PATTERNS,
            candidates=SAMPLE_CANDIDATES,
            source_query="q",
        )

    assert "Video 1 description" in captured["prompt"]
    assert "source_query" in captured["prompt"]


def test_generate_brief_default_injects_180_target_length_force():
    """target_length_s 미지정 시 기본 180초를 강제한다."""
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(
            patterns=SAMPLE_PATTERNS, candidates=SAMPLE_CANDIDATES, source_query="q"
        )
    p = captured["prompt"]
    assert "강제 target_length" in p
    assert "**180**" in p
    assert "`long`" in p


def test_generate_brief_with_target_length_short_injects_force():
    """target_length_s=240 (≤60 이상) 이면 prompt 에 강제 + target_type=long."""
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(
            patterns=SAMPLE_PATTERNS, candidates=SAMPLE_CANDIDATES,
            source_query="q", target_length_s=240,
        )
    p = captured["prompt"]
    assert "강제 target_length" in p
    assert "**240**" in p
    assert "`long`" in p


def test_generate_brief_with_target_length_60_uses_short_type():
    """target_length_s ≤ 60 이면 target_type=short."""
    captured = {}
    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF
    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(
            patterns=SAMPLE_PATTERNS, candidates=SAMPLE_CANDIDATES,
            source_query="q", target_length_s=60,
        )
    assert "`short`" in captured["prompt"]


def test_generate_brief_includes_channel_context_in_prompt():
    captured = {}

    def fake_call(prompt, **kw):
        captured["prompt"] = prompt
        return VALID_BRIEF

    with patch("yt_benchmarker.pass2_brief.call_claude_json", side_effect=fake_call):
        generate_brief(
            patterns=SAMPLE_PATTERNS,
            candidates=SAMPLE_CANDIDATES,
            source_query="q",
            channel_context=CHANNEL_CONTEXT,
        )

    p = captured["prompt"]
    assert "ChannelContext" in p
    assert "마음챕터" in p
    assert "관계 기준" in p
    assert "~해도 되는 타이밍" in p
    assert "retention_goal: 35" in p
