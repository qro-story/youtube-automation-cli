"""씬별 이미지 dispatch + 캐시 + retry + sequential 처리."""

from __future__ import annotations

import time
from hashlib import sha256
from pathlib import Path
from typing import Callable

from yt_imager.config import (
    CACHE_NAMESPACE_GPT_IMAGE_2,
    CACHE_TTL,
    RETRIES,
    RETRY_BACKOFFS_S,
)
from yt_imager.engines.base import ImageEngine, ImageGenerationError
from yt_imager.load import SceneSpec
from yt_scraper.cache import Cache


def prompt_hash_for(
    model: str, quality: str, aspect_ratio: str, image_prompt: str
) -> str:
    """캐시 키 생성. raw hex (no prefix)."""
    raw = f"{model}:{quality}:{aspect_ratio}:{image_prompt}"
    return sha256(raw.encode("utf-8")).hexdigest()


def _cache_namespace_for(engine_name: str) -> str:
    if engine_name == "gpt-image-2":
        return CACHE_NAMESPACE_GPT_IMAGE_2
    raise ValueError(f"알 수 없는 engine: {engine_name!r}")


def generate_scene(
    *,
    scene: SceneSpec,
    engine: ImageEngine,
    aspect_ratio: str,
    quality: str,
    cache: Cache,
    images_cache_dir: Path,
    skip_cache: bool,
) -> tuple[bytes, dict]:
    """단일 씬 PNG 생성.

    (png_bytes, extras) 반환.
    extras keys: cache_hit, retry_count, elapsed_s, prompt_hash, bytes
    """
    namespace = _cache_namespace_for(engine.name)
    key = prompt_hash_for(
        model=engine.name,
        quality=quality,
        aspect_ratio=aspect_ratio,
        image_prompt=scene.image_prompt,
    )
    images_cache_dir.mkdir(parents=True, exist_ok=True)
    cache_png_path = images_cache_dir / f"{key}.png"

    # 1) cache lookup (skip_cache=False 일 때만)
    if not skip_cache:
        cached = cache.get(namespace, key)
        if cached is not None and cache_png_path.is_file():
            png = cache_png_path.read_bytes()
            return png, {
                "cache_hit": True,
                "retry_count": 0,
                "elapsed_s": 0.0,
                "prompt_hash": key,
                "bytes": len(png),
            }

    # 2) 호출 + retry 1회
    last_err: Exception | None = None
    png: bytes | None = None
    retry_count = 0
    start = time.monotonic()

    for attempt in range(RETRIES + 1):
        try:
            png = engine.generate(
                prompt=scene.image_prompt,
                aspect_ratio=aspect_ratio,
                quality=quality,
            )
            break
        except ImageGenerationError as e:
            last_err = e
            if attempt < RETRIES:
                retry_count += 1
                idx = min(attempt, len(RETRY_BACKOFFS_S) - 1)
                time.sleep(RETRY_BACKOFFS_S[idx])
                continue
            raise

    assert png is not None
    elapsed_s = time.monotonic() - start

    # 3) cache write (skip_cache=False 일 때만)
    if not skip_cache:
        cache_png_path.write_bytes(png)
        cache.set(
            namespace,
            key,
            {
                "image_relpath": str(cache_png_path.relative_to(images_cache_dir.parent)),
                "bytes": len(png),
                "elapsed_s": elapsed_s,
            },
            CACHE_TTL,
        )

    return png, {
        "cache_hit": False,
        "retry_count": retry_count,
        "elapsed_s": elapsed_s,
        "prompt_hash": key,
        "bytes": len(png),
    }


def generate_all_scenes(
    *,
    scenes: list[SceneSpec],
    target_idxs: set[int],
    engine: ImageEngine,
    aspect_ratio: str,
    quality: str,
    cache: Cache,
    images_cache_dir: Path,
    skip_cache: bool,
    on_progress: Callable[[int, int, str, str], None] | None,
) -> dict[int, dict]:
    """씬별 결과 dict. key=scene_idx, value={"png": bytes, "extras": dict, "label": str}.

    target_idxs 가 빈 set 이면 전 씬, 아니면 해당 idx 만 호출.
    부분 실패 시 ImageGenerationError 즉시 raise.
    """
    results: dict[int, dict] = {}
    selected = scenes if not target_idxs else [s for s in scenes if s.scene_idx in target_idxs]
    total = len(selected)

    for i, scene in enumerate(selected, start=1):
        png, extras = generate_scene(
            scene=scene,
            engine=engine,
            aspect_ratio=aspect_ratio,
            quality=quality,
            cache=cache,
            images_cache_dir=images_cache_dir,
            skip_cache=skip_cache,
        )
        results[scene.scene_idx] = {"png": png, "extras": extras, "label": scene.label}

        if on_progress is not None:
            status = "cached" if extras["cache_hit"] else f"generated (retry={extras['retry_count']})"
            on_progress(scene.scene_idx, total, scene.label, status)

    return results
