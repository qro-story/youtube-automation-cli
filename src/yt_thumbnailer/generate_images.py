"""gpt-image-2 호출 + 캐시 + retry + 부분 실패."""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from yt_imager.engines.base import ImageGenerationError
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine
from yt_scraper.cache import Cache
from yt_thumbnailer import config


@dataclass
class GeneratedImage:
    """한 prompt 호출 결과."""

    variant_idx: int
    concept_label: str
    image_prompt: str
    prompt_hash: str
    png_bytes: bytes | None
    cache_hit: bool
    retry_count: int
    elapsed_s: float
    error: str | None = None


def image_prompt_hash(
    *, model: str, quality: str, aspect_ratio: str, image_prompt: str
) -> str:
    """`sha256(model + quality + aspect + prompt)` 형태."""
    raw = f"{model}\x1f{quality}\x1f{aspect_ratio}\x1f{image_prompt}"
    h = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return f"sha256:{h}"


def _cache_key(prompt_hash: str) -> str:
    return prompt_hash.split("sha256:")[1]


def _read_cached_png(
    cache: Cache, images_dir: Path, prompt_hash: str
) -> bytes | None:
    raw = _cache_key(prompt_hash)
    indexed = cache.get(config.CACHE_NAMESPACE_IMAGE, raw)
    if indexed is None:
        return None
    try:
        meta = json.loads(indexed)
        relpath = meta.get("image_relpath")
        if not relpath:
            return None
        # 캐시 인덱스의 image_relpath 는 images_dir 기준 상대 경로
        full = images_dir.parent / relpath
        if full.exists():
            return full.read_bytes()
    except (json.JSONDecodeError, OSError):
        return None
    return None


def _write_cached_png(
    cache: Cache,
    images_dir: Path,
    prompt_hash: str,
    png_bytes: bytes,
) -> Path:
    raw = _cache_key(prompt_hash)
    images_dir.mkdir(parents=True, exist_ok=True)
    target = images_dir / f"{raw}.png"
    target.write_bytes(png_bytes)
    relpath = f"{images_dir.name}/{target.name}"
    meta = {
        "image_relpath": relpath,
        "bytes": len(png_bytes),
        "stored_at": datetime.now(timezone.utc).isoformat(),
    }
    cache.set(
        config.CACHE_NAMESPACE_IMAGE,
        raw,
        json.dumps(meta),
        ttl=config.CACHE_TTL_IMAGE,
    )
    return target


def _call_engine_with_retry(
    engine: GptImage2Engine,
    *,
    image_prompt: str,
    aspect_ratio: str,
    quality: str,
) -> tuple[bytes | None, int, str | None]:
    """engine.generate 통합 retry 1회. (bytes|None, retry_count, error_msg|None)."""
    last_err: ImageGenerationError | None = None
    for attempt in range(config.RETRIES + 1):
        try:
            png = engine.generate(
                prompt=image_prompt,
                aspect_ratio=aspect_ratio,
                quality=quality,
            )
            return png, attempt, None
        except ImageGenerationError as e:
            last_err = e
            if attempt < config.RETRIES:
                time.sleep(config.RETRY_BACKOFFS_S[attempt])
                continue
            return None, attempt, str(e)
    return None, config.RETRIES, str(last_err) if last_err else "unknown"


def generate_images(
    *,
    prompts: list[dict[str, Any]],
    engine: GptImage2Engine,
    cache: Cache,
    images_dir: Path,
    quality: str,
    use_cache: bool,
    aspect_ratio: str = config.ASPECT_RATIO,
    model: str = config.DEFAULT_ENGINE,
) -> list[GeneratedImage]:
    """3 prompts → sequential 호출. 부분 실패는 GeneratedImage.error 로 기록."""
    results: list[GeneratedImage] = []

    for idx, p in enumerate(prompts, start=1):
        image_prompt = p["image_prompt"]
        concept_label = p.get("concept_label", "")
        prompt_hash = image_prompt_hash(
            model=model,
            quality=quality,
            aspect_ratio=aspect_ratio,
            image_prompt=image_prompt,
        )

        # cache lookup
        if use_cache:
            cached = _read_cached_png(cache, images_dir, prompt_hash)
            if cached is not None:
                results.append(
                    GeneratedImage(
                        variant_idx=idx,
                        concept_label=concept_label,
                        image_prompt=image_prompt,
                        prompt_hash=prompt_hash,
                        png_bytes=cached,
                        cache_hit=True,
                        retry_count=0,
                        elapsed_s=0.0,
                    )
                )
                continue

        # engine 호출
        t0 = time.monotonic()
        png_bytes, retries, err = _call_engine_with_retry(
            engine,
            image_prompt=image_prompt,
            aspect_ratio=aspect_ratio,
            quality=quality,
        )
        elapsed = time.monotonic() - t0

        if png_bytes is not None and use_cache:
            _write_cached_png(cache, images_dir, prompt_hash, png_bytes)

        results.append(
            GeneratedImage(
                variant_idx=idx,
                concept_label=concept_label,
                image_prompt=image_prompt,
                prompt_hash=prompt_hash,
                png_bytes=png_bytes,
                cache_hit=False,
                retry_count=retries,
                elapsed_s=round(elapsed, 2),
                error=err,
            )
        )

    return results
