"""yt-imager 상수: VERSION, 스키마, 캐시, 기본값, 비용 단가."""

from datetime import timedelta
from pathlib import Path

from yt_imager import __version__

VERSION = __version__

# storyboard.json 의 schema_version 호환성 표시 (이번 스펙은 1.0)
EXPECTED_STORYBOARD_SCHEMA_VERSION = "1.0"

# manifest.json 의 schema_version (다운스트림 호환성 표시)
MANIFEST_SCHEMA_VERSION = "1.0"

# 캐시
CACHE_DB_PATH = Path("data/stage5_cache.db")
IMAGES_CACHE_DIR = Path("data/stage5_cache/images")
CACHE_NAMESPACE_GPT_IMAGE_2 = "image_gpt_image_2"
CACHE_TTL = timedelta(days=30)

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage5")

# 기본 엔진/품질
DEFAULT_ENGINE = "gpt-image-2"
DEFAULT_QUALITY = "medium"
SUPPORTED_QUALITIES = ("low", "medium", "high", "auto")
SUPPORTED_ENGINES = ("gpt-image-2",)  # 향후 dalle3 / flux / grok 추가

# 호출 옵션
RETRY_BACKOFFS_S = (1.0, 2.0)  # 첫 retry 1초 대기, 두 번째 retry 2초 대기 (현재 RETRIES=1 이라 첫 값만 쓰임)
RETRIES = 1                    # 통합 retry (rate limit/5xx/timeout 한 번씩)

# 비용 단가 (gpt-image-2 추정, 정확한 토큰 기반 가격은 향후 응답에서 추출)
COST_USD_PER_IMAGE = {
    "low": 0.04,
    "medium": 0.10,
    "high": 0.35,
    "auto": 0.10,  # auto 는 medium 추정으로 표시
}

# brief_id → 디렉토리명 sanitize (Stage 2/4 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"
