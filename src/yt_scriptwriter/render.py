"""script.md 렌더 + 형식 검증 + 씬 메타 추출."""

import re

from yt_scriptwriter.config import (
    SCENE_META_PATTERN,
    TRACEABILITY_PATTERN,
)


class ScriptFormatError(ValueError):
    """script.md 형식 규약 위반."""


def add_traceability_header(
    body: str,
    version: str,
    brief_id: str,
    generated_at: str,
) -> str:
    """첫 줄에 yt-scriptwriter trace 주석 + 빈 줄 + 본문."""
    header = (
        f"<!-- yt-scriptwriter@{version} / "
        f"brief: {brief_id} / "
        f"generated: {generated_at} -->"
    )
    return f"{header}\n\n{body.lstrip()}"


def validate_script_format(markdown: str, brief: dict) -> None:
    """script.md 의 형식 규약을 검증. 위반 시 ScriptFormatError."""
    lines = markdown.splitlines()
    if not lines:
        raise ScriptFormatError("script.md 가 비어 있다")

    # 1. 첫 줄 traceability
    if not re.match(TRACEABILITY_PATTERN, lines[0]):
        raise ScriptFormatError(
            f"첫 줄이 traceability 주석 형식이 아니다: {lines[0]!r}"
        )

    # 2. H1 정확히 1개
    h1_lines = [ln for ln in lines if ln.startswith("# ") and not ln.startswith("## ")]
    if len(h1_lines) != 1:
        raise ScriptFormatError(f"H1 헤더는 정확히 1개여야 하는데 {len(h1_lines)}개 발견")

    # 3. Scene 헤더 개수 = brief.structure 길이
    expected_count = len(brief.get("structure", []))
    scene_lines = [
        i for i, ln in enumerate(lines) if ln.startswith("## Scene ")
    ]
    if len(scene_lines) != expected_count:
        raise ScriptFormatError(
            f"Scene 헤더 개수 mismatch: 마크다운 {len(scene_lines)}개 vs "
            f"brief {expected_count}개"
        )

    # 4. 각 Scene 헤더의 다음 라인이 메타 주석
    for idx in scene_lines:
        if idx + 1 >= len(lines):
            raise ScriptFormatError(f"Scene 헤더({lines[idx]!r}) 다음 라인 없음")
        next_line = lines[idx + 1]
        if not re.match(SCENE_META_PATTERN, next_line):
            raise ScriptFormatError(
                f"씬 메타 주석이 헤더 다음 라인에 없다: {next_line!r}"
            )


def parse_scene_durations(markdown: str) -> list[int]:
    """각 Scene 메타 주석에서 duration_s 추출."""
    out: list[int] = []
    for line in markdown.splitlines():
        m = re.match(SCENE_META_PATTERN, line)
        if m:
            out.append(int(m.group("duration_s")))
    return out


def count_body_chars(markdown: str) -> int:
    """본문 (헤더/메타 주석 제외) 글자 수 카운트.

    공백·줄바꿈은 제외해 의미 있는 글자 수만 센다.
    """
    n = 0
    for line in markdown.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            continue
        if stripped.startswith("<!--") and stripped.endswith("-->"):
            continue
        # 공백/탭 제외 글자 수
        n += sum(1 for ch in stripped if not ch.isspace())
    return n
