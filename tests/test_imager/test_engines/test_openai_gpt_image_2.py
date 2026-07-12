"""GptImage2Engine 단위 테스트 (OpenAI client mock)."""

import base64
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_imager.engines.base import ImageEngine, ImageGenerationError
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine

FIXTURES = Path(__file__).parent.parent / "fixtures"


def _png_bytes() -> bytes:
    return (FIXTURES / "png_sample.png").read_bytes()


def _make_client_returning_png() -> MagicMock:
    client = MagicMock()
    response = MagicMock()
    item = MagicMock()
    item.b64_json = base64.b64encode(_png_bytes()).decode("ascii")
    response.data = [item]
    client.images.generate.return_value = response
    return client


def test_engine_is_subclass_of_abc():
    assert issubclass(GptImage2Engine, ImageEngine)


def test_engine_name_and_listings():
    engine = GptImage2Engine(client=MagicMock())
    assert engine.name == "gpt-image-2"
    assert "medium" in engine.supported_qualities()
    assert "9:16" in engine.supported_aspect_ratios()


def test_generate_returns_png_bytes():
    client = _make_client_returning_png()
    engine = GptImage2Engine(client=client)
    out = engine.generate(
        prompt="a sunset",
        aspect_ratio="9:16",
        quality="medium",
    )
    assert out == _png_bytes()
    client.images.generate.assert_called_once()
    kwargs = client.images.generate.call_args.kwargs
    assert kwargs["model"] == "gpt-image-2"
    assert kwargs["prompt"] == "a sunset"
    assert kwargs["quality"] == "medium"
    assert "size" in kwargs


def test_generate_size_mapping_for_9_16():
    client = _make_client_returning_png()
    engine = GptImage2Engine(client=client)
    engine.generate(prompt="x", aspect_ratio="9:16", quality="medium")
    kwargs = client.images.generate.call_args.kwargs
    w, h = (int(v) for v in kwargs["size"].split("x"))
    assert w < h


def test_generate_size_mapping_for_16_9():
    client = _make_client_returning_png()
    engine = GptImage2Engine(client=client)
    engine.generate(prompt="x", aspect_ratio="16:9", quality="medium")
    kwargs = client.images.generate.call_args.kwargs
    w, h = (int(v) for v in kwargs["size"].split("x"))
    assert w > h


def test_generate_rejects_unsupported_quality():
    engine = GptImage2Engine(client=MagicMock())
    with pytest.raises(ValueError, match="quality"):
        engine.generate(prompt="x", aspect_ratio="9:16", quality="ultra")


def test_generate_rejects_unsupported_aspect_ratio():
    engine = GptImage2Engine(client=MagicMock())
    with pytest.raises(ValueError, match="aspect_ratio"):
        engine.generate(prompt="x", aspect_ratio="4:3", quality="medium")


def test_generate_wraps_openai_error_as_image_generation_error():
    client = MagicMock()
    client.images.generate.side_effect = RuntimeError("api blew up")
    engine = GptImage2Engine(client=client)
    with pytest.raises(ImageGenerationError, match="api blew up"):
        engine.generate(prompt="x", aspect_ratio="9:16", quality="medium")
