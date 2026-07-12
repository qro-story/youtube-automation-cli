"""validate_storyboard 단위 테스트."""

import pytest

from yt_storyboarder.validate import StoryboardFormatError, validate_storyboard


def _ok_storyboard() -> dict:
    return {
        "schema_version": "1.0",
        "brief_id": "x",
        "aspect_ratio": "9:16",
        "global_style": "Cinematic dark navy palette, no text",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 5,
                "visual_hint_ko": "오프닝 인서트",
                "image_prompt": "A cinematic establishing shot, dark navy palette, 9:16 vertical",
            },
            {
                "scene_idx": 2,
                "label": "본문",
                "duration_s": 10,
                "visual_hint_ko": "데이터 그래프",
                "image_prompt": "A close-up of a financial data chart, dramatic red lighting",
            },
        ],
    }


def test_ok_storyboard_passes():
    validate_storyboard(_ok_storyboard(), expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_missing_top_level_key_raises():
    data = _ok_storyboard()
    del data["global_style"]
    with pytest.raises(StoryboardFormatError, match="global_style"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_missing_schema_version_raises():
    data = _ok_storyboard()
    del data["schema_version"]
    with pytest.raises(StoryboardFormatError, match="schema_version"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_aspect_ratio_mismatch_raises():
    data = _ok_storyboard()
    data["aspect_ratio"] = "16:9"
    with pytest.raises(StoryboardFormatError, match="aspect_ratio"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_empty_global_style_raises():
    data = _ok_storyboard()
    data["global_style"] = "   "
    with pytest.raises(StoryboardFormatError, match="global_style"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scene_count_mismatch_raises():
    data = _ok_storyboard()
    data["scenes"].pop()
    with pytest.raises(StoryboardFormatError, match="씬 개수"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scene_missing_required_key_raises():
    data = _ok_storyboard()
    del data["scenes"][0]["image_prompt"]
    with pytest.raises(StoryboardFormatError, match="image_prompt"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scene_idx_mismatch_raises():
    data = _ok_storyboard()
    data["scenes"][1]["scene_idx"] = 5
    with pytest.raises(StoryboardFormatError, match="scene_idx"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_empty_image_prompt_raises():
    data = _ok_storyboard()
    data["scenes"][0]["image_prompt"] = "   "
    with pytest.raises(StoryboardFormatError, match="image_prompt"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")


def test_scenes_not_list_raises():
    data = _ok_storyboard()
    data["scenes"] = "not a list"
    with pytest.raises(StoryboardFormatError, match="scenes"):
        validate_storyboard(data, expected_scene_idxs=[1, 2], expected_aspect_ratio="9:16")
