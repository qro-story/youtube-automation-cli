"""yt_imager.config 상수 sanity."""

from datetime import timedelta
from pathlib import Path

from yt_imager import config


def test_version_matches_package():
    from yt_imager import __version__

    assert config.VERSION == __version__


def test_schema_version_constants_are_strings():
    assert isinstance(config.EXPECTED_STORYBOARD_SCHEMA_VERSION, str)
    assert isinstance(config.MANIFEST_SCHEMA_VERSION, str)
    assert config.EXPECTED_STORYBOARD_SCHEMA_VERSION
    assert config.MANIFEST_SCHEMA_VERSION


def test_cache_paths_are_path_objects():
    assert isinstance(config.CACHE_DB_PATH, Path)
    assert isinstance(config.IMAGES_CACHE_DIR, Path)
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)


def test_cache_ttl_is_timedelta():
    assert isinstance(config.CACHE_TTL, timedelta)
    assert config.CACHE_TTL.days >= 1


def test_default_engine_and_quality_are_supported():
    assert config.DEFAULT_ENGINE in config.SUPPORTED_ENGINES
    assert config.DEFAULT_QUALITY in config.SUPPORTED_QUALITIES


def test_retries_is_one():
    assert config.RETRIES == 1


def test_cost_usd_covers_all_qualities():
    for q in config.SUPPORTED_QUALITIES:
        assert q in config.COST_USD_PER_IMAGE
        assert config.COST_USD_PER_IMAGE[q] > 0


def test_brief_id_safe_replace_is_string_pattern():
    import re

    assert isinstance(config.BRIEF_ID_SAFE_REPLACE, str)
    # 컴파일이 가능해야 함
    re.compile(config.BRIEF_ID_SAFE_REPLACE)
