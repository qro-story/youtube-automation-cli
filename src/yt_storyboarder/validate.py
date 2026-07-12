"""storyboard JSON 형식 검증 (순수 함수)."""

from __future__ import annotations

from typing import Any


class StoryboardFormatError(ValueError):
    """storyboard.json 형식 위반."""


_TOP_LEVEL_REQUIRED = (
    "schema_version",
    "brief_id",
    "aspect_ratio",
    "global_style",
    "scenes",
)

_SCENE_REQUIRED = (
    "scene_idx",
    "label",
    "duration_s",
    "visual_hint_ko",
    "image_prompt",
)


def validate_storyboard(
    data: Any,
    *,
    expected_scene_idxs: list[int],
    expected_aspect_ratio: str,
) -> None:
    """위반 시 StoryboardFormatError. 통과 시 반환값 없음."""
    if not isinstance(data, dict):
        raise StoryboardFormatError(f"top-level 이 dict 가 아니다: {type(data).__name__}")

    for key in _TOP_LEVEL_REQUIRED:
        if key not in data:
            raise StoryboardFormatError(f"top-level 필수 키 누락: {key!r}")

    if data["aspect_ratio"] != expected_aspect_ratio:
        raise StoryboardFormatError(
            f"aspect_ratio mismatch: expected={expected_aspect_ratio!r}, "
            f"actual={data['aspect_ratio']!r}"
        )

    global_style = data["global_style"]
    if not isinstance(global_style, str) or not global_style.strip():
        raise StoryboardFormatError("global_style 이 비어있거나 str 이 아니다")

    scenes = data["scenes"]
    if not isinstance(scenes, list):
        raise StoryboardFormatError(f"scenes 가 list 가 아니다: {type(scenes).__name__}")

    if len(scenes) != len(expected_scene_idxs):
        raise StoryboardFormatError(
            f"씬 개수 mismatch: expected={len(expected_scene_idxs)}, actual={len(scenes)}"
        )

    for i, (scene, expected_idx) in enumerate(zip(scenes, expected_scene_idxs)):
        if not isinstance(scene, dict):
            raise StoryboardFormatError(f"scenes[{i}] 가 dict 가 아니다")
        for key in _SCENE_REQUIRED:
            if key not in scene:
                raise StoryboardFormatError(
                    f"scenes[{i}] 필수 키 누락: {key!r}"
                )
        if scene["scene_idx"] != expected_idx:
            raise StoryboardFormatError(
                f"scenes[{i}].scene_idx mismatch: expected={expected_idx}, "
                f"actual={scene['scene_idx']}"
            )
        prompt = scene["image_prompt"]
        if not isinstance(prompt, str) or not prompt.strip():
            raise StoryboardFormatError(
                f"scenes[{i}].image_prompt 가 비어있거나 str 이 아니다"
            )
