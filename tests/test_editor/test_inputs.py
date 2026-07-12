"""yt_editor.inputs 단위 테스트."""

import json
from pathlib import Path

import pytest

from yt_editor.inputs import (
    Stage3Inputs,
    Stage5Inputs,
    Stage6InputError,
    load_stage3,
    load_stage5,
    validate_consistency,
)


FIX = Path(__file__).parent / "fixtures"


def _copy_stage5_fixture(tmp_path: Path) -> Path:
    """fixtures/manifest_sample.json + scene_*.png → tmp_path/stage5/."""
    out = tmp_path / "stage5"
    out.mkdir()
    (out / "manifest.json").write_bytes((FIX / "manifest_sample.json").read_bytes())
    (out / "scenes").mkdir()
    for i in (1, 2, 3):
        (out / "scenes" / f"scene_{i:02d}.png").write_bytes(
            (FIX / f"scene_{i:02d}.png").read_bytes()
        )
    return out


def _copy_stage3_fixture(tmp_path: Path) -> Path:
    """fixtures/stage3_meta_sample.json + sample.srt + audio_10s.mp3 → tmp_path/stage3/."""
    out = tmp_path / "stage3"
    out.mkdir()
    (out / "meta.json").write_bytes((FIX / "stage3_meta_sample.json").read_bytes())
    (out / "subtitles.srt").write_bytes((FIX / "sample.srt").read_bytes())
    (out / "audio.mp3").write_bytes((FIX / "audio_10s.mp3").read_bytes())
    return out


def test_load_stage5_returns_dataclass(tmp_path):
    s5_dir = _copy_stage5_fixture(tmp_path)
    s5 = load_stage5(s5_dir)
    assert isinstance(s5, Stage5Inputs)
    assert s5.brief_id == "test-brief-2026-05-09"
    assert s5.scene_count == 3
    assert len(s5.scene_image_paths) == 3
    assert s5.scene_image_paths[0].name == "scene_01.png"


def test_load_stage5_missing_manifest_raises(tmp_path):
    (tmp_path / "scenes").mkdir()
    with pytest.raises(Stage6InputError, match="manifest.json"):
        load_stage5(tmp_path)


def test_load_stage5_missing_scene_png_raises(tmp_path):
    s5_dir = _copy_stage5_fixture(tmp_path)
    (s5_dir / "scenes" / "scene_02.png").unlink()
    with pytest.raises(Stage6InputError, match="scene_02.png"):
        load_stage5(s5_dir)


def test_load_stage3_returns_dataclass(tmp_path):
    s3_dir = _copy_stage3_fixture(tmp_path)
    s3 = load_stage3(s3_dir)
    assert isinstance(s3, Stage3Inputs)
    assert s3.brief_id == "test-brief-2026-05-09"
    assert s3.scene_count == 3
    assert s3.scene_durations == [3, 4, 3]
    assert s3.audio_path.name == "audio.mp3"
    assert s3.srt_path.name == "subtitles.srt"
    assert "첫 번째 자막" in s3.srt_text


def test_load_stage3_missing_audio_raises(tmp_path):
    s3_dir = _copy_stage3_fixture(tmp_path)
    (s3_dir / "audio.mp3").unlink()
    with pytest.raises(Stage6InputError, match="audio.mp3"):
        load_stage3(s3_dir)


def test_load_stage3_missing_srt_raises(tmp_path):
    s3_dir = _copy_stage3_fixture(tmp_path)
    (s3_dir / "subtitles.srt").unlink()
    with pytest.raises(Stage6InputError, match="subtitles.srt"):
        load_stage3(s3_dir)


def test_validate_consistency_pass(tmp_path):
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    s3 = load_stage3(_copy_stage3_fixture(tmp_path))
    validate_consistency(s5, s3)  # 예외 없음


def test_validate_consistency_scene_count_mismatch(tmp_path):
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    s3_dir = _copy_stage3_fixture(tmp_path)
    meta = json.loads((s3_dir / "meta.json").read_text())
    meta["scene_count"] = 5
    meta["scene_durations"] = [2, 2, 2, 2, 2]
    (s3_dir / "meta.json").write_text(json.dumps(meta))
    s3 = load_stage3(s3_dir)
    with pytest.raises(Stage6InputError, match="scene_count"):
        validate_consistency(s5, s3)


def test_validate_consistency_brief_id_mismatch_warns(tmp_path, capsys):
    """brief_id 불일치는 경고만 (exit 0). 예외 없음."""
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    s3_dir = _copy_stage3_fixture(tmp_path)
    meta = json.loads((s3_dir / "meta.json").read_text())
    meta["brief_id"] = "different-brief"
    (s3_dir / "meta.json").write_text(json.dumps(meta))
    s3 = load_stage3(s3_dir)
    validate_consistency(s5, s3)  # 예외 없음
    captured = capsys.readouterr()
    assert "brief_id" in captured.err.lower() and "warn" in captured.err.lower()


def test_load_stage5_scene_paths_sorted(tmp_path):
    s5 = load_stage5(_copy_stage5_fixture(tmp_path))
    names = [p.name for p in s5.scene_image_paths]
    assert names == ["scene_01.png", "scene_02.png", "scene_03.png"]
