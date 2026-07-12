"""OpenAI TTS 엔진 구현."""

from __future__ import annotations

from typing import Any

from yt_tts import config
from yt_tts.engines.base import TTSEngine


class OpenAITTSEngine(TTSEngine):
    """OpenAI Audio Speech API (`tts-1`, `tts-1-hd`) wrapper."""

    name = "openai"

    VOICES = ("alloy", "echo", "fable", "onyx", "nova", "shimmer")
    MODELS = ("tts-1", "tts-1-hd")
    SPEED_MIN = 0.25
    SPEED_MAX = 4.0

    def __init__(
        self, api_key: str | None = None, client: Any | None = None
    ) -> None:
        """client 가 주어지면 그대로 사용 (테스트용 DI). 아니면 OpenAI() 생성."""
        if client is not None:
            self._client = client
        else:
            from openai import OpenAI
            self._client = OpenAI(
                api_key=api_key,
                timeout=config.OPENAI_TIMEOUT_S,
                max_retries=config.OPENAI_RETRIES,
            )

    def synthesize(
        self, text: str, voice: str, model: str, speed: float
    ) -> bytes:
        if voice not in self.VOICES:
            raise ValueError(
                f"지원하지 않는 voice: {voice!r} (가능: {self.VOICES})"
            )
        if model not in self.MODELS:
            raise ValueError(
                f"지원하지 않는 model: {model!r} (가능: {self.MODELS})"
            )
        if not (self.SPEED_MIN <= speed <= self.SPEED_MAX):
            raise ValueError(
                f"speed 범위 위반: {speed} (허용: {self.SPEED_MIN}~{self.SPEED_MAX})"
            )

        response = self._client.audio.speech.create(
            model=model,
            voice=voice,
            input=text,
            speed=speed,
            timeout=config.OPENAI_TIMEOUT_S,
        )
        return response.content

    def list_voices(self) -> list[str]:
        return list(self.VOICES)

    def list_models(self) -> list[str]:
        return list(self.MODELS)
