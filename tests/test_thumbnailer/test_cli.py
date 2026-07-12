"""cli 단위 — argparse + parse_variants + main exit code."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_thumbnailer import cli
from yt_thumbnailer.cli import parse_variants

FIXTURES = Path(__file__).parent / "fixtures"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


# ---------- parse_variants ----------


def test_parse_variants_default_returns_default():
    assert parse_variants(None) == 3


def test_parse_variants_valid_int():
    assert parse_variants("5") == 5


def test_parse_variants_below_min_raises():
    with pytest.raises(ValueError, match="min"):
        parse_variants("0")


def test_parse_variants_above_max_raises():
    with pytest.raises(ValueError, match="max"):
        parse_variants("99")


def test_parse_variants_non_int_raises():
    with pytest.raises(ValueError, match="정수"):
        parse_variants("abc")


def test_build_parser_accepts_channel_flags():
    args = cli._build_parser().parse_args([
        str(FIXTURES / "brief_sample.json"),
        str(FIXTURES / "script_sample.md"),
        "--channel",
        "maeumchapter",
        "--channel-context",
        "output/channel_contexts/run_1_thumbnailer.json",
    ])

    assert args.channel == "maeumchapter"
    assert args.channel_context == Path("output/channel_contexts/run_1_thumbnailer.json")


def test_text_cache_key_changes_on_channel_context():
    brief = cli.load_brief((FIXTURES / "brief_sample.json").read_text(encoding="utf-8"))
    script = cli.load_script((FIXTURES / "script_sample.md").read_text(encoding="utf-8"))

    without_context = cli._text_cache_key(brief, script, 3)
    with_context = cli._text_cache_key(
        brief,
        script,
        3,
        channel_context={"channel": {"slug": "maeumchapter"}},
    )

    assert without_context != with_context


# ---------- main exit codes ----------


def test_main_missing_brief_returns_1(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(cli, "load_project_env", lambda *a, **kw: None)
    rc = cli.main([
        str(tmp_path / "no.json"),
        str(FIXTURES / "script_sample.md"),
    ])
    assert rc == 1
    err = capsys.readouterr().err
    assert "brief" in err.lower()


def test_main_missing_script_returns_1(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(cli, "load_project_env", lambda *a, **kw: None)
    rc = cli.main([
        str(FIXTURES / "brief_sample.json"),
        str(tmp_path / "no.md"),
    ])
    assert rc == 1
    err = capsys.readouterr().err
    assert "script" in err.lower()


def test_main_no_openai_key_returns_1(tmp_path, monkeypatch, capsys):
    # Prevent .env from rehydrating OPENAI_API_KEY after we delete it.
    monkeypatch.setattr(cli, "load_project_env", lambda *a, **kw: None)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    rc = cli.main([
        str(FIXTURES / "brief_sample.json"),
        str(FIXTURES / "script_sample.md"),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "OPENAI_API_KEY" in capsys.readouterr().err


def test_main_invalid_variants_returns_1(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(cli, "load_project_env", lambda *a, **kw: None)
    rc = cli.main([
        str(FIXTURES / "brief_sample.json"),
        str(FIXTURES / "script_sample.md"),
        "--variants", "99",
        "--cache-db", str(tmp_path / "c.db"),
    ])
    assert rc == 1
    assert "variants" in capsys.readouterr().err.lower()


def test_main_happy_path_returns_0(tmp_path, monkeypatch):
    """text generate + image generate 둘 다 mock 으로 happy path."""
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")

    fake_payload = {
        "main_text": ["a", "b", "c", "d", "e"],
        "sub_label": ["1", "2", "3"],
        "image_prompts": [
            {"concept_label": "cA", "image_prompt": "pA"},
            {"concept_label": "cB", "image_prompt": "pB"},
            {"concept_label": "cC", "image_prompt": "pC"},
        ],
    }

    with patch("yt_thumbnailer.cli.generate_text_candidates",
               return_value=fake_payload), \
         patch("yt_thumbnailer.cli._build_engine") as build_eng:
        eng = MagicMock()
        eng.generate.return_value = PNG
        build_eng.return_value = eng

        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    out_root = next((tmp_path / "out").iterdir())
    assert (out_root / "manifest.json").exists()
    assert (out_root / "text_candidates.json").exists()
    assert len(list((out_root / "thumbnails").glob("*.png"))) == 3
