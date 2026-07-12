"""save_result 가 script 파일명에 _v{N} suffix 를 적용하는지 검증."""

from __future__ import annotations

from yt_scriptwriter.output import save_result


def _inputs():
    brief = {"brief_id": "test-id", "video_proposal": {}, "structure": []}
    meta = {"brief_id": "test-id", "scene_count": 0}
    markdown = "# 테스트\n\n## Scene 1\n\n안녕\n"
    return brief, markdown, meta


def test_save_result_default_filename_unchanged(tmp_path):
    brief, markdown, meta = _inputs()
    out_dir = save_result(tmp_path, brief, markdown, meta)
    assert (out_dir / "script.md").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_with_suffix_writes_script_v2(tmp_path):
    brief, markdown, meta = _inputs()
    out_dir = save_result(
        tmp_path, brief, markdown, meta, script_filename_suffix="v2"
    )
    assert (out_dir / "script_v2.md").exists()
    assert not (out_dir / "script.md").exists()
    assert (out_dir / "meta.json").exists()


def test_save_result_does_not_clobber_v1(tmp_path):
    brief, markdown, meta = _inputs()
    save_result(
        tmp_path, brief,
        "# v1\n\n## Scene 1\n\nfirst\n",
        meta,
    )
    save_result(
        tmp_path, brief,
        "# v2\n\n## Scene 1\n\nsecond\n",
        meta,
        script_filename_suffix="v2",
    )
    v1 = next(p for p in tmp_path.rglob("script.md"))
    v2 = next(p for p in tmp_path.rglob("script_v2.md"))
    assert "first" in v1.read_text()
    assert "second" in v2.read_text()
