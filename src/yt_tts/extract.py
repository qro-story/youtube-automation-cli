"""script.md → plain text + 메타 추출."""

import re


# 트레이서빌리티 주석에서 brief_id 추출
_TRACE_RE = re.compile(r"brief:\s*(?P<brief_id>[\w\d._-]+)")

# 영상 메타 주석
_VIDEO_META_RE = re.compile(
    r"<!--\s*target_length_s:\s*(?P<target_length_s>\d+)"
    r"(?:,\s*target_type:\s*(?P<target_type>\w+))?"
    r"(?:,\s*style_tone:\s*(?P<style_tone>[^>]+?))?\s*-->"
)

# 씬 메타 주석
_SCENE_META_RE = re.compile(r"<!--\s*duration_s:\s*(?P<duration_s>\d+)")

# 씬 헤더 — "## Scene N" 또는 "## Scene N — 제목" 형태
_SCENE_HEADER_RE = re.compile(r"^##\s+Scene\s+\d+", re.MULTILINE)


class EmptyScriptError(ValueError):
    """script.md 의 본문이 비어 있다 (헤더/주석만)."""


def extract_plain_text(markdown: str) -> tuple[str, dict]:
    """script.md → (plain_text, meta).

    plain_text: 헤더/주석 제외 본문만 연결한 문자열.
    meta keys: brief_id, target_length_s, target_type, style_tone,
               scene_count, scene_durations, char_count.
    """
    lines = markdown.splitlines()

    # 본문 추출 — 헤더/주석/빈 줄 제외 후 단락별 합치기
    body_lines: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            # 단락 구분자 — body 에 빈 줄 보존
            body_lines.append("")
            continue
        if stripped.startswith("#"):  # H1, H2 등 헤더
            continue
        if stripped.startswith("<!--") and stripped.endswith("-->"):
            continue
        body_lines.append(stripped)

    # 단락 단위로 합침 — 같은 단락 내 줄은 공백 한 칸으로
    paragraphs: list[str] = []
    current: list[str] = []
    for ln in body_lines:
        if ln:
            current.append(ln)
        elif current:
            paragraphs.append(" ".join(current))
            current = []
    if current:
        paragraphs.append(" ".join(current))

    plain_text = "\n\n".join(paragraphs).strip()

    if not plain_text:
        raise EmptyScriptError("script.md 의 본문이 비어 있다 (헤더/주석만)")

    # brief_id
    trace_match = _TRACE_RE.search(markdown)
    brief_id = trace_match.group("brief_id") if trace_match else None

    # 영상 메타
    target_length_s: int | None = None
    target_type: str | None = None
    style_tone: str | None = None
    video_meta_match = _VIDEO_META_RE.search(markdown)
    if video_meta_match:
        target_length_s = int(video_meta_match.group("target_length_s"))
        target_type = video_meta_match.group("target_type")
        st = video_meta_match.group("style_tone")
        if st:
            style_tone = st.strip()

    # 씬 메타 — 모든 씬의 duration_s
    scene_durations = [
        int(m.group("duration_s")) for m in _SCENE_META_RE.finditer(markdown)
    ]

    char_count = sum(1 for ch in plain_text if not ch.isspace())

    meta = {
        "brief_id": brief_id,
        "target_length_s": target_length_s,
        "target_type": target_type,
        "style_tone": style_tone,
        "scene_count": len(scene_durations),
        "scene_durations": scene_durations,
        "char_count": char_count,
    }
    return plain_text, meta


def extract_scenes(markdown: str) -> list[dict]:
    """script.md → per-scene 텍스트 목록.

    반환: [{"scene_index": 1, "text": "...", "char_count": N}, ...]
    씬 헤더(## Scene N)를 기준으로 분할하며, 헤더·주석·빈 줄은 제외한다.
    씬이 감지되지 않으면 전체 텍스트를 단일 씬으로 반환한다.
    """
    # 씬 헤더 위치 수집
    headers = list(_SCENE_HEADER_RE.finditer(markdown))

    def _body_from_block(block: str) -> str:
        """씬 블록 텍스트에서 헤더/주석/빈 줄 제거 후 본문 반환."""
        lines = block.splitlines()
        body_lines: list[str] = []
        for line in lines:
            stripped = line.strip()
            if not stripped:
                body_lines.append("")
                continue
            if stripped.startswith("#"):
                continue
            if stripped.startswith("<!--") and stripped.endswith("-->"):
                continue
            body_lines.append(stripped)

        paragraphs: list[str] = []
        current: list[str] = []
        for ln in body_lines:
            if ln:
                current.append(ln)
            elif current:
                paragraphs.append(" ".join(current))
                current = []
        if current:
            paragraphs.append(" ".join(current))
        return "\n\n".join(paragraphs).strip()

    if not headers:
        # 씬 헤더 없으면 전체를 단일 씬으로
        text = _body_from_block(markdown)
        char_count = sum(1 for ch in text if not ch.isspace())
        return [{"scene_index": 1, "text": text, "char_count": char_count}]

    scenes: list[dict] = []
    for i, header in enumerate(headers):
        start = header.start()
        end = headers[i + 1].start() if i + 1 < len(headers) else len(markdown)
        block = markdown[start:end]
        text = _body_from_block(block)
        char_count = sum(1 for ch in text if not ch.isspace())
        scenes.append({
            "scene_index": i + 1,
            "text": text,
            "char_count": char_count,
        })
    return scenes
