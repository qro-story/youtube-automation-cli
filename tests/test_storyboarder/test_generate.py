"""generate_storyboard 단위 테스트 (Claude CLI subprocess mock)."""

from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import pytest

from yt_scraper.cache import Cache
from yt_storyboarder.extract import parse_script
from yt_storyboarder.generate import (
    OutputMarkerError,
    generate_storyboard,
)
from yt_storyboarder.validate import StoryboardFormatError

FIXTURES = Path(__file__).parent / "fixtures"


def _load_script_doc():
    md = (FIXTURES / "script_sample.md").read_text(encoding="utf-8")
    return parse_script(md)


def _load_response(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _make_cache(tmp_path: Path) -> Cache:
    return Cache(tmp_path / "stage4_cache.db")


def test_happy_path_returns_storyboard_and_meta(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    with patch(
        "yt_storyboarder.generate.call_claude",
        return_value=_load_response("claude_response_ok.txt"),
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 1
    assert storyboard["brief_id"] == "sample-brief-x"
    assert storyboard["aspect_ratio"] == "9:16"
    assert len(storyboard["scenes"]) == 3
    assert extras == {"cache_hit": False, "retry_count": 0}


def test_cache_hit_skips_claude_call(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    with patch(
        "yt_storyboarder.generate.call_claude",
        return_value=_load_response("claude_response_ok.txt"),
    ) as m:
        generate_storyboard(doc, cache=cache)
        # 두 번째 호출 — 같은 doc → cache hit
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 1, "두 번째 호출은 cache hit 으로 claude 호출 안 함"
    assert extras["cache_hit"] is True
    assert extras["retry_count"] == 0
    assert len(storyboard["scenes"]) == 3


def _key_for(doc) -> str:
    from hashlib import sha256

    from yt_storyboarder.generate import _hashable_repr

    return sha256(_hashable_repr(doc).encode("utf-8")).hexdigest()


def test_skip_cache_forces_call_and_does_not_write(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    with patch(
        "yt_storyboarder.generate.call_claude",
        return_value=_load_response("claude_response_ok.txt"),
    ) as m:
        generate_storyboard(doc, cache=cache, skip_cache=True)
        generate_storyboard(doc, cache=cache, skip_cache=True)

    assert m.call_count == 2, "skip_cache 면 매번 호출"
    from yt_storyboarder.config import CACHE_NAMESPACE

    assert cache.get(CACHE_NAMESPACE, _key_for(doc)) is None


def test_marker_missing_then_retry_succeeds(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    responses = [
        _load_response("claude_response_no_marker.txt"),
        _load_response("claude_response_ok.txt"),
    ]
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=responses,
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
    assert extras["retry_count"] == 1
    assert extras["cache_hit"] is False
    assert len(storyboard["scenes"]) == 3


def test_marker_missing_twice_raises_output_marker_error(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    bad = _load_response("claude_response_no_marker.txt")
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[bad, bad],
    ) as m:
        with pytest.raises(OutputMarkerError):
            generate_storyboard(doc, cache=cache)

    assert m.call_count == 2


def test_invalid_json_then_retry_succeeds(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    responses = [
        _load_response("claude_response_invalid_json.txt"),
        _load_response("claude_response_ok.txt"),
    ]
    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=responses,
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
    assert extras["retry_count"] == 1


def test_validation_error_then_retry_succeeds(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    # 첫 응답: ok 응답에서 한 씬의 idx 를 99 로 → idx mismatch → 검증 실패
    bad_response = _load_response("claude_response_ok.txt").replace(
        '    {\n      "scene_idx": 3',
        '    {\n      "scene_idx": 99',
        1,
    )

    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[bad_response, _load_response("claude_response_ok.txt")],
    ) as m:
        storyboard, extras = generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
    assert extras["retry_count"] == 1
    assert storyboard["scenes"][2]["scene_idx"] == 3


def test_validation_error_twice_raises_storyboard_format_error(tmp_path):
    doc = _load_script_doc()
    cache = _make_cache(tmp_path)

    bad_response = _load_response("claude_response_ok.txt").replace(
        '"scene_idx": 3', '"scene_idx": 99', 1
    )

    with patch(
        "yt_storyboarder.generate.call_claude",
        side_effect=[bad_response, bad_response],
    ) as m:
        with pytest.raises(StoryboardFormatError):
            generate_storyboard(doc, cache=cache)

    assert m.call_count == 2
