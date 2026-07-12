"""Configuration constants for yt_benchmarker."""

from datetime import timedelta
from pathlib import Path

# Cache
CACHE_DB_PATH = Path("data/stage1_cache.db")

CACHE_TTL = {
    "transcript":      timedelta(days=30),
    "transcript_digest": timedelta(days=30),
    "comments":        timedelta(hours=6),
    "pass1_patterns":  timedelta(days=7),
}

# Claude CLI
CLAUDE_CMD = "claude"  # PATH에서 찾음
CLAUDE_TIMEOUT_S = 300  # 5분
CLAUDE_RETRY = 1       # JSON 파싱 실패 시 재시도 횟수

# Transcripts
TRANSCRIPT_LANGUAGES = ["ko", "en"]  # 우선순위 순서
TRANSCRIPT_RETRY = 3
TRANSCRIPT_RETRY_DELAYS_S = [1, 2, 4]
TRANSCRIPT_DIRECT_MAX_CHARS = 2500
TRANSCRIPT_CHUNK_CHARS = 900
TRANSCRIPT_CHUNK_OVERLAP_CHARS = 120
TRANSCRIPT_EVIDENCE_CHUNKS_PER_VIDEO = 4

# Comments
DEFAULT_MAX_COMMENTS_PER_VIDEO = 15
COMMENTS_DAILY_QUOTA_DEFAULT = 1_000  # Stage 0과 별개로 사용량 추적

# Output
DEFAULT_OUTPUT_DIR = Path("output/stage1")
DEFAULT_TARGET_LENGTH_S = 180

# Prompts (패키지 내 prompts/ 디렉토리 기준)
PROMPTS_DIR = Path(__file__).parent / "prompts"
