"""Stage 5 end-to-end 통합 (OpenAI client 만 mock)."""

import base64
import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_imager.cli import main

FIXTURES = Path(__file__).parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _make_openai_client(side_effect=None) -> MagicMock:
    client = MagicMock()
    if side_effect is not None:
        client.images.generate.side_effect = side_effect
    else:
        response = MagicMock()
        item = MagicMock()
        item.b64_json = base64.b64encode(_png_bytes()).decode("ascii")
        response.data = [item]
        client.images.generate.return_value = response
    return client


def _storyboard_path() -> Path:
    return FIXTURES / "storyboard_sample.json"


@pytest.fixture
def openai_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-fake")


def test_full_pipeline_writes_all_artifacts(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ):
        rc = main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    out = tmp_path / "sample-brief-x"
    for i in range(1, 4):
        assert (out / "scenes" / f"scene_{i:02d}.png").is_file()
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["scene_count"] == 3
    assert {s["scene_idx"] for s in manifest["scenes"]} == {1, 2, 3}
    snap = (out / "inputs" / "storyboard_snapshot.json").read_text(encoding="utf-8")
    assert "sample-brief-x" in snap


def test_cache_hit_avoids_second_api_call(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ) as mock_openai:
        main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        client = mock_openai.return_value
        first_calls = client.images.generate.call_count
        main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        second_calls = client.images.generate.call_count - first_calls
    assert first_calls == 3
    assert second_calls == 0


def test_no_cache_forces_reexecution(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ) as mock_openai:
        main([
            str(_storyboard_path()), "--no-cache",
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        first = mock_openai.return_value.images.generate.call_count
        main([
            str(_storyboard_path()), "--no-cache",
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        second = mock_openai.return_value.images.generate.call_count - first
    assert first == 3
    assert second == 3


def test_partial_regeneration_keeps_other_files(tmp_path, openai_key):
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client(),
    ):
        main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        out = tmp_path / "sample-brief-x"
        png_1 = (out / "scenes" / "scene_01.png").read_bytes()
        png_3 = (out / "scenes" / "scene_03.png").read_bytes()
        m1 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))

        main([
            str(_storyboard_path()), "--no-cache",
            "--scenes", "2",
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])

    assert (out / "scenes" / "scene_01.png").read_bytes() == png_1
    assert (out / "scenes" / "scene_03.png").read_bytes() == png_3
    m2 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert {s["scene_idx"] for s in m2["scenes"]} == {1, 2, 3}


def test_invalid_scenes_spec_exits_1(tmp_path, capsys, openai_key):
    rc = main([
        str(_storyboard_path()),
        "--scenes", "abc",
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "scenes" in capsys.readouterr().err.lower()


def test_image_generation_error_exits_2(tmp_path, capsys, openai_key):
    def boom(**kwargs):
        raise RuntimeError("api meltdown")

    fake_client = MagicMock()
    fake_client.images.generate.side_effect = boom

    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=fake_client,
    ):
        rc = main([
            str(_storyboard_path()),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 2
    err = capsys.readouterr().err
    assert "이미지 생성 실패" in err or "meltdown" in err


def test_storyboard_missing_exits_1(tmp_path, capsys, openai_key):
    rc = main([
        str(tmp_path / "missing.json"),
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "missing.json" in capsys.readouterr().err
