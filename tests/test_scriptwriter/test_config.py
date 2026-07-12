"""yt_scriptwriter.config 상수 sanity 테스트."""

from datetime import timedelta

from yt_scriptwriter import config


def test_version_is_string() -> None:
    assert isinstance(config.VERSION, str)
    assert len(config.VERSION) > 0


def test_cache_ttl_has_oneshot() -> None:
    assert "script_oneshot" in config.CACHE_TTL
    assert isinstance(config.CACHE_TTL["script_oneshot"], timedelta)


def test_default_output_dir_is_path() -> None:
    assert config.DEFAULT_OUTPUT_DIR.parts[-1] == "stage2"


def test_traceability_pattern_matches_sample() -> None:
    import re
    sample = "<!-- yt-scriptwriter@0.1.0 / brief: ai-news-20260507-103000 / generated: 2026-05-07T11:00:00Z -->"
    m = re.match(config.TRACEABILITY_PATTERN, sample)
    assert m is not None
    assert m.group("version") == "0.1.0"
    assert m.group("brief_id") == "ai-news-20260507-103000"


def test_scene_meta_pattern_matches_sample() -> None:
    import re
    sample = "<!-- duration_s: 8, visual_hint: GPT-5 로고 클로즈업 -->"
    m = re.match(config.SCENE_META_PATTERN, sample)
    assert m is not None
    assert m.group("duration_s") == "8"
    assert "GPT-5" in m.group("visual_hint")
