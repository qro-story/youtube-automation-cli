"""yt_thumbnailer.config 상수 sanity."""

from datetime import timedelta
from pathlib import Path

from yt_thumbnailer import config


def test_version_matches_package():
    from yt_thumbnailer import __version__

    assert config.VERSION == __version__


def test_schema_version_constants_are_strings():
    assert isinstance(config.MANIFEST_SCHEMA_VERSION, str)
    assert isinstance(config.TEXT_CANDIDATES_SCHEMA_VERSION, str)
    assert isinstance(config.PROMPT_TEMPLATE_VERSION, str)
    assert config.MANIFEST_SCHEMA_VERSION
    assert config.TEXT_CANDIDATES_SCHEMA_VERSION
    assert config.PROMPT_TEMPLATE_VERSION


def test_cache_paths_are_path_objects():
    assert isinstance(config.CACHE_DB_PATH, Path)
    assert isinstance(config.IMAGES_CACHE_DIR, Path)
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)


def test_cache_ttl_two_namespaces():
    assert isinstance(config.CACHE_TTL_TEXT, timedelta)
    assert isinstance(config.CACHE_TTL_IMAGE, timedelta)
    assert config.CACHE_TTL_TEXT.days >= 1
    assert config.CACHE_TTL_IMAGE.days >= config.CACHE_TTL_TEXT.days


def test_default_engine_and_quality_supported():
    assert config.DEFAULT_ENGINE in config.SUPPORTED_ENGINES
    assert config.DEFAULT_QUALITY in config.SUPPORTED_QUALITIES


def test_text_candidate_counts_positive():
    assert config.MAIN_TEXT_COUNT > 0
    assert config.SUB_LABEL_COUNT > 0


def test_variants_range_consistent():
    assert config.MIN_VARIANTS <= config.DEFAULT_VARIANTS <= config.MAX_VARIANTS


def test_cost_usd_covers_all_qualities():
    for q in config.SUPPORTED_QUALITIES:
        assert q in config.COST_USD_PER_IMAGE
        assert config.COST_USD_PER_IMAGE[q] > 0
