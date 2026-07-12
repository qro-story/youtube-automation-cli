"""yt-editor 상수: VERSION, 기본 fps/quality/aspect, 출력/Remotion 경로."""

from pathlib import Path

from yt_editor import __version__

VERSION = __version__
META_SCHEMA_VERSION = "1.0"

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage6")
DEFAULT_STAGE3_OUTPUT_ROOT = Path("output/stage3")

# Remotion 프로젝트
DEFAULT_REMOTION_DIR = Path("remotion")
REMOTION_COMPOSITION_ID = "MainVideo"

# 출력 포맷
DEFAULT_FPS = 30
DEFAULT_ASPECT = "9:16"
SUPPORTED_ASPECTS = ("9:16", "16:9")

# 해상도 (aspect 별)
RESOLUTIONS_FINAL = {
    "9:16": (1080, 1920),
    "16:9": (1920, 1080),
}
RESOLUTIONS_DRAFT = {
    "9:16": (720, 1280),
    "16:9": (1280, 720),
}

# 품질
DEFAULT_QUALITY = "final"
SUPPORTED_QUALITIES = ("draft", "final")
CRF_FINAL = 18  # h264 권장 시각 무손실
CRF_DRAFT = 28  # 빠른 미리보기

# 외부 바이너리 후보 이름 (PATH 검색)
REQUIRED_BINARIES = ("node", "npx", "ffprobe")

# brief_id → 디렉토리명 sanitize (다른 stage 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"
