"""OpenAI gpt-image-2 엔진 구현."""

from __future__ import annotations

import base64
from typing import Any

from openai import OpenAI

from yt_imager.engines.base import ImageEngine, ImageGenerationError


class GptImage2Engine(ImageEngine):
    """OpenAI Images API (`gpt-image-2`) wrapper."""

    name = "gpt-image-2"

    QUALITIES = ("low", "medium", "high", "auto")
    ASPECT_RATIOS = ("9:16", "16:9", "1:1")

    # gpt-image-2 의 size 매핑 (aspect → API size 문자열).
    # OpenAI 지원 사이즈: 1024x1024, 1024x1536, 1536x1024 (2025-05 기준)
    _SIZE_BY_ASPECT = {
        "9:16": "1024x1536",
        "16:9": "1536x1024",
        "1:1": "1024x1024",
    }

    def __init__(
        self,
        api_key: str | None = None,
        client: Any | None = None,
    ) -> None:
        if client is not None:
            self._client = client
        else:
            self._client = OpenAI(api_key=api_key)

    def generate(
        self,
        prompt: str,
        aspect_ratio: str,
        quality: str,
    ) -> bytes:
        if quality not in self.QUALITIES:
            raise ValueError(
                f"지원하지 않는 quality: {quality!r} (가능: {self.QUALITIES})"
            )
        if aspect_ratio not in self.ASPECT_RATIOS:
            raise ValueError(
                f"지원하지 않는 aspect_ratio: {aspect_ratio!r} "
                f"(가능: {self.ASPECT_RATIOS})"
            )

        size = self._SIZE_BY_ASPECT[aspect_ratio]
        try:
            response = self._client.images.generate(
                model="gpt-image-2",
                prompt=prompt,
                size=size,
                quality=quality,
                n=1,
            )
        except Exception as e:
            raise ImageGenerationError(str(e)) from e

        try:
            # gpt-image-2 는 response_format 파라미터 없이도 b64_json 을 기본 반환.
            b64 = response.data[0].b64_json
        except (AttributeError, IndexError) as e:
            raise ImageGenerationError(
                f"응답에서 b64_json 을 찾지 못함: {e}"
            ) from e

        return base64.b64decode(b64)

    def supported_qualities(self) -> list[str]:
        return list(self.QUALITIES)

    def supported_aspect_ratios(self) -> list[str]:
        return list(self.ASPECT_RATIOS)
