"""scene_NN.png 저장 + manifest.json (부분 호출 merge) + snapshot 저장."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

from yt_imager import __version__
from yt_imager.config import (
    BRIEF_ID_SAFE_REPLACE,
    COST_USD_PER_IMAGE,
    MANIFEST_SCHEMA_VERSION,
)
from yt_imager.load import StoryboardDoc


def _safe_brief_id(brief_id: str) -> str:
    return re.sub(BRIEF_ID_SAFE_REPLACE, "_", brief_id)


def save_partial_result(
    *,
    output_dir: Path,
    brief_id: str,
    scene_idx: int,
    png_bytes: bytes,
) -> Path:
    """단일 씬 PNG 를 output_dir/<safe_brief_id>/scenes/scene_NN.png 에 저장.

    Path(저장된 png 파일) 반환.
    """
    target_dir = Path(output_dir) / _safe_brief_id(brief_id)
    scenes_dir = target_dir / "scenes"
    scenes_dir.mkdir(parents=True, exist_ok=True)

    filename = f"scene_{scene_idx:02d}.png"
    path = scenes_dir / filename
    path.write_bytes(png_bytes)
    return path


def save_manifest(
    *,
    output_dir: Path,
    doc: StoryboardDoc,
    engine_name: str,
    quality: str,
    scene_results: dict[int, dict],
    target_idxs: set[int],
    storyboard_text: str,
) -> Path:
    """manifest.json + inputs/storyboard_snapshot.json 저장.

    target_idxs 에 포함되지 않은 씬은 기존 manifest.json 의 행을 가져와 merge.
    target_dir(=output_dir/<safe_brief_id>) 반환.
    """
    target_dir = Path(output_dir) / _safe_brief_id(doc.brief_id)
    inputs_dir = target_dir / "inputs"
    inputs_dir.mkdir(parents=True, exist_ok=True)

    # 1) 이번 호출의 씬 행 빌드
    new_rows: dict[int, dict] = {}
    for idx in sorted(target_idxs):
        if idx not in scene_results:
            continue
        r = scene_results[idx]
        extras = r["extras"]
        new_rows[idx] = {
            "scene_idx": idx,
            "label": r["label"],
            "filename": f"scenes/scene_{idx:02d}.png",
            "image_prompt": doc.scenes[idx - 1].image_prompt,
            "prompt_hash": "sha256:" + extras["prompt_hash"],
            "cache_hit": extras["cache_hit"],
            "retry_count": extras["retry_count"],
            "elapsed_s": round(extras["elapsed_s"], 2),
            "bytes": extras["bytes"],
        }
        if extras.get("source_path"):
            new_rows[idx]["source"] = "manual_import"
            new_rows[idx]["source_path"] = extras["source_path"]

    # 2) 기존 manifest 가 있으면 다른 씬 행 merge
    manifest_path = target_dir / "manifest.json"
    merged_rows: dict[int, dict] = {}
    if manifest_path.is_file():
        try:
            existing = json.loads(manifest_path.read_text(encoding="utf-8"))
            for row in existing.get("scenes", []):
                idx = row.get("scene_idx")
                if isinstance(idx, int):
                    merged_rows[idx] = row
        except (OSError, json.JSONDecodeError):
            pass

    # 새 rows 가 우선
    merged_rows.update(new_rows)
    scenes_sorted = [merged_rows[i] for i in sorted(merged_rows.keys())]

    # 3) totals — *이번* 호출의 씬만 합산
    cache_hits = sum(
        1 for r in new_rows.values() if r["cache_hit"]
    )
    retries = sum(r["retry_count"] for r in new_rows.values())
    elapsed = sum(r["elapsed_s"] for r in new_rows.values())
    api_calls = sum(1 for r in new_rows.values() if not r["cache_hit"])
    cost_per = COST_USD_PER_IMAGE.get(quality, COST_USD_PER_IMAGE["medium"])
    estimated_cost = round(api_calls * cost_per, 2)

    manifest = {
        "schema_version": MANIFEST_SCHEMA_VERSION,
        "brief_id": doc.brief_id,
        "yt_imager_version": __version__,
        "generated_at": dt.datetime.now(tz=dt.timezone.utc).isoformat(),

        "engine": engine_name,
        "model": engine_name,
        "quality": quality,
        "aspect_ratio": doc.aspect_ratio,

        "scene_count": len(doc.scenes),
        "scenes": scenes_sorted,

        "totals": {
            "cache_hits": cache_hits,
            "retries": retries,
            "elapsed_s": round(elapsed, 2),
            "estimated_cost_usd": estimated_cost,
        },
    }

    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (inputs_dir / "storyboard_snapshot.json").write_text(
        storyboard_text, encoding="utf-8"
    )
    return target_dir
