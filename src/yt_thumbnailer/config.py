"""yt-thumbnailer 상수: VERSION, 스키마, 캐시, 기본값, 비용 단가."""

from datetime import timedelta
from pathlib import Path

from yt_thumbnailer import __version__

VERSION = __version__

# manifest.json 의 schema_version
MANIFEST_SCHEMA_VERSION = "1.0"

# text_candidates.json 의 schema_version
TEXT_CANDIDATES_SCHEMA_VERSION = "1.0"

# Claude CLI 프롬프트 템플릿 버전 (캐시 키에 포함)
PROMPT_TEMPLATE_VERSION = "v1"

# 캐시
CACHE_DB_PATH = Path("data/stage7_cache.db")
IMAGES_CACHE_DIR = Path("data/stage7_cache/images")
CACHE_NAMESPACE_TEXT = "text_candidates_claude"
CACHE_NAMESPACE_IMAGE = "image_gpt_image_2"
CACHE_TTL_TEXT = timedelta(days=7)
CACHE_TTL_IMAGE = timedelta(days=30)

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage7")

# 기본 엔진/품질
DEFAULT_ENGINE = "gpt-image-2"
DEFAULT_QUALITY = "medium"
SUPPORTED_QUALITIES = ("low", "medium", "high", "auto")
SUPPORTED_ENGINES = ("gpt-image-2",)  # 향후 dalle3 / flux / grok 추가

# 텍스트 후보 갯수
MAIN_TEXT_COUNT = 5
SUB_LABEL_COUNT = 3

# variant
DEFAULT_VARIANTS = 3
MIN_VARIANTS = 1
MAX_VARIANTS = 8

# 출력 사이즈 (gpt-image-2 native 16:9)
ASPECT_RATIO = "16:9"
SIZE = "1536x1024"

# 호출 옵션
RETRY_BACKOFFS_S = (1.0, 2.0)
RETRIES = 1  # 통합 retry (Claude CLI / gpt-image-2 둘 다 한 번씩)

# 비용 단가 (gpt-image-2)
COST_USD_PER_IMAGE = {
    "low": 0.04,
    "medium": 0.10,
    "high": 0.35,
    "auto": 0.10,
}

# brief_id → 디렉토리명 sanitize (Stage 2/4/5 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"

# Claude CLI 호출 옵션
CLAUDE_TIMEOUT_S = 120
CLAUDE_MODEL = None  # None = claude CLI 기본 모델
