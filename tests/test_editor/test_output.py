"""yt_editor.output 단위 테스트."""

import json
from pathlib import Path

from yt_editor.output import safe_brief_id, save_outputs


def test_safe_brief_id_replaces_unsafe_chars():
    assert safe_brief_id("hello world!") == "hello_world_"
    assert safe_brief_id("brief/slash:colon") == "brief_slash_colon"
    assert safe_brief_id("ok-id_v1.0") == "ok-id_v1.0"


def test_safe_brief_id_empty_fallback():
    assert safe_brief_id("") == "unknown"
    assert safe_brief_id("@@@") != ""


def test_save_outputs_creates_directory_structure(tmp_path):
    rendered_mp4 = tmp_path / "rendered.mp4"
    rendered_mp4.write_bytes(b"\x00" * 32)
    src_srt = tmp_path / "src.srt"
    src_srt.write_text("1\n00:00:00,000 --> 00:00:01,000\nhi\n", encoding="utf-8")

    out_dir = save_outputs(
        output_root=tmp_path / "stage6",
        brief_id="test brief",
        rendered_mp4=rendered_mp4,
        srt_source=src_srt,
        manifest_snapshot={"brief_id": "x"},
        stage3_meta_snapshot={"brief_id": "x"},
        props_snapshot={"width": 1080},
        meta={"fps": 30, "aspect": "9:16", "duration_s": 10.0, "render_elapsed_s": 12.3},
    )
    assert out_dir == tmp_path / "stage6" / "test_brief"
    assert (out_dir / "final.mp4").exists()
    assert (out_dir / "subtitles.srt").read_text(encoding="utf-8").startswith("1\n")
    assert (out_dir / "meta.json").exists()
    assert (out_dir / "inputs" / "manifest_snapshot.json").exists()
    assert (out_dir / "inputs" / "stage3_meta_snapshot.json").exists()
    assert (out_dir / "inputs" / "props_snapshot.json").exists()


def test_save_outputs_meta_contains_required_fields(tmp_path):
    rendered = tmp_path / "r.mp4"
    rendered.write_bytes(b"\x00")
    srt = tmp_path / "s.srt"
    srt.write_text("", encoding="utf-8")

    out_dir = save_outputs(
        output_root=tmp_path / "stage6",
        brief_id="b",
        rendered_mp4=rendered,
        srt_source=srt,
        manifest_snapshot={},
        stage3_meta_snapshot={},
        props_snapshot={},
        meta={"fps": 30, "aspect": "9:16", "duration_s": 5.0, "render_elapsed_s": 1.2},
    )
    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    for k in ("schema_version", "brief_id", "yt_editor_version", "generated_at",
              "fps", "aspect", "duration_s", "render_elapsed_s"):
        assert k in meta


def test_save_outputs_idempotent_overwrite(tmp_path):
    rendered = tmp_path / "r.mp4"
    rendered.write_bytes(b"AAA")
    srt = tmp_path / "s.srt"
    srt.write_text("", encoding="utf-8")
    common = dict(
        output_root=tmp_path / "stage6",
        brief_id="b",
        srt_source=srt,
        manifest_snapshot={},
        stage3_meta_snapshot={},
        props_snapshot={},
        meta={"fps": 30, "aspect": "9:16", "duration_s": 1.0, "render_elapsed_s": 0.1},
    )
    save_outputs(rendered_mp4=rendered, **common)
    rendered.write_bytes(b"BBB")
    out_dir = save_outputs(rendered_mp4=rendered, **common)
    assert (out_dir / "final.mp4").read_bytes() == b"BBB"
