"""generate_images 단위 — engine stub + 캐시 hit/miss + retry + 부분 실패."""

from __future__ import annotations

import hashlib
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_imager.engines.base import ImageGenerationError
from yt_scraper.cache import Cache
from yt_thumbnailer import config
from yt_thumbnailer.generate_images import (
    GeneratedImage,
    generate_images,
    image_prompt_hash,
)


PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01"
    b"\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\rIDATx\x9cc````\x00\x00\x00\x05\x00\x01"
    b"\x0d\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _engine_stub(returns_or_raises) -> MagicMock:
    eng = MagicMock()
    eng.name = "gpt-image-2"
    if isinstance(returns_or_raises, list):
        eng.generate.side_effect = returns_or_raises
    else:
        eng.generate.return_value = returns_or_raises
    return eng


def _prompts() -> list[dict]:
    return [
        {"concept_label": "person", "image_prompt": "prompt-A"},
        {"concept_label": "chart", "image_prompt": "prompt-B"},
        {"concept_label": "minimal", "image_prompt": "prompt-C"},
    ]


# ---------- image_prompt_hash ----------


def test_image_prompt_hash_deterministic():
    h1 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="x")
    h2 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="x")
    assert h1 == h2 and h1.startswith("sha256:")


def test_image_prompt_hash_changes_with_prompt():
    h1 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="x")
    h2 = image_prompt_hash(model="gpt-image-2", quality="medium",
                           aspect_ratio="16:9", image_prompt="y")
    assert h1 != h2


# ---------- generate_images ----------


def test_generate_images_all_miss_calls_engine_three_times(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")

    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=tmp_path / "imgs", quality="medium", use_cache=True,
    )

    assert len(results) == 3
    assert all(isinstance(r, GeneratedImage) for r in results)
    assert all(r.cache_hit is False for r in results)
    assert eng.generate.call_count == 3


def test_generate_images_all_hit_skips_engine(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "imgs"

    # 1차: miss → 호출 3회
    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=True)
    eng.generate.reset_mock()

    # 2차: hit → 호출 0회
    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=images_dir, quality="medium", use_cache=True,
    )
    assert all(r.cache_hit for r in results)
    assert eng.generate.call_count == 0


def test_generate_images_no_cache_skips_lookup(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "imgs"

    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=True)
    eng.generate.reset_mock()

    # use_cache=False → cache hit 무시
    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=False)
    assert eng.generate.call_count == 3


def test_generate_images_retry_on_failure(tmp_path):
    eng = _engine_stub([
        ImageGenerationError("rate limit"),  # 1번째 시도 실패
        PNG_BYTES,                            # retry 성공
        PNG_BYTES,
        PNG_BYTES,
    ])
    cache = Cache(tmp_path / "c.db")

    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=tmp_path / "imgs", quality="medium", use_cache=True,
    )
    assert results[0].retry_count == 1
    assert results[0].png_bytes is not None
    assert eng.generate.call_count == 4


def test_generate_images_partial_failure_continues(tmp_path):
    eng = _engine_stub([
        PNG_BYTES,
        ImageGenerationError("4xx"),
        ImageGenerationError("4xx still"),  # retry 도 실패 → 이 prompt 는 실패
        PNG_BYTES,
    ])
    cache = Cache(tmp_path / "c.db")

    results = generate_images(
        prompts=_prompts(), engine=eng, cache=cache,
        images_dir=tmp_path / "imgs", quality="medium", use_cache=True,
    )
    assert results[0].png_bytes is not None
    assert results[1].png_bytes is None
    assert results[1].error is not None
    assert results[2].png_bytes is not None


def test_generate_images_cache_writes_png_and_index(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "imgs"

    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=images_dir, quality="medium", use_cache=True)

    files = list(images_dir.glob("*.png"))
    assert len(files) == 3  # sha256 별 파일 3개

    # cache index 도 채워졌는지
    h = image_prompt_hash(model="gpt-image-2", quality="medium",
                         aspect_ratio="16:9", image_prompt="prompt-A")
    raw = h.split("sha256:")[1]
    cached = cache.get(config.CACHE_NAMESPACE_IMAGE, raw)
    assert cached is not None


def test_generate_images_writes_no_cache_on_no_cache_flag(tmp_path):
    eng = _engine_stub(PNG_BYTES)
    cache = Cache(tmp_path / "c.db")

    generate_images(prompts=_prompts(), engine=eng, cache=cache,
                    images_dir=tmp_path / "imgs", quality="medium",
                    use_cache=False)
    h = image_prompt_hash(model="gpt-image-2", quality="medium",
                         aspect_ratio="16:9", image_prompt="prompt-A")
    raw = h.split("sha256:")[1]
    assert cache.get(config.CACHE_NAMESPACE_IMAGE, raw) is None
