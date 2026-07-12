"""TTS 엔진 추상 인터페이스."""

from abc import ABC, abstractmethod


class TTSEngine(ABC):
    """TTS 엔진 추상 베이스. 향후 ElevenLabs/Google/Azure 등 구현체 추가."""

    name: str  # "openai", "elevenlabs", ...

    @abstractmethod
    def synthesize(
        self,
        text: str,
        voice: str,
        model: str,
        speed: float,
    ) -> bytes:
        """Text → audio bytes (mp3).

        구현체는 voice/model/speed 의 유효성을 자체 검증하고
        잘못된 값에 대해 ValueError 를 raise 한다.
        """

    @abstractmethod
    def list_voices(self) -> list[str]:
        """이 엔진이 지원하는 voice 이름 목록."""

    @abstractmethod
    def list_models(self) -> list[str]:
        """이 엔진이 지원하는 model 이름 목록."""
