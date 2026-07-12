"""yt-storyboarder 상수: VERSION, 스키마, 캐시, 정규식, prompts 경로."""

from datetime import timedelta
from pathlib import Path

from yt_storyboarder import __version__

VERSION = __version__

# storyboard.json 의 schema_version (다운스트림 호환성 표시)
SCHEMA_VERSION = "1.0"

# 캐시 (script.md 내용이 같으면 결과 재사용)
CACHE_DB_PATH = Path("data/stage4_cache.db")
CACHE_NAMESPACE = "storyboard_oneshot"
CACHE_TTL = timedelta(days=7)

# 출력
DEFAULT_OUTPUT_DIR = Path("output/stage4")

# Claude CLI 호출 옵션
CLAUDE_TIMEOUT_S = 300
CLAUDE_RETRIES = 1  # 통합 retry 1회 (마커 + JSON + 검증)

# script.md 파싱용 정규식 (Stage 2 와 의도적으로 복제 — 디커플링 유지)
TRACEABILITY_PATTERN = (
    r"^<!--\s*yt-scriptwriter@(?P<version>[\w\d.-]+)\s*/\s*"
    r"brief:\s*(?P<brief_id>[\w\d._-]+)\s*/\s*"
    r"generated:\s*(?P<generated_at>[\d\-T:Z+.]+)\s*-->$"
)

VIDEO_META_PATTERN = (
    r"^<!--\s*target_length_s:\s*(?P<target_length_s>\d+)\s*,\s*"
    r"target_type:\s*(?P<target_type>\w+)\s*,\s*"
    r"style_tone:\s*(?P<style_tone>.+?)\s*-->$"
)

SCENE_HEADER_PATTERN = r"^##\s+Scene\s+(?P<scene_idx>\d+)\s+[—\-]+\s+(?P<label>.+?)\s*$"

SCENE_META_PATTERN = (
    r"^<!--\s*duration_s:\s*(?P<duration_s>\d+)\s*,\s*"
    r"visual_hint:\s*(?P<visual_hint>.+?)\s*-->$"
)

# aspect_ratio 매핑
ASPECT_BY_TARGET_TYPE = {
    "short": "9:16",
    "long": "16:9",
}
ASPECT_DEFAULT = "16:9"  # 알 수 없는 target_type → 16:9 fallback

# brief_id → 디렉토리명 sanitize (Stage 2 와 동일 규약)
BRIEF_ID_SAFE_REPLACE = r"[^\w._-]"

# prompts 디렉토리 (importlib.resources 로 접근)
PROMPTS_PACKAGE = "yt_storyboarder.prompts"
SYSTEM_PROMPT_FILE = "system.md"
USER_PROMPT_TEMPLATE_FILE = "user.md.tmpl"
