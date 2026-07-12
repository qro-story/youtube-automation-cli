"""thumbnails/*.png + text_candidates.json + manifest.json + inputs/ 저장."""

from __future__ import annotations

import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

from yt_thumbnailer import config
from yt_thumbnailer.generate_images import GeneratedImage


def _safe_brief_id(brief_id: str) -> str:
    """디렉토리명에 안전하게: `[^\\w._-]` → `_`."""
    return re.sub(config.BRIEF_ID_SAFE_REPLACE, "_", brief_id)


def _thumbnail_filename(variant_idx: int) -> str:
    return f"thumbnail_v{variant_idx:02d}_native.png"


def save_thumbnail(
    *, output_dir: Path, variant_idx: int, png_bytes: bytes
) -> Path:
    target_dir = output_dir / "thumbnails"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / _thumbnail_filename(variant_idx)
    target.write_bytes(png_bytes)
    return target


def save_text_candidates(
    *,
    output_dir: Path,
    brief_id: str,
    main_text: list[str],
    sub_label: list[str],
) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / "text_candidates.json"
    payload = {
        "schema_version": config.TEXT_CANDIDATES_SCHEMA_VERSION,
        "brief_id": brief_id,
        "main_text": list(main_text),
        "sub_label": list(sub_label),
    }
    target.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return target


def save_inputs_snapshot(
    *, output_dir: Path, brief_path: Path, script_path: Path
) -> None:
    inputs_dir = output_dir / "inputs"
    inputs_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(brief_path, inputs_dir / "brief_snapshot.json")
    shutil.copy2(script_path, inputs_dir / "script_snapshot.md")


def save_manifest(
    *,
    output_dir: Path,
    brief_id: str,
    engine: str,
    quality: str,
    variant_count: int,
    text_candidates_meta: dict,
    images: list[GeneratedImage],
    total_elapsed_s: float,
) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)

    cache_hits_image = sum(1 for img in images if img.cache_hit)
    real_calls = [img for img in images if not img.cache_hit and img.png_bytes]
    retries_total = sum(img.retry_count for img in images)
    estimated_cost = round(
        len(real_calls) * config.COST_USD_PER_IMAGE.get(quality, 0.0),
        4,
    )

    thumbnails_payload = []
    for img in images:
        entry = {
            "variant_idx": img.variant_idx,
            "concept_label": img.concept_label,
            "image_prompt": img.image_prompt,
            "prompt_hash": img.prompt_hash,
            "cache_hit": img.cache_hit,
            "retry_count": img.retry_count,
            "elapsed_s": img.elapsed_s,
        }
        if img.png_bytes is not None:
            entry["filename"] = _thumbnail_filename(img.variant_idx)
            entry["bytes"] = len(img.png_bytes)
        if img.error:
            entry["error"] = img.error
        thumbnails_payload.append(entry)

    manifest = {
        "schema_version": config.MANIFEST_SCHEMA_VERSION,
        "brief_id": brief_id,
        "yt_thumbnailer_version": config.VERSION,
        "engine": engine,
        "model": engine,
        "quality": quality,
        "aspect_ratio": config.ASPECT_RATIO,
        "size": config.SIZE,
        "variant_count": variant_count,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "text_candidates": dict(text_candidates_meta),
        "thumbnails": thumbnails_payload,
        "totals": {
            "cache_hits_text": 1 if text_candidates_meta.get("from_cache") else 0,
            "cache_hits_image": cache_hits_image,
            "retries": retries_total,
            "elapsed_s": round(total_elapsed_s, 2),
            "estimated_cost_usd": estimated_cost,
        },
    }
    target = output_dir / "manifest.json"
    target.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return target
