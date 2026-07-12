"""yt-scriptwriter 상수: TTL, 경로, version, 길이 가이드."""

from datetime import timedelta
from pathlib import Path

from yt_scriptwriter import __version__

VERSION = __version__

# 캐시
CACHE_DB_PATH = Path("data/stage2_cache.db")

CACHE_TTL = {
    "script_oneshot": timedelta(days=7),
}

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage2")

# Claude CLI 호출 옵션
CLAUDE_TIMEOUT_S = 300
CLAUDE_RETRIES = 1

# 길이 가이드 (한국어 발화 속도) — OpenAI tts-1 / tts-1-hd nova @ speed=1.0
# 실측: 825자 → 146.7s (E2E 검증). 약 5.6자/s. 보수적으로 5~6 자/s 가이드.
KOREAN_CHARS_PER_SECOND_LOW = 5
KOREAN_CHARS_PER_SECOND_HIGH = 6

# 트레이서빌리티 헤더 패턴 (regex)
TRACEABILITY_PATTERN = (
    r"^<!--\s*yt-scriptwriter@(?P<version>[\w\d.-]+)\s*/\s*"
    r"brief:\s*(?P<brief_id>[\w\d._-]+)\s*/\s*"
    r"generated:\s*(?P<generated_at>[\d\-T:Z+.]+)\s*-->$"
)

# 씬 메타 주석 패턴 (regex)
SCENE_META_PATTERN = (
    r"^<!--\s*duration_s:\s*(?P<duration_s>\d+)"
    r"(?:,\s*visual_hint:\s*(?P<visual_hint>[^>]+?))?\s*-->$"
)
