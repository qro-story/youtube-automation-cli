"""Threshold profiles, cache TTLs, and other constants."""

from datetime import timedelta
from pathlib import Path

# 1차 게이트 임계값 (type별 프로파일)
THRESHOLDS = {
    "long": {
        "min_views": 10_000,
        "min_likes": 100,
        "min_duration_s": 60,
        "max_duration_s": None,
    },
    "short": {
        "min_views": 100_000,
        "min_likes": 1_000,
        "min_duration_s": 0,
        "max_duration_s": 60,
    },
}

# Outlier 점수 계산
CHANNEL_AVG_SAMPLE_SIZE = 15  # 채널 uploads playlist 최근 N개
CHANNEL_AVG_EXCLUDE_DAYS = 7  # 최근 7일 영상은 평균에서 제외 (조회수 미성숙)

# 캐시 TTL
CACHE_TTL = {
    "channel_recent_avg": timedelta(days=3),
    "channel_metadata": timedelta(days=7),
    "video_stats": timedelta(hours=6),
}

# Quota 정책
DAILY_QUOTA_DEFAULT = 10_000
QUOTA_WARN_PCT = 0.80
QUOTA_REFUSE_PCT = 0.95

# 기본 검색 파라미터
DEFAULT_DAYS = 30
DEFAULT_TYPE = "all"  # long | short | all
DEFAULT_REGIONS = ["KR", "US"]
DEFAULT_TOP_N = 30
DEFAULT_RELEVANCE_LANGUAGE = {
    "KR": "ko",
    "US": "en",
}

# 검색 시 페이지당 가져올 결과 수 (search.list maxResults)
SEARCH_MAX_RESULTS_PER_PAGE = 50
SEARCH_MAX_PAGES = 2  # region/type당 최대 100개까지 (= 2페이지)

# 경로
DATA_DIR = Path("data")
OUTPUT_DIR = Path("output")
CACHE_DB_PATH = DATA_DIR / "cache.db"
