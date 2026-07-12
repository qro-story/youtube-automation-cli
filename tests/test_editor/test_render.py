"""yt_editor.render 단위 테스트 (subprocess mock)."""

import io
import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_editor.render import (
    RemotionEnvironmentError,
    RemotionRenderError,
    check_environment,
    run_remotion_render,
)


def _make_popen_mock(stdout_lines: list[str], returncode: int = 0) -> MagicMock:
    """Fake subprocess.Popen that returns given stdout lines."""
    mock_proc = MagicMock()
    mock_proc.stdout = iter(stdout_lines)
    mock_proc.wait.return_value = returncode
    return mock_proc


def test_check_environment_pass(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda b: f"/usr/bin/{b}")
    check_environment()  # 예외 없음


def test_check_environment_missing_binary_raises(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda b: None if b == "node" else f"/usr/bin/{b}")
    with pytest.raises(RemotionEnvironmentError, match="node"):
        check_environment()


def test_run_remotion_render_invokes_npx(tmp_path, monkeypatch):
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    (remotion_dir / "node_modules").mkdir()  # install 스킵 트리거
    props_path = tmp_path / "props.json"
    props_path.write_text(json.dumps({"width": 1080, "height": 1920, "fps": 30, "totalDurationFrames": 300}))
    out_path = tmp_path / "out.mp4"

    captured_cmds: list[list[str]] = []

    def fake_popen(cmd, **kwargs):
        captured_cmds.append(cmd)
        out_path.write_bytes(b"\x00" * 16)  # 가짜 mp4
        return _make_popen_mock(["Rendering: 100%\n"], returncode=0)

    with patch("yt_editor.render.subprocess.Popen", fake_popen):
        run_remotion_render(
            remotion_dir=remotion_dir,
            props_path=props_path,
            output_path=out_path,
            composition_id="MainVideo",
            crf=18,
        )

    assert any("npx" in c[0] for c in captured_cmds)
    assert any("render" in " ".join(c) for c in captured_cmds)


def test_run_remotion_render_runs_npm_install_if_no_node_modules(tmp_path, monkeypatch):
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    # node_modules 없음 → _ensure_node_modules 가 subprocess.run(npm install) 호출
    props_path = tmp_path / "props.json"
    props_path.write_text("{}")
    out_path = tmp_path / "out.mp4"

    npm_calls: list[list[str]] = []

    def fake_run(cmd, **kwargs):
        npm_calls.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    def fake_popen(cmd, **kwargs):
        out_path.write_bytes(b"\x00" * 16)
        return _make_popen_mock([], returncode=0)

    monkeypatch.setattr("subprocess.run", fake_run)
    with patch("yt_editor.render.subprocess.Popen", fake_popen):
        run_remotion_render(
            remotion_dir=remotion_dir,
            props_path=props_path,
            output_path=out_path,
            composition_id="MainVideo",
            crf=18,
        )

    assert any("install" in " ".join(c) for c in npm_calls)


def test_run_remotion_render_nonzero_raises(tmp_path, monkeypatch):
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    (remotion_dir / "node_modules").mkdir()
    props_path = tmp_path / "props.json"
    props_path.write_text("{}")

    def fake_popen(cmd, **kwargs):
        return _make_popen_mock(["Error: something went wrong\n"], returncode=1)

    with patch("yt_editor.render.subprocess.Popen", fake_popen):
        with pytest.raises(RemotionRenderError, match="exit 1"):
            run_remotion_render(
                remotion_dir=remotion_dir,
                props_path=props_path,
                output_path=tmp_path / "out.mp4",
                composition_id="MainVideo",
                crf=18,
            )


def test_run_remotion_render_emits_progress_on_percentage(tmp_path, monkeypatch):
    """진행률 % 파싱 시 emit_progress 가 호출되어야 한다 (중복 제거)."""
    remotion_dir = tmp_path / "remotion"
    remotion_dir.mkdir()
    (remotion_dir / "node_modules").mkdir()
    props_path = tmp_path / "props.json"
    props_path.write_text("{}")
    out_path = tmp_path / "out.mp4"
    out_path.write_bytes(b"\x00" * 16)

    progress_calls: list[dict] = []

    def fake_emit_progress(**kwargs):
        progress_calls.append(kwargs)

    stdout_lines = [
        "Rendering: 10%\n",
        "Rendering: 10%\n",   # duplicate — should NOT emit again
        "Rendering: 50%\n",
        "Rendering: 100%\n",
    ]

    def fake_popen(cmd, **kwargs):
        return _make_popen_mock(stdout_lines, returncode=0)

    monkeypatch.setattr("yt_editor.render.emit_progress", fake_emit_progress)
    with patch("yt_editor.render.subprocess.Popen", fake_popen):
        run_remotion_render(
            remotion_dir=remotion_dir,
            props_path=props_path,
            output_path=out_path,
            composition_id="MainVideo",
            crf=18,
        )

    # 3 unique percentages: 10, 50, 100
    assert len(progress_calls) == 3
    assert progress_calls[0] == {"stage": "editor", "scene": 10, "total": 100, "message": "Remotion rendering"}
    assert progress_calls[1]["scene"] == 50
    assert progress_calls[2]["scene"] == 100
