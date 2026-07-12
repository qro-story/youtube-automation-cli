"""save_result 가 storyboard 파일명에 _v{N} suffix 를 적용하는지 검증."""

from __future__ import annotations

from yt_storyboarder.output import save_result


def _inputs():
    storyboard = {
        "schema_version": "1.0",
        "brief_id": "fixture",
        "aspect_ratio": "9:16",
        "global_style": "cinematic",
        "scenes": [
            {
                "scene_idx": 1,
                "label": "Hook",
                "duration_s": 5,
                "visual_hint_ko": "x",
                "description_ko": "y",
                "image_prompt": "a cinematic shot, no text or captions in image",
            }
        ],
    }
    meta = {"brief_id": "fixture", "scene_count": 1}
    script_text = "# T\n\n## Scene 1\n안녕\n"
    return storyboard, meta, script_text


def test_save_result_default_filename_unchanged(tmp_path):
    storyboard, meta, script_text = _inputs()
    out_dir = save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard=storyboard,
        meta=meta,
        script_md_text=script_text,
    )
    assert (out_dir / "storyboard.json").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_with_suffix_writes_storyboard_v2(tmp_path):
    storyboard, meta, script_text = _inputs()
    out_dir = save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard=storyboard,
        meta=meta,
        script_md_text=script_text,
        storyboard_filename_suffix="v2",
    )
    assert (out_dir / "storyboard_v2.json").exists()
    assert not (out_dir / "storyboard.json").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_does_not_clobber_v1(tmp_path):
    storyboard, meta, script_text = _inputs()
    save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard={**storyboard, "global_style": "v1 style"},
        meta=meta,
        script_md_text=script_text,
    )
    save_result(
        output_dir=tmp_path,
        brief_id="fixture",
        storyboard={**storyboard, "global_style": "v2 style"},
        meta=meta,
        script_md_text=script_text,
        storyboard_filename_suffix="v2",
    )
    v1 = next(tmp_path.rglob("storyboard.json"))
    v2 = next(tmp_path.rglob("storyboard_v2.json"))
    assert "v1 style" in v1.read_text(encoding="utf-8")
    assert "v2 style" in v2.read_text(encoding="utf-8")
