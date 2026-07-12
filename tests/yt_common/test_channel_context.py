from __future__ import annotations

import json
from pathlib import Path

import pytest

from yt_common.channel_context import (
    ChannelContextError,
    load_channel_context,
    render_channel_context_block,
)


SAMPLE_CONTEXT = {
    "schema_version": 1,
    "channel": {
        "id": 1,
        "slug": "maeumchapter",
        "display_name": "마음챕터",
    },
    "profile": {
        "target_audience": ["관계 기준이 필요한 시청자"],
        "voice": {"tone": "차분하지만 첫 문장은 분명하게"},
        "content_pillars": ["회피형", "재회"],
        "avoid_patterns": ["초반 정의 설명"],
        "packaging_rules": {
            "title_role": "구체적 행동 판단",
            "thumbnail_role": "자기 투영",
            "avoid_repetition": True,
        },
        "script_rules": {
            "retention_goal_avg_percentage": 35,
            "intro_policy": "첫 15초 안에 고민과 기준을 제시",
        },
    },
    "learning_state": {
        "top_topics": ["모쏠"],
        "weak_topics": ["추상적 감정 분석"],
        "winning_title_patterns": ["~해도 되는 타이밍 N가지"],
        "retention_issues": ["초반 30~60초 이탈"],
        "recent_averages": {"avg_percentage_viewed": 23.9},
        "next_experiments": ["먼저 연락해도 되는 타이밍"],
    },
}


def test_load_channel_context_none_preserves_legacy_behavior() -> None:
    assert load_channel_context(None) is None


def test_load_channel_context_valid_object(tmp_path: Path) -> None:
    path = tmp_path / "context.json"
    path.write_text(json.dumps(SAMPLE_CONTEXT, ensure_ascii=False), encoding="utf-8")

    loaded = load_channel_context(path)

    assert loaded is not None
    assert loaded["channel"]["slug"] == "maeumchapter"


def test_load_channel_context_requires_object(tmp_path: Path) -> None:
    path = tmp_path / "context.json"
    path.write_text("[]", encoding="utf-8")

    with pytest.raises(ChannelContextError, match="JSON object"):
        load_channel_context(path)


def test_load_channel_context_missing_file_raises(tmp_path: Path) -> None:
    with pytest.raises(ChannelContextError, match="not found"):
        load_channel_context(tmp_path / "missing.json")


def test_render_benchmarker_block_contains_strategy_fields() -> None:
    block = render_channel_context_block(SAMPLE_CONTEXT, stage="benchmarker")

    assert "마음챕터" in block
    assert "관계 기준" in block
    assert "초반 정의 설명" in block
    assert "~해도 되는 타이밍" in block
    assert "retention_goal: 35" in block


def test_render_scriptwriter_block_contains_intro_and_voice() -> None:
    block = render_channel_context_block(SAMPLE_CONTEXT, stage="scriptwriter")

    assert "차분하지만" in block
    assert "첫 15초" in block
    assert "초반 30~60초" in block


def test_render_thumbnailer_block_contains_packaging_scope() -> None:
    block = render_channel_context_block(SAMPLE_CONTEXT, stage="thumbnailer")

    assert "title_role" in block
    assert "thumbnail_role" in block
    assert "packaging guidance only" in block
