"""--regenerate-instructions 가 prompt 에 사용자 instructions 를 주입하는지 검증."""

from __future__ import annotations

from yt_benchmarker.pass2_brief import _build_prompt


def test_build_prompt_includes_instructions_block_when_provided():
    patterns = {"patterns_observed": [{"pattern": "X"}]}
    candidates = [
        {
            "video_id": "v1",
            "title": "t",
            "duration_seconds": 60,
            "type": "long",
            "scores": {"outlier_score": 5},
        }
    ]
    prompt = _build_prompt(
        patterns,
        candidates,
        source_query="주식 초급자",
        target_length_s=None,
        instructions="hook 좀 더 도발적으로",
    )
    assert "## 사용자 추가 지시사항" in prompt
    assert "hook 좀 더 도발적으로" in prompt


def test_build_prompt_omits_instructions_block_when_none():
    patterns = {"patterns_observed": []}
    candidates = []
    prompt = _build_prompt(
        patterns,
        candidates,
        source_query="q",
        target_length_s=None,
        instructions=None,
    )
    assert "## 사용자 추가 지시사항" not in prompt


def test_build_prompt_keeps_target_length_block_with_instructions():
    """instructions 와 target_length_s 가 동시에 와도 양쪽 다 prompt 에 들어가야 한다."""
    prompt = _build_prompt(
        {"patterns_observed": []},
        [],
        source_query="q",
        target_length_s=240,
        instructions="reaction 씬 추가해줘",
    )
    assert "강제 target_length" in prompt
    assert "240" in prompt
    assert "reaction 씬 추가해줘" in prompt
