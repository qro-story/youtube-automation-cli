"""storyboard.json → StoryboardDoc 파싱 (순수 함수)."""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass

from yt_imager.config import EXPECTED_STORYBOARD_SCHEMA_VERSION


class StoryboardLoadError(ValueError):
    """storyboard.json 형식 위반."""


@dataclass(frozen=True)
class SceneSpec:
    scene_idx: int
    label: str
    duration_s: int
    visual_hint_ko: str
    image_prompt: str


@dataclass(frozen=True)
class StoryboardDoc:
    schema_version: str
    brief_id: str
    aspect_ratio: str
    global_style: str
    scenes: list[SceneSpec]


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

_SUPPORTED_ASPECT_RATIOS = ("9:16", "16:9")


def load_storyboard(text: str) -> StoryboardDoc:
    """storyboard.json 텍스트 → StoryboardDoc.

    형식 위반 시 StoryboardLoadError(reason).
    schema_version 이 EXPECTED_STORYBOARD_SCHEMA_VERSION 과 다르면 stderr 에 warning.
    """
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise StoryboardLoadError(f"JSON 파싱 실패: {e}") from e

    if not isinstance(data, dict):
        raise StoryboardLoadError(
            f"top-level 이 dict 가 아니다: {type(data).__name__}"
        )

    for key in _TOP_LEVEL_REQUIRED:
        if key not in data:
            raise StoryboardLoadError(f"top-level 필수 키 누락: {key!r}")

    schema_version = data["schema_version"]
    if schema_version != EXPECTED_STORYBOARD_SCHEMA_VERSION:
        print(
            f"⚠️ storyboard.json schema_version mismatch: "
            f"got {schema_version!r}, expected "
            f"{EXPECTED_STORYBOARD_SCHEMA_VERSION!r} — 진행은 함",
            file=sys.stderr,
        )

    aspect_ratio = data["aspect_ratio"]
    if aspect_ratio not in _SUPPORTED_ASPECT_RATIOS:
        raise StoryboardLoadError(
            f"지원하지 않는 aspect_ratio: {aspect_ratio!r} "
            f"(허용: {_SUPPORTED_ASPECT_RATIOS})"
        )

    scenes_raw = data["scenes"]
    if not isinstance(scenes_raw, list):
        raise StoryboardLoadError(
            f"scenes 가 list 가 아니다: {type(scenes_raw).__name__}"
        )
    if len(scenes_raw) == 0:
        raise StoryboardLoadError("scenes 가 비어 있다")

    scenes: list[SceneSpec] = []
    for i, raw in enumerate(scenes_raw):
        if not isinstance(raw, dict):
            raise StoryboardLoadError(f"scenes[{i}] 가 dict 가 아니다")
        for key in _SCENE_REQUIRED:
            if key not in raw:
                raise StoryboardLoadError(
                    f"scenes[{i}] 필수 키 누락: {key!r}"
                )
        prompt = raw["image_prompt"]
        if not isinstance(prompt, str) or not prompt.strip():
            raise StoryboardLoadError(
                f"scenes[{i}].image_prompt 가 비어있거나 str 이 아니다"
            )
        scenes.append(
            SceneSpec(
                scene_idx=int(raw["scene_idx"]),
                label=str(raw["label"]),
                duration_s=int(raw["duration_s"]),
                visual_hint_ko=str(raw["visual_hint_ko"]),
                image_prompt=prompt,
            )
        )

    expected = list(range(1, len(scenes) + 1))
    actual = [s.scene_idx for s in scenes]
    if actual != expected:
        raise StoryboardLoadError(
            f"scene_idx 가 1부터 연속이 아니다 "
            f"(expected={expected}, actual={actual})"
        )

    return StoryboardDoc(
        schema_version=schema_version,
        brief_id=data["brief_id"],
        aspect_ratio=aspect_ratio,
        global_style=data["global_style"],
        scenes=scenes,
    )
