"""generate._build_prompt 가 instructions block 을 prompt 끝에 주입."""

from __future__ import annotations

from yt_scriptwriter.generate import _build_prompt


def _stub_brief():
    return {
        "brief_id": "test",
        "video_proposal": {
            "title_primary": "테스트",
            "target_length_seconds": 60,
            "target_type": "long",
            "hook_first_5s": "h",
        },
        "structure": [{"section": "Hook", "duration_s": 60, "content": "x"}],
        "key_talking_points": [],
    }


def test_build_prompt_includes_instructions_block_when_provided():
    prompt = _build_prompt(_stub_brief(), instructions="hook 좀 더 도발적으로")
    assert "## 사용자 추가 지시사항" in prompt
    assert "hook 좀 더 도발적으로" in prompt


def test_build_prompt_omits_instructions_block_when_none():
    prompt = _build_prompt(_stub_brief(), instructions=None)
    assert "## 사용자 추가 지시사항" not in prompt


def test_build_prompt_strengthen_and_instructions_coexist():
    prompt = _build_prompt(
        _stub_brief(), strengthen=True, instructions="reaction 씬 추가"
    )
    assert "이전 응답이 형식 규약을 어겼다" in prompt
    assert "reaction 씬 추가" in prompt
