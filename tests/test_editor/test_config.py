"""yt_editor.config 상수 sanity."""

from pathlib import Path

from yt_editor import config


def test_version_matches_package():
    from yt_editor import __version__

    assert config.VERSION == __version__


def test_meta_schema_version_is_string():
    assert isinstance(config.META_SCHEMA_VERSION, str)
    assert config.META_SCHEMA_VERSION


def test_paths_are_path_objects():
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)
    assert isinstance(config.DEFAULT_STAGE3_OUTPUT_ROOT, Path)
    assert isinstance(config.DEFAULT_REMOTION_DIR, Path)


def test_default_aspect_and_quality_are_supported():
    assert config.DEFAULT_ASPECT in config.SUPPORTED_ASPECTS
    assert config.DEFAULT_QUALITY in config.SUPPORTED_QUALITIES


def test_resolutions_cover_all_aspects():
    for aspect in config.SUPPORTED_ASPECTS:
        assert aspect in config.RESOLUTIONS_FINAL
        assert aspect in config.RESOLUTIONS_DRAFT
        w, h = config.RESOLUTIONS_FINAL[aspect]
        assert w > 0 and h > 0


def test_default_fps_is_positive_integer():
    assert isinstance(config.DEFAULT_FPS, int)
    assert config.DEFAULT_FPS > 0


def test_required_binaries_listed():
    assert "node" in config.REQUIRED_BINARIES
    assert "npx" in config.REQUIRED_BINARIES
    assert "ffprobe" in config.REQUIRED_BINARIES


def test_crf_values_are_sane():
    assert 0 <= config.CRF_FINAL <= 51
    assert 0 <= config.CRF_DRAFT <= 51
    assert config.CRF_FINAL < config.CRF_DRAFT
