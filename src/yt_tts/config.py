"""yt-tts 상수: TTL, 경로, version, 기본값, 검증 한계."""

from datetime import timedelta
from pathlib import Path

from yt_tts import __version__

VERSION = __version__

# 캐시
CACHE_DB_PATH = Path("data/stage3_cache.db")
AUDIO_CACHE_DIR = Path("data/stage3_cache/audio")  # mp3 파일 저장 (DB blob 비효율)

CACHE_TTL = {
    "tts_openai":    timedelta(days=30),
    "align_whisper": timedelta(days=30),
}

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage3")

# OpenAI 호출 옵션
OPENAI_TIMEOUT_S = 120
OPENAI_RETRIES = 2  # rate limit 등 일시 오류 재시도

# 기본 TTS 옵션 (사용자가 cli flag 로 override 가능)
DEFAULT_VOICE = "nova"
DEFAULT_MODEL = "tts-1"
DEFAULT_SPEED = 1.0

# Whisper alignment 옵션
DEFAULT_LANGUAGE = "ko"
WHISPER_MODEL = "whisper-1"  # gpt-4o-transcribe 계열은 verbose_json + word timestamps 미지원
WHISPER_PROMPT_MAX_CHARS = 800       # Whisper prompt 토큰 한도 안전 마진
ALIGNMENT_MIN_CONFIDENCE = 0.6       # 미달 시 segment fallback

# 길이 검증 임계값 (±%)
LENGTH_DELTA_WARN_PCT = 15.0

# 자막 segment 길이 가이드
SUBTITLE_KOREAN_CHARS_MAX = 15
SUBTITLE_LATIN_CHARS_MAX = 35
