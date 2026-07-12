"""yt-editor e2e 통합 — 실 npx remotion render 호출. integration 마커."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from yt_editor.cli import main


FIX = Path(__file__).parent / "fixtures"
REPO_REMOTION = Path(__file__).resolve().parents[2] / "remotion"


def _have(*bins: str) -> bool:
    return all(shutil.which(b) for b in bins)


def _ffprobe_duration(p: Path) -> float:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", str(p)],
        capture_output=True, text=True, check=True,
    )
    return float(res.stdout.strip())


def _ffprobe_dim(p: Path) -> tuple[int, int]:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(p)],
        capture_output=True, text=True, check=True,
    )
    # ffprobe `csv=p=0:s=x` 는 행 끝에 trailing separator 가 붙어 "1080x1920x" 처럼 나온다.
    # 빈 토큰을 걸러내고 처음 두 값만 쓴다.
    parts = [p for p in res.stdout.strip().split("x") if p]
    w, h = parts[0], parts[1]
    return int(w), int(h)


def _setup_dirs(tmp_path: Path) -> tuple[Path, Path]:
    s5 = tmp_path / "stage5"
    s5.mkdir()
    (s5 / "manifest.json").write_bytes((FIX / "manifest_sample.json").read_bytes())
    (s5 / "scenes").mkdir()
    for i in (1, 2, 3):
        (s5 / "scenes" / f"scene_{i:02d}.png").write_bytes(
            (FIX / f"scene_{i:02d}.png").read_bytes()
        )

    s3 = tmp_path / "stage3"
    s3.mkdir()
    (s3 / "meta.json").write_bytes((FIX / "stage3_meta_sample.json").read_bytes())
    (s3 / "subtitles.srt").write_bytes((FIX / "sample.srt").read_bytes())
    (s3 / "audio.mp3").write_bytes((FIX / "audio_10s.mp3").read_bytes())
    return s5, s3


@pytest.mark.integration
@pytest.mark.skipif(
    not _have("node", "npx", "ffprobe"),
    reason="node/npx/ffprobe 가 PATH 에 없음",
)
@pytest.mark.skipif(
    not (REPO_REMOTION / "node_modules").is_dir(),
    reason="remotion/node_modules 없음 — `cd remotion && npm install` 먼저",
)
def test_e2e_renders_vertical_mp4(tmp_path):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    rc = main([
        str(s5), "--stage3-dir", str(s3),
        "--output-dir", str(out),
        "--remotion-dir", str(REPO_REMOTION),
        "--aspect", "9:16", "--fps", "30",
        "--quality", "draft",  # 빠른 테스트용
    ])
    assert rc == 0
    final = out / "test-brief-2026-05-09" / "final.mp4"
    assert final.exists()
    assert (out / "test-brief-2026-05-09" / "subtitles.srt").exists()
    assert (out / "test-brief-2026-05-09" / "meta.json").exists()
    assert _ffprobe_dim(final) == (720, 1280)  # draft 9:16
    dur = _ffprobe_duration(final)
    assert 9.5 <= dur <= 10.5


@pytest.mark.integration
@pytest.mark.skipif(
    not _have("node", "npx", "ffprobe"),
    reason="node/npx/ffprobe 가 PATH 에 없음",
)
@pytest.mark.skipif(
    not (REPO_REMOTION / "node_modules").is_dir(),
    reason="remotion/node_modules 없음",
)
def test_e2e_renders_horizontal_blur_fill(tmp_path):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    rc = main([
        str(s5), "--stage3-dir", str(s3),
        "--output-dir", str(out),
        "--remotion-dir", str(REPO_REMOTION),
        "--aspect", "16:9", "--fps", "30",
        "--quality", "draft",
    ])
    assert rc == 0
    final = out / "test-brief-2026-05-09" / "final.mp4"
    assert _ffprobe_dim(final) == (1280, 720)


@pytest.mark.integration
@pytest.mark.skipif(
    not _have("node", "npx", "ffprobe"),
    reason="node/npx/ffprobe 가 PATH 에 없음",
)
@pytest.mark.skipif(
    not (REPO_REMOTION / "node_modules").is_dir(),
    reason="remotion/node_modules 없음",
)
def test_e2e_meta_records_render_elapsed(tmp_path):
    s5, s3 = _setup_dirs(tmp_path)
    out = tmp_path / "out"
    main([
        str(s5), "--stage3-dir", str(s3),
        "--output-dir", str(out),
        "--remotion-dir", str(REPO_REMOTION),
        "--quality", "draft",
    ])
    meta = json.loads((out / "test-brief-2026-05-09" / "meta.json").read_text(encoding="utf-8"))
    assert meta["fps"] == 30
    assert meta["aspect"] == "9:16"
    assert meta["render_elapsed_s"] > 0
    assert meta["burn_in"] is True
