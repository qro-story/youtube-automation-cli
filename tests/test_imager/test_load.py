"""load_storyboard 단위 테스트."""

import json
from pathlib import Path

import pytest

from yt_imager.load import (
    SceneSpec,
    StoryboardDoc,
    StoryboardLoadError,
    load_storyboard,
)

FIXTURES = Path(__file__).parent / "fixtures"


def _load_sample_text() -> str:
    return (FIXTURES / "storyboard_sample.json").read_text(encoding="utf-8")


def test_load_sample_returns_storyboard_doc():
    doc = load_storyboard(_load_sample_text())
    assert isinstance(doc, StoryboardDoc)
    assert doc.schema_version == "1.0"
    assert doc.brief_id == "sample-brief-x"
    assert doc.aspect_ratio == "9:16"
    assert "Cinematic" in doc.global_style
    assert len(doc.scenes) == 3


def test_load_sample_scene_fields():
    doc = load_storyboard(_load_sample_text())
    s1, s2, s3 = doc.scenes
    assert isinstance(s1, SceneSpec)
    assert (s1.scene_idx, s1.label, s1.duration_s) == (1, "Hook", 5)
    assert "오프닝" in s1.visual_hint_ko
    assert "cinematic establishing" in s1.image_prompt
    assert s2.scene_idx == 2 and s3.scene_idx == 3


def test_load_invalid_json_raises():
    with pytest.raises(StoryboardLoadError, match="JSON"):
        load_storyboard("{ not valid json")


def test_load_top_level_not_dict_raises():
    with pytest.raises(StoryboardLoadError, match="dict"):
        load_storyboard("[]")


def test_load_missing_top_level_key_raises():
    data = json.loads(_load_sample_text())
    del data["aspect_ratio"]
    with pytest.raises(StoryboardLoadError, match="aspect_ratio"):
        load_storyboard(json.dumps(data))


def test_load_unsupported_aspect_ratio_raises():
    data = json.loads(_load_sample_text())
    data["aspect_ratio"] = "4:3"
    with pytest.raises(StoryboardLoadError, match="aspect_ratio"):
        load_storyboard(json.dumps(data))


def test_load_scenes_not_list_raises():
    data = json.loads(_load_sample_text())
    data["scenes"] = "nope"
    with pytest.raises(StoryboardLoadError, match="scenes"):
        load_storyboard(json.dumps(data))


def test_load_empty_scenes_raises():
    data = json.loads(_load_sample_text())
    data["scenes"] = []
    with pytest.raises(StoryboardLoadError, match="scenes"):
        load_storyboard(json.dumps(data))


def test_load_scene_idx_not_starting_at_1_raises():
    data = json.loads(_load_sample_text())
    data["scenes"][0]["scene_idx"] = 2
    data["scenes"][1]["scene_idx"] = 3
    data["scenes"][2]["scene_idx"] = 4
    with pytest.raises(StoryboardLoadError, match="scene_idx"):
        load_storyboard(json.dumps(data))


def test_load_empty_image_prompt_raises():
    data = json.loads(_load_sample_text())
    data["scenes"][1]["image_prompt"] = "   "
    with pytest.raises(StoryboardLoadError, match="image_prompt"):
        load_storyboard(json.dumps(data))


def test_load_schema_version_mismatch_warns_but_passes(capsys):
    data = json.loads(_load_sample_text())
    data["schema_version"] = "9.9"
    doc = load_storyboard(json.dumps(data))
    assert doc.schema_version == "9.9"
    err = capsys.readouterr().err
    assert "schema_version" in err  # warning 출력
