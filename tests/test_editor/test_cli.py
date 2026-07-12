"""yt_editor.cli 단위 테스트 — 모든 외부 호출 mock."""

import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_editor.cli import build_parser, main


FIX = Path(__file__).parent / "fixtures"


def _setup_dirs(tmp_path: Path) -> tuple[Path, Path]:
    s5 = tmp_path / "stage5"
    s5.mkdir()
    (s5 / "manifest.json").write_bytes((FIX / "manifest_sample.json").read_bytes())
    (s5 / "scenes").mkdir()
    for i in (1, 2, 3):
        (s5 / "scenes" / f"scene_{i:02d}.png").write_bytes((FIX / f"scene_{i:02d}.png").read_bytes())

    s3 = tmp_path / "stage3"
    s3.mkdir()
    (s3 / "meta.json").write_bytes((FIX / "stage3_meta_sample.json").read_bytes())
    (s3 / "subtitles.srt").write_bytes((FIX / "sample.srt").read_bytes())
    (s3 / "audio.mp3").write_bytes((FIX / "audio_10s.mp3").read_bytes())
    return s5, s3


def test_build_parser_minimum_args():
    p = build_parser()
    ns = p.parse_args(["output/stage5/x"])
    assert ns.stage5_dir == "output/stage5/x"
    assert ns.aspect == "9:16"
    assert ns.fps == 30
    assert ns.quality == "final"
    assert ns.no_burn_in is False


def test_build_parser_all_overrides():
    p = build_parser()
    ns = p.parse_args([
        "s5", "--stage3-dir", "s3", "--output-dir", "out",
        "--aspect", "16:9", "--fps", "24", "--quality", "draft",
        "--no-burn-in", "--remotion-dir", "rdir",
    ])
    assert ns.aspect == "16:9"
    assert ns.fps == 24
    assert ns.quality == "draft"
    assert ns.no_burn_in is True
    assert ns.remotion_dir == "rdir"


def test_main_success_path(tmp_path, monkeypatch, capsys):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()

    # render 를 mock — 실제 호출 안 함, mp4 만 만들어두기
    def fake_render(**kwargs):
        kwargs["output_path"].parent.mkdir(parents=True, exist_ok=True)
        kwargs["output_path"].write_bytes(b"\x00" * 256)

    monkeypatch.setattr("yt_editor.cli.run_remotion_render", fake_render)
    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    # ffprobe 모킹 — 10s
    monkeypatch.setattr("yt_editor.cli.probe_audio_duration_s", lambda p: 10.0)

    rc = main([str(s5), "--stage3-dir", str(s3), "--output-dir", str(out),
               "--remotion-dir", str(rdir)])
    assert rc == 0
    final = out / "test-brief-2026-05-09".replace("-", "-").replace(":", "_") / "final.mp4"
    # safe_brief_id 가 . , - , _ 만 그대로 두므로 변환 후
    from yt_editor.output import safe_brief_id
    final = out / safe_brief_id("test-brief-2026-05-09") / "final.mp4"
    assert final.exists()


def test_main_input_error_exits_2(tmp_path, monkeypatch):
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()
    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    rc = main([str(tmp_path / "missing"), "--remotion-dir", str(rdir)])
    assert rc == 2


def test_main_environment_error_exits_2(tmp_path, monkeypatch):
    s5, _ = _setup_dirs(tmp_path)

    def boom():
        from yt_editor.render import RemotionEnvironmentError
        raise RemotionEnvironmentError("node missing")

    monkeypatch.setattr("yt_editor.cli.check_environment", boom)
    rc = main([str(s5)])
    assert rc == 2


def test_main_render_error_exits_2(tmp_path, monkeypatch):
    s5, s3 = _setup_dirs(tmp_path)
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()

    def boom(**kwargs):
        from yt_editor.render import RemotionRenderError
        raise RemotionRenderError("render boom")

    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    monkeypatch.setattr("yt_editor.cli.probe_audio_duration_s", lambda p: 10.0)
    monkeypatch.setattr("yt_editor.cli.run_remotion_render", boom)

    rc = main([str(s5), "--stage3-dir", str(s3),
               "--remotion-dir", str(rdir),
               "--output-dir", str(tmp_path / "out")])
    assert rc == 2


def test_main_no_burn_in_sets_props_flag(tmp_path, monkeypatch):
    s5, s3 = _setup_dirs(tmp_path)
    rdir = tmp_path / "remotion"
    rdir.mkdir()
    (rdir / "node_modules").mkdir()
    captured: dict = {}

    def fake_render(**kwargs):
        captured["props_path"] = kwargs["props_path"]
        kwargs["output_path"].parent.mkdir(parents=True, exist_ok=True)
        kwargs["output_path"].write_bytes(b"\x00")

    monkeypatch.setattr("yt_editor.cli.check_environment", lambda: None)
    monkeypatch.setattr("yt_editor.cli.probe_audio_duration_s", lambda p: 10.0)
    monkeypatch.setattr("yt_editor.cli.run_remotion_render", fake_render)

    rc = main([str(s5), "--stage3-dir", str(s3),
               "--output-dir", str(tmp_path / "out"),
               "--remotion-dir", str(rdir),
               "--no-burn-in"])
    assert rc == 0
    props = json.loads(captured["props_path"].read_text())
    assert props.get("burnInSubtitles") is False
