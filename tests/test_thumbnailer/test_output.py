"""output 단위 — _safe_brief_id, save_thumbnail, save_text_candidates, save_manifest."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from yt_thumbnailer.generate_images import GeneratedImage
from yt_thumbnailer.output import (
    _safe_brief_id,
    save_inputs_snapshot,
    save_manifest,
    save_text_candidates,
    save_thumbnail,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


def test_safe_brief_id_replaces_unsafe_chars():
    assert _safe_brief_id("hello world!") == "hello_world_"
    assert _safe_brief_id("주식-투자--202605") == "주식-투자--202605"


def test_save_thumbnail_writes_padded_filename(tmp_path):
    out = save_thumbnail(
        output_dir=tmp_path,
        variant_idx=1,
        png_bytes=PNG,
    )
    assert out.name == "thumbnail_v01_native.png"
    assert out.read_bytes() == PNG


def test_save_thumbnail_pads_to_two_digits(tmp_path):
    out = save_thumbnail(output_dir=tmp_path, variant_idx=12, png_bytes=PNG)
    assert out.name == "thumbnail_v12_native.png"


def test_save_text_candidates_writes_json(tmp_path):
    out = save_text_candidates(
        output_dir=tmp_path,
        brief_id="x",
        main_text=["a", "b", "c", "d", "e"],
        sub_label=["1", "2", "3"],
    )
    data = json.loads(out.read_text())
    assert data["brief_id"] == "x"
    assert data["main_text"] == ["a", "b", "c", "d", "e"]
    assert data["sub_label"] == ["1", "2", "3"]


def test_save_inputs_snapshot_copies(tmp_path):
    src_brief = tmp_path / "in_brief.json"
    src_brief.write_text('{"brief_id":"x"}')
    src_script = tmp_path / "in_script.md"
    src_script.write_text("# x")

    out_dir = tmp_path / "out"
    save_inputs_snapshot(
        output_dir=out_dir,
        brief_path=src_brief,
        script_path=src_script,
    )
    assert (out_dir / "inputs" / "brief_snapshot.json").read_text() == '{"brief_id":"x"}'
    assert (out_dir / "inputs" / "script_snapshot.md").read_text() == "# x"


def test_save_manifest_basic(tmp_path):
    images = [
        GeneratedImage(
            variant_idx=1, concept_label="a", image_prompt="p",
            prompt_hash="sha256:abc", png_bytes=PNG, cache_hit=False,
            retry_count=0, elapsed_s=10.0,
        ),
    ]
    out = save_manifest(
        output_dir=tmp_path,
        brief_id="x",
        engine="gpt-image-2",
        quality="medium",
        variant_count=1,
        text_candidates_meta={"from_cache": False, "elapsed_s": 5.0,
                              "prompt_template_version": "v1"},
        images=images,
        total_elapsed_s=15.0,
    )
    data = json.loads(out.read_text())
    assert data["brief_id"] == "x"
    assert data["engine"] == "gpt-image-2"
    assert data["variant_count"] == 1
    assert data["thumbnails"][0]["variant_idx"] == 1
    assert data["thumbnails"][0]["filename"] == "thumbnail_v01_native.png"
    assert data["totals"]["estimated_cost_usd"] == 0.10  # medium 1장


def test_save_manifest_partial_failure_records_error(tmp_path):
    images = [
        GeneratedImage(
            variant_idx=1, concept_label="a", image_prompt="p",
            prompt_hash="sha256:abc", png_bytes=PNG, cache_hit=False,
            retry_count=0, elapsed_s=10.0,
        ),
        GeneratedImage(
            variant_idx=2, concept_label="b", image_prompt="q",
            prompt_hash="sha256:def", png_bytes=None, cache_hit=False,
            retry_count=1, elapsed_s=5.0, error="rate limit",
        ),
    ]
    out = save_manifest(
        output_dir=tmp_path,
        brief_id="x",
        engine="gpt-image-2",
        quality="medium",
        variant_count=2,
        text_candidates_meta={"from_cache": True, "elapsed_s": 0.0,
                              "prompt_template_version": "v1"},
        images=images,
        total_elapsed_s=15.0,
    )
    data = json.loads(out.read_text())
    assert data["thumbnails"][1]["error"] == "rate limit"
    assert "filename" not in data["thumbnails"][1]


def test_save_manifest_costs_count_only_real_calls(tmp_path):
    """캐시 hit 은 비용에 들어가지 않아야 함."""
    images = [
        GeneratedImage(
            variant_idx=1, concept_label="a", image_prompt="p",
            prompt_hash="sha256:abc", png_bytes=PNG, cache_hit=True,
            retry_count=0, elapsed_s=0.0,
        ),
        GeneratedImage(
            variant_idx=2, concept_label="b", image_prompt="q",
            prompt_hash="sha256:def", png_bytes=PNG, cache_hit=False,
            retry_count=0, elapsed_s=10.0,
        ),
    ]
    out = save_manifest(
        output_dir=tmp_path,
        brief_id="x",
        engine="gpt-image-2",
        quality="medium",
        variant_count=2,
        text_candidates_meta={"from_cache": True, "elapsed_s": 0.0,
                              "prompt_template_version": "v1"},
        images=images,
        total_elapsed_s=10.0,
    )
    data = json.loads(out.read_text())
    assert data["totals"]["cache_hits_image"] == 1
    assert data["totals"]["estimated_cost_usd"] == 0.10  # 1 real call * medium
