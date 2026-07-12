"""yt_tts.config 상수 sanity 테스트."""

from datetime import timedelta
from pathlib import Path

from yt_tts import config


def test_version_is_string() -> None:
    assert isinstance(config.VERSION, str)
    assert len(config.VERSION) > 0


def test_cache_ttl_has_both_namespaces() -> None:
    assert "tts_openai" in config.CACHE_TTL
    assert "align_whisper" in config.CACHE_TTL
    assert isinstance(config.CACHE_TTL["tts_openai"], timedelta)
    assert isinstance(config.CACHE_TTL["align_whisper"], timedelta)


def test_audio_cache_dir_under_data() -> None:
    assert config.AUDIO_CACHE_DIR.parts[0] == "data"


def test_default_output_dir_is_path() -> None:
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)
    assert config.DEFAULT_OUTPUT_DIR.parts[-1] == "stage3"


def test_default_voice_and_model_are_set() -> None:
    assert config.DEFAULT_VOICE == "nova"
    assert config.DEFAULT_MODEL == "tts-1"
    assert config.DEFAULT_SPEED == 1.0


def test_subtitle_char_limits_are_positive() -> None:
    assert config.SUBTITLE_KOREAN_CHARS_MAX > 0
    assert config.SUBTITLE_LATIN_CHARS_MAX > 0
