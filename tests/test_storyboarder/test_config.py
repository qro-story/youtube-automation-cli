"""yt_storyboarder.config 상수 sanity."""

import re
from datetime import timedelta
from pathlib import Path

from yt_storyboarder import config


def test_version_matches_package():
    from yt_storyboarder import __version__

    assert config.VERSION == __version__


def test_schema_version_is_string():
    assert isinstance(config.SCHEMA_VERSION, str)
    assert config.SCHEMA_VERSION


def test_cache_paths_are_path_objects():
    assert isinstance(config.CACHE_DB_PATH, Path)
    assert isinstance(config.DEFAULT_OUTPUT_DIR, Path)


def test_cache_ttl_is_timedelta():
    assert isinstance(config.CACHE_TTL, timedelta)
    assert config.CACHE_TTL.days >= 1


def test_traceability_pattern_compiles_and_matches_sample():
    sample = "<!-- yt-scriptwriter@0.1.0 / brief: my-brief-1 / generated: 2026-05-07T12:00:00Z -->"
    m = re.match(config.TRACEABILITY_PATTERN, sample)
    assert m is not None
    assert m.group("brief_id") == "my-brief-1"
    assert m.group("version") == "0.1.0"


def test_video_meta_pattern_matches_sample():
    sample = "<!-- target_length_s: 55, target_type: short, style_tone: 긴장감 있는 톤. 빠른 컷 전환. -->"
    m = re.match(config.VIDEO_META_PATTERN, sample)
    assert m is not None
    assert m.group("target_length_s") == "55"
    assert m.group("target_type") == "short"
    assert "긴장감" in m.group("style_tone")


def test_scene_header_pattern_matches_em_dash():
    sample = "## Scene 3 — 경고 1 — 외국인 순매도 전환"
    m = re.match(config.SCENE_HEADER_PATTERN, sample)
    assert m is not None
    assert m.group("scene_idx") == "3"
    # label 안에 추가 em-dash 가 있어도 끝까지 캡처
    assert "외국인" in m.group("label")


def test_scene_meta_pattern_matches_sample():
    sample = "<!-- duration_s: 12, visual_hint: 코스피 차트가 빨갛게 갈라지는 인서트 -->"
    m = re.match(config.SCENE_META_PATTERN, sample)
    assert m is not None
    assert m.group("duration_s") == "12"
    assert "코스피" in m.group("visual_hint")


def test_aspect_mapping_short_and_long():
    assert config.ASPECT_BY_TARGET_TYPE["short"] == "9:16"
    assert config.ASPECT_BY_TARGET_TYPE["long"] == "16:9"
    assert config.ASPECT_DEFAULT == "16:9"
