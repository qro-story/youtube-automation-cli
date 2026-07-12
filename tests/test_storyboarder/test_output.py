"""save_result 단위 테스트."""

import json
from pathlib import Path

from yt_storyboarder.output import save_result


def _payload():
    storyboard = {
        "schema_version": "1.0",
        "brief_id": "abc",
        "aspect_ratio": "9:16",
        "global_style": "test style",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 5,
                "visual_hint_ko": "x",
                "image_prompt": "a prompt",
            }
        ],
    }
    meta = {
        "brief_id": "abc",
        "scene_count": 1,
        "cache_hit": False,
        "retry_count": 0,
    }
    return storyboard, meta


def test_save_writes_three_files(tmp_path):
    storyboard, meta = _payload()
    out = save_result(
        output_dir=tmp_path,
        brief_id="abc",
        storyboard=storyboard,
        meta=meta,
        script_md_text="<!-- some traceability -->\n\n# title\n",
    )
    assert out == tmp_path / "abc"
    assert (out / "storyboard.json").is_file()
    assert (out / "meta.json").is_file()
    assert (out / "inputs" / "script_snapshot.md").is_file()


def test_save_storyboard_json_round_trips(tmp_path):
    storyboard, meta = _payload()
    out = save_result(
        output_dir=tmp_path, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="x",
    )
    data = json.loads((out / "storyboard.json").read_text(encoding="utf-8"))
    assert data["scenes"][0]["image_prompt"] == "a prompt"


def test_save_sanitizes_brief_id_for_directory(tmp_path):
    storyboard, meta = _payload()
    out = save_result(
        output_dir=tmp_path,
        brief_id="my brief / slash",
        storyboard=storyboard,
        meta=meta,
        script_md_text="x",
    )
    assert out.name == "my_brief___slash"
    assert out.is_dir()


def test_save_overwrites_existing_directory(tmp_path):
    storyboard, meta = _payload()
    save_result(
        output_dir=tmp_path, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="first",
    )
    storyboard["scenes"][0]["image_prompt"] = "second prompt"
    save_result(
        output_dir=tmp_path, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="second",
    )
    data = json.loads((tmp_path / "abc" / "storyboard.json").read_text())
    assert data["scenes"][0]["image_prompt"] == "second prompt"
    assert (tmp_path / "abc" / "inputs" / "script_snapshot.md").read_text(
        encoding="utf-8"
    ) == "second"


def test_save_creates_parent_dirs(tmp_path):
    storyboard, meta = _payload()
    deep = tmp_path / "a" / "b" / "c"
    out = save_result(
        output_dir=deep, brief_id="abc",
        storyboard=storyboard, meta=meta,
        script_md_text="x",
    )
    assert out == deep / "abc"
    assert out.is_dir()
