"""ImageEngine ABC 와 공통 예외."""

from __future__ import annotations

from abc import ABC, abstractmethod


class ImageGenerationError(RuntimeError):
    """이미지 생성 호출 실패 (rate limit / 4xx / 5xx / timeout)."""


class ImageEngine(ABC):
    """이미지 모델 추상 인터페이스. 향후 Flux/DALL-E 3/Grok 등으로 확장."""

    name: str  # e.g. "gpt-image-2"

    @abstractmethod
    def generate(
        self,
        prompt: str,
        aspect_ratio: str,
        quality: str,
    ) -> bytes:
        """Prompt → png bytes. 실패 시 ImageGenerationError."""

    @abstractmethod
    def supported_qualities(self) -> list[str]: ...

    @abstractmethod
    def supported_aspect_ratios(self) -> list[str]: ...
