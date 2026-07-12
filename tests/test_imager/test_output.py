"""save_partial_result + save_manifest 단위 테스트."""

import json
from pathlib import Path

from yt_imager.load import SceneSpec, StoryboardDoc
from yt_imager.output import save_manifest, save_partial_result


def _png() -> bytes:
    return b"\x89PNG\r\n\x1a\n" + b"\x00" * 50


def _doc(n_scenes: int = 3) -> StoryboardDoc:
    scenes = [
        SceneSpec(
            scene_idx=i, label=f"L{i}", duration_s=5,
            visual_hint_ko="h", image_prompt=f"prompt {i}",
        )
        for i in range(1, n_scenes + 1)
    ]
    return StoryboardDoc(
        schema_version="1.0",
        brief_id="test-brief",
        aspect_ratio="9:16",
        global_style="style",
        scenes=scenes,
    )


def _scene_results(idxs: list[int]) -> dict:
    return {
        i: {
            "png": _png(),
            "label": f"L{i}",
            "extras": {
                "cache_hit": False, "retry_count": 0,
                "elapsed_s": 1.5, "prompt_hash": f"hash{i}",
                "bytes": len(_png()),
            },
        }
        for i in idxs
    }


def test_save_partial_result_writes_padded_filename(tmp_path):
    out = save_partial_result(
        output_dir=tmp_path, brief_id="test-brief",
        scene_idx=3, png_bytes=_png(),
    )
    assert out == tmp_path / "test-brief" / "scenes" / "scene_03.png"
    assert out.is_file()
    assert out.read_bytes() == _png()


def test_save_partial_result_sanitizes_brief_id(tmp_path):
    out = save_partial_result(
        output_dir=tmp_path, brief_id="my brief / x",
        scene_idx=1, png_bytes=_png(),
    )
    assert out.parent.parent.name == "my_brief___x"


def test_save_manifest_full_run(tmp_path):
    doc = _doc(3)
    storyboard_text = json.dumps({"some": "storyboard"})
    target_dir = save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([1, 2, 3]),
        target_idxs={1, 2, 3},
        storyboard_text=storyboard_text,
    )
    manifest = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["schema_version"] == "1.0"
    assert manifest["brief_id"] == "test-brief"
    assert manifest["engine"] == "gpt-image-2"
    assert manifest["quality"] == "medium"
    assert manifest["aspect_ratio"] == "9:16"
    assert manifest["scene_count"] == 3
    assert len(manifest["scenes"]) == 3
    assert [s["scene_idx"] for s in manifest["scenes"]] == [1, 2, 3]
    assert manifest["scenes"][0]["filename"] == "scenes/scene_01.png"
    assert manifest["scenes"][0]["prompt_hash"].startswith("sha256:")
    assert manifest["totals"]["cache_hits"] == 0
    assert manifest["totals"]["retries"] == 0
    snap = (target_dir / "inputs" / "storyboard_snapshot.json").read_text(encoding="utf-8")
    assert snap == storyboard_text


def test_save_manifest_partial_run_merges_with_existing(tmp_path):
    doc = _doc(3)
    storyboard_text = "{}"
    save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([1, 3]),
        target_idxs={1, 3},
        storyboard_text=storyboard_text,
    )
    target_dir = tmp_path / "test-brief"
    first = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert {s["scene_idx"] for s in first["scenes"]} == {1, 3}

    save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([2]),
        target_idxs={2},
        storyboard_text=storyboard_text,
    )
    merged = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert {s["scene_idx"] for s in merged["scenes"]} == {1, 2, 3}
    assert merged["totals"]["cache_hits"] == 0


def test_save_manifest_totals_estimated_cost(tmp_path):
    doc = _doc(2)
    target_dir = save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=_scene_results([1, 2]),
        target_idxs={1, 2},
        storyboard_text="{}",
    )
    m = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert m["totals"]["estimated_cost_usd"] == 0.20


def test_save_manifest_cache_hits_zero_cost(tmp_path):
    doc = _doc(2)
    results = _scene_results([1, 2])
    results[1]["extras"]["cache_hit"] = True
    target_dir = save_manifest(
        output_dir=tmp_path, doc=doc,
        engine_name="gpt-image-2", quality="medium",
        scene_results=results,
        target_idxs={1, 2},
        storyboard_text="{}",
    )
    m = json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))
    assert m["totals"]["cache_hits"] == 1
    assert m["totals"]["estimated_cost_usd"] == 0.10
