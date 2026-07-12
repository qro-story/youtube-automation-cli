"""yt_tts.cli 단위 테스트 — 인자 파싱 + script 로드 + engine dispatch."""

from pathlib import Path

import pytest

from yt_tts import cli


VALID_SCRIPT = """<!-- yt-scriptwriter@0.1.0 / brief: ai-news / generated: 2026-05-07T11:00:00Z -->

# 제목

<!-- target_length_s: 60, target_type: long, style_tone: 차분 -->

## Scene 1
<!-- duration_s: 60, visual_hint: 클로즈업 -->

본문 텍스트.
"""


def test_parse_args_positional_only() -> None:
    args = cli.parse_args(["path/to/script.md"])
    assert args.script_path == Path("path/to/script.md")
    assert args.engine == "openai"
    assert args.voice == "nova"
    assert args.model == "tts-1"
    assert args.speed == 1.0
    assert args.language == "ko"
    assert args.no_cache is False


def test_parse_args_with_all_options() -> None:
    args = cli.parse_args([
        "script.md",
        "--output-dir", "out",
        "--engine", "openai",
        "--voice", "onyx",
        "--model", "tts-1-hd",
        "--speed", "1.5",
        "--language", "en",
        "--no-tts-cache",
        "--no-align-cache",
        "--cache-db", "/tmp/x.db",
    ])
    assert args.voice == "onyx"
    assert args.speed == 1.5
    assert args.no_tts_cache is True
    assert args.no_align_cache is True
    assert args.cache_db == Path("/tmp/x.db")


def test_load_script_normal(tmp_path: Path) -> None:
    p = tmp_path / "script.md"
    p.write_text(VALID_SCRIPT, encoding="utf-8")
    text = cli.load_script(p)
    assert "본문 텍스트" in text


def test_load_script_missing_file_raises(tmp_path: Path) -> None:
    with pytest.raises(cli.ScriptLoadError, match="파일이 없"):
        cli.load_script(tmp_path / "nope.md")


def test_build_engine_openai() -> None:
    from yt_tts.engines.openai import OpenAITTSEngine
    from unittest.mock import MagicMock
    # API key 가 없는 환경에서도 동작하도록 client 주입 패턴이 필요할 수 있으나
    # _build_engine 은 default 생성. 테스트에선 OpenAI() 호출이 환경 의존이라
    # 명시적으로 OPENAI_API_KEY 가 있을 때만 검증.
    import os
    if not os.environ.get("OPENAI_API_KEY"):
        os.environ["OPENAI_API_KEY"] = "sk-test"
    try:
        engine = cli._build_engine("openai")
        assert isinstance(engine, OpenAITTSEngine)
    finally:
        if os.environ.get("OPENAI_API_KEY") == "sk-test":
            del os.environ["OPENAI_API_KEY"]


def test_build_engine_unsupported_raises() -> None:
    with pytest.raises(NotImplementedError, match="elevenlabs"):
        cli._build_engine("elevenlabs")


def test_build_engine_google_raises() -> None:
    with pytest.raises(NotImplementedError, match="google"):
        cli._build_engine("google")
