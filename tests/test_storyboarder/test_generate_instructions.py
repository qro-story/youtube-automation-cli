"""build_prompt 가 instructions block 을 prompt 끝에 주입하는지 검증."""

from __future__ import annotations

from yt_storyboarder.extract import ScriptDoc, SceneEntry
from yt_storyboarder.generate import build_prompt


def _stub_doc() -> ScriptDoc:
    return ScriptDoc(
        brief_id="fixture",
        yt_scriptwriter_version=None,
        target_length_s=60,
        target_type="long",
        style_tone="casual",
        title_line="# 테스트",
        scenes=[
            SceneEntry(
                scene_idx=1,
                label="Hook",
                duration_s=60,
                visual_hint_ko="신문 클로즈업",
                body="안녕하세요\n오늘은 ...",
            )
        ],
    )


def test_build_prompt_includes_instructions_block_when_provided():
    prompt = build_prompt(_stub_doc(), instructions="씬 3 을 더 어둡게")
    assert "## 사용자 추가 지시사항" in prompt
    assert "씬 3 을 더 어둡게" in prompt


def test_build_prompt_omits_instructions_block_when_none():
    prompt = build_prompt(_stub_doc(), instructions=None)
    assert "## 사용자 추가 지시사항" not in prompt


def test_build_prompt_default_call_has_no_instructions():
    prompt = build_prompt(_stub_doc())
    assert "## 사용자 추가 지시사항" not in prompt
