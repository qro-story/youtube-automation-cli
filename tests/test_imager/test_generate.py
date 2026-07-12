"""generate_scene + generate_all_scenes 단위 테스트."""

from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_imager.config import (
    CACHE_NAMESPACE_GPT_IMAGE_2,
    IMAGES_CACHE_DIR,
)
from yt_imager.engines.base import ImageGenerationError
from yt_imager.generate import (
    generate_all_scenes,
    generate_scene,
    prompt_hash_for,
)
from yt_imager.load import SceneSpec
from yt_scraper.cache import Cache

FIXTURES = Path(__file__).parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _scene(idx: int = 1, prompt: str = "a sunset") -> SceneSpec:
    return SceneSpec(
        scene_idx=idx, label=f"L{idx}", duration_s=5,
        visual_hint_ko="hint", image_prompt=prompt,
    )


def _make_engine(side_effects=None, return_value=None) -> MagicMock:
    engine = MagicMock()
    engine.name = "gpt-image-2"
    if side_effects is not None:
        engine.generate.side_effect = side_effects
    elif return_value is not None:
        engine.generate.return_value = return_value
    return engine


def test_prompt_hash_is_stable():
    h1 = prompt_hash_for(model="gpt-image-2", quality="medium",
                         aspect_ratio="9:16", image_prompt="a")
    h2 = prompt_hash_for(model="gpt-image-2", quality="medium",
                         aspect_ratio="9:16", image_prompt="a")
    assert h1 == h2
    assert h1.startswith("sha256:") is False  # raw hex
    assert len(h1) == 64


def test_prompt_hash_changes_with_quality():
    h_low = prompt_hash_for("gpt-image-2", "low", "9:16", "a")
    h_med = prompt_hash_for("gpt-image-2", "medium", "9:16", "a")
    assert h_low != h_med


def test_generate_scene_happy_path(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    png, extras = generate_scene(
        scene=_scene(),
        engine=engine,
        aspect_ratio="9:16",
        quality="medium",
        cache=cache,
        images_cache_dir=images_dir,
        skip_cache=False,
    )
    assert png == _png_bytes()
    assert extras["cache_hit"] is False
    assert extras["retry_count"] == 0
    assert extras["elapsed_s"] >= 0
    assert "prompt_hash" in extras
    cached = list(images_dir.glob("*.png"))
    assert len(cached) == 1


def test_generate_scene_cache_hit(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scene = _scene()

    generate_scene(
        scene=scene, engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=False,
    )
    png, extras = generate_scene(
        scene=scene, engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=False,
    )
    assert png == _png_bytes()
    assert extras["cache_hit"] is True
    assert extras["retry_count"] == 0
    assert engine.generate.call_count == 1


def test_generate_scene_skip_cache_does_not_use_or_write(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    generate_scene(
        scene=_scene(), engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=True,
    )
    generate_scene(
        scene=_scene(), engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=True,
    )
    assert engine.generate.call_count == 2
    assert list(images_dir.glob("*.png")) == []


def test_generate_scene_retry_then_success(tmp_path):
    engine = _make_engine(side_effects=[
        ImageGenerationError("rate limit"),
        _png_bytes(),
    ])
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    png, extras = generate_scene(
        scene=_scene(), engine=engine, aspect_ratio="9:16",
        quality="medium", cache=cache,
        images_cache_dir=images_dir, skip_cache=False,
    )
    assert png == _png_bytes()
    assert extras["retry_count"] == 1
    assert engine.generate.call_count == 2


def test_generate_scene_retry_exhausted_raises(tmp_path):
    engine = _make_engine(side_effects=[
        ImageGenerationError("err1"),
        ImageGenerationError("err2"),
    ])
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()

    with pytest.raises(ImageGenerationError):
        generate_scene(
            scene=_scene(), engine=engine, aspect_ratio="9:16",
            quality="medium", cache=cache,
            images_cache_dir=images_dir, skip_cache=False,
        )
    assert engine.generate.call_count == 2


def test_generate_all_scenes_calls_each_in_order(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scenes = [_scene(1, "p1"), _scene(2, "p2"), _scene(3, "p3")]

    progress: list[int] = []

    def on_progress(idx, total, label, status):
        progress.append(idx)

    results = generate_all_scenes(
        scenes=scenes, target_idxs=set(),
        engine=engine, aspect_ratio="9:16", quality="medium",
        cache=cache, images_cache_dir=images_dir,
        skip_cache=False, on_progress=on_progress,
    )
    assert set(results.keys()) == {1, 2, 3}
    assert progress == [1, 2, 3]
    assert engine.generate.call_count == 3


def test_generate_all_scenes_target_idxs_filters(tmp_path):
    engine = _make_engine(return_value=_png_bytes())
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scenes = [_scene(1, "p1"), _scene(2, "p2"), _scene(3, "p3")]

    results = generate_all_scenes(
        scenes=scenes, target_idxs={2, 3},
        engine=engine, aspect_ratio="9:16", quality="medium",
        cache=cache, images_cache_dir=images_dir,
        skip_cache=False, on_progress=None,
    )
    assert set(results.keys()) == {2, 3}
    assert engine.generate.call_count == 2


def test_generate_all_scenes_partial_failure_raises_after_some_done(tmp_path):
    engine = _make_engine(side_effects=[
        _png_bytes(),
        ImageGenerationError("first fail"),
        ImageGenerationError("retry fail"),
    ])
    cache = Cache(tmp_path / "c.db")
    images_dir = tmp_path / "images"
    images_dir.mkdir()
    scenes = [_scene(1, "p1"), _scene(2, "p2"), _scene(3, "p3")]

    with pytest.raises(ImageGenerationError):
        generate_all_scenes(
            scenes=scenes, target_idxs=set(),
            engine=engine, aspect_ratio="9:16", quality="medium",
            cache=cache, images_cache_dir=images_dir,
            skip_cache=False, on_progress=None,
        )
    assert engine.generate.call_count == 3  # 1 + retry 2
    assert len(list(images_dir.glob("*.png"))) >= 1
