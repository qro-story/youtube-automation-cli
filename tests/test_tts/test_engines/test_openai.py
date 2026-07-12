"""yt_tts.engines.openai 단위 테스트 — OpenAI client mock."""

from unittest.mock import MagicMock

import pytest

from yt_tts.engines.base import TTSEngine
from yt_tts.engines.openai import OpenAITTSEngine
from yt_tts import config


def _mock_client_returning(audio_bytes: bytes) -> MagicMock:
    """Build a mock OpenAI client whose audio.speech.create returns audio_bytes."""
    client = MagicMock()
    response = MagicMock()
    response.content = audio_bytes
    client.audio.speech.create.return_value = response
    return client


def test_engine_is_subclass_of_tts_engine() -> None:
    assert issubclass(OpenAITTSEngine, TTSEngine)


def test_engine_name_is_openai() -> None:
    engine = OpenAITTSEngine(client=_mock_client_returning(b""))
    assert engine.name == "openai"


def test_synthesize_returns_bytes() -> None:
    client = _mock_client_returning(b"<fake-mp3-bytes>")
    engine = OpenAITTSEngine(client=client)
    result = engine.synthesize(
        text="안녕하세요", voice="nova", model="tts-1", speed=1.0
    )
    assert result == b"<fake-mp3-bytes>"


def test_synthesize_passes_args_to_client() -> None:
    client = _mock_client_returning(b"x")
    engine = OpenAITTSEngine(client=client)
    engine.synthesize(text="text", voice="onyx", model="tts-1-hd", speed=1.5)
    client.audio.speech.create.assert_called_once_with(
        model="tts-1-hd",
        voice="onyx",
        input="text",
        speed=1.5,
        timeout=config.OPENAI_TIMEOUT_S,
    )


def test_synthesize_invalid_voice_raises() -> None:
    engine = OpenAITTSEngine(client=_mock_client_returning(b""))
    with pytest.raises(ValueError, match="voice"):
        engine.synthesize(text="x", voice="invalid", model="tts-1", speed=1.0)


def test_synthesize_invalid_model_raises() -> None:
    engine = OpenAITTSEngine(client=_mock_client_returning(b""))
    with pytest.raises(ValueError, match="model"):
        engine.synthesize(text="x", voice="nova", model="tts-3", speed=1.0)


def test_synthesize_invalid_speed_raises() -> None:
    engine = OpenAITTSEngine(client=_mock_client_returning(b""))
    with pytest.raises(ValueError, match="speed"):
        engine.synthesize(text="x", voice="nova", model="tts-1", speed=5.0)


def test_list_voices_includes_nova() -> None:
    engine = OpenAITTSEngine(client=_mock_client_returning(b""))
    voices = engine.list_voices()
    assert "nova" in voices
    assert "alloy" in voices
    assert len(voices) == 6


def test_list_models_includes_tts1() -> None:
    engine = OpenAITTSEngine(client=_mock_client_returning(b""))
    models = engine.list_models()
    assert "tts-1" in models
    assert "tts-1-hd" in models
