"""yt_imager.cli main() 단위 테스트 + parse_scenes_spec."""

import base64
import json
import os
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_imager.cli import main, parse_import_image_specs, parse_scenes_spec

FIXTURES = Path(__file__).parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _make_openai_client_mock() -> MagicMock:
    client = MagicMock()
    response = MagicMock()
    item = MagicMock()
    item.b64_json = base64.b64encode(_png_bytes()).decode("ascii")
    response.data = [item]
    client.images.generate.return_value = response
    return client


@pytest.fixture
def openai_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-fake")


def test_parse_scenes_spec_none_returns_all():
    assert parse_scenes_spec(None, available={1, 2, 3}) == set()


def test_parse_scenes_spec_single_number():
    assert parse_scenes_spec("3", available={1, 2, 3, 4, 5}) == {3}


def test_parse_scenes_spec_comma_list():
    assert parse_scenes_spec("3,4", available={1, 2, 3, 4, 5}) == {3, 4}


def test_parse_scenes_spec_range():
    assert parse_scenes_spec("3-5", available={1, 2, 3, 4, 5}) == {3, 4, 5}


def test_parse_scenes_spec_mixed():
    assert parse_scenes_spec("1,3-5", available={1, 2, 3, 4, 5}) == {1, 3, 4, 5}


def test_parse_scenes_spec_whitespace_tolerant():
    assert parse_scenes_spec(" 1 , 3 - 5 ", available={1, 2, 3, 4, 5}) == {1, 3, 4, 5}


def test_parse_scenes_spec_invalid_format_raises():
    with pytest.raises(ValueError, match="형식"):
        parse_scenes_spec("abc", available={1, 2, 3})


def test_parse_scenes_spec_unknown_idx_raises():
    with pytest.raises(ValueError, match="9"):
        parse_scenes_spec("9", available={1, 2, 3})


def test_parse_scenes_spec_reversed_range_raises():
    with pytest.raises(ValueError, match="범위"):
        parse_scenes_spec("5-3", available={1, 2, 3, 4, 5})


def test_parse_import_image_specs_assigns_in_scene_order():
    got = parse_import_image_specs(
        ["/tmp/a.png", "/tmp/b.png"],
        selected_scene_idxs=[2, 4],
    )
    assert got == {2: Path("/tmp/a.png"), 4: Path("/tmp/b.png")}


def test_parse_import_image_specs_accepts_explicit_scene():
    got = parse_import_image_specs(
        ["4=/tmp/b.png", "2=/tmp/a.png"],
        selected_scene_idxs=[2, 4],
    )
    assert got == {4: Path("/tmp/b.png"), 2: Path("/tmp/a.png")}


def test_parse_import_image_specs_requires_every_selected_scene():
    with pytest.raises(ValueError, match="누락"):
        parse_import_image_specs(["/tmp/a.png"], selected_scene_idxs=[1, 2])


def test_main_happy_path(tmp_path, capsys, openai_key):
    storyboard_path = FIXTURES / "storyboard_sample.json"
    with patch(
        "yt_imager.engines.openai_gpt_image_2.OpenAI",
        return_value=_make_openai_client_mock(),
    ):
        rc = main([
            str(storyboard_path),
            "--output-dir", str(tmp_path),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    out_dir = tmp_path / "sample-brief-x"
    assert (out_dir / "scenes" / "scene_01.png").is_file()
    assert (out_dir / "scenes" / "scene_02.png").is_file()
    assert (out_dir / "scenes" / "scene_03.png").is_file()
    assert (out_dir / "manifest.json").is_file()
    captured = capsys.readouterr()
    assert "Saved" in captured.err


def test_main_missing_storyboard_returns_1(tmp_path, capsys, openai_key):
    rc = main([
        str(tmp_path / "nope.json"),
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "nope.json" in capsys.readouterr().err


def test_main_missing_api_key_returns_1(tmp_path, capsys, monkeypatch):
    # cli.main 의 load_dotenv() 가 cwd 의 .env 를 다시 읽어 OPENAI_API_KEY 를
    # 복구하는 것을 막기 위해 .env 가 없는 tmp_path 로 cwd 를 옮긴다.
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    storyboard_path = FIXTURES / "storyboard_sample.json"
    rc = main([
        str(storyboard_path),
        "--output-dir", str(tmp_path),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "OPENAI_API_KEY" in capsys.readouterr().err


def test_main_import_images_does_not_require_api_key(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    storyboard_path = FIXTURES / "storyboard_sample.json"
    image = FIXTURES / "png_sample.png"
    rc = main([
        str(storyboard_path),
        "--output-dir", str(tmp_path),
        "--import-image", str(image),
        "--import-image", str(image),
        "--import-image", str(image),
    ])
    assert rc == 0
    out_dir = tmp_path / "sample-brief-x"
    assert (out_dir / "scenes" / "scene_01.png").read_bytes() == image.read_bytes()
    manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["engine"] == "manual-import"
    assert manifest["quality"] == "manual"
    assert manifest["totals"]["estimated_cost_usd"] == 0
    assert manifest["scenes"][0]["source"] == "manual_import"
    assert "imported" in capsys.readouterr().err
