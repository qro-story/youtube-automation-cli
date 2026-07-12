"""script.md → ScriptDoc 파싱 (순수 함수)."""

from __future__ import annotations

import re
from dataclasses import dataclass

from yt_storyboarder.config import (
    SCENE_HEADER_PATTERN,
    SCENE_META_PATTERN,
    TRACEABILITY_PATTERN,
    VIDEO_META_PATTERN,
)


class ScriptParseError(ValueError):
    """script.md 형식 위반."""


@dataclass(frozen=True)
class SceneEntry:
    scene_idx: int
    label: str
    duration_s: int
    visual_hint_ko: str
    body: str


@dataclass(frozen=True)
class ScriptDoc:
    brief_id: str
    yt_scriptwriter_version: str | None
    target_length_s: int
    target_type: str
    style_tone: str
    title_line: str
    scenes: list[SceneEntry]


_TRACE_RE = re.compile(TRACEABILITY_PATTERN)
_VIDEO_META_RE = re.compile(VIDEO_META_PATTERN)
_SCENE_HEADER_RE = re.compile(SCENE_HEADER_PATTERN)
_SCENE_META_RE = re.compile(SCENE_META_PATTERN)


def parse_script(markdown: str) -> ScriptDoc:
    """script.md 텍스트 → ScriptDoc.

    형식 위반 시 ScriptParseError(reason).
    """
    if not markdown.strip():
        raise ScriptParseError("script.md 가 비어 있다")

    lines = markdown.splitlines()

    # 1) 첫 줄 traceability
    trace_m = _TRACE_RE.match(lines[0])
    if not trace_m:
        raise ScriptParseError(
            f"첫 줄이 traceability 주석 형식이 아니다: {lines[0]!r}"
        )
    brief_id = trace_m.group("brief_id")
    yt_scriptwriter_version = trace_m.group("version")

    # 2) H1 한 줄 (빈 줄 건너뛰며 첫 # 라인 찾기)
    title_line: str | None = None
    h1_idx: int | None = None
    for i, ln in enumerate(lines[1:], start=1):
        if not ln.strip():
            continue
        if ln.startswith("# ") and not ln.startswith("## "):
            title_line = ln[2:].strip()
            h1_idx = i
            break
        # 첫 비어있지 않은 줄이 H1 이 아니면 위반
        raise ScriptParseError(f"H1 헤더가 없다 (첫 비어있지 않은 줄: {ln!r})")
    if title_line is None or h1_idx is None:
        raise ScriptParseError("H1 헤더가 없다")

    # 3) 영상 메타 주석 (H1 다음 빈 줄 후 첫 비어있지 않은 줄)
    target_length_s: int | None = None
    target_type: str | None = None
    style_tone: str | None = None
    video_meta_idx: int | None = None
    for i in range(h1_idx + 1, len(lines)):
        ln = lines[i]
        if not ln.strip():
            continue
        m = _VIDEO_META_RE.match(ln)
        if not m:
            raise ScriptParseError(
                f"영상 메타 주석이 H1 다음에 와야 한다 (실제: {ln!r})"
            )
        target_length_s = int(m.group("target_length_s"))
        target_type = m.group("target_type")
        style_tone = m.group("style_tone").strip()
        video_meta_idx = i
        break
    if video_meta_idx is None:
        raise ScriptParseError("영상 메타 주석이 없다")

    # 4) 씬 추출
    scenes = _extract_scenes(lines, video_meta_idx + 1)
    if not scenes:
        raise ScriptParseError("씬이 0개다")

    # 5) scene_idx 가 1, 2, 3, ... 으로 연속인지 검증
    expected = list(range(1, len(scenes) + 1))
    actual = [s.scene_idx for s in scenes]
    if actual != expected:
        raise ScriptParseError(
            f"scene_idx 가 1부터 연속이 아니다 (expected={expected}, actual={actual})"
        )

    return ScriptDoc(
        brief_id=brief_id,
        yt_scriptwriter_version=yt_scriptwriter_version,
        target_length_s=target_length_s,
        target_type=target_type,
        style_tone=style_tone,
        title_line=title_line,
        scenes=scenes,
    )


def _extract_scenes(lines: list[str], start: int) -> list[SceneEntry]:
    scenes: list[SceneEntry] = []
    i = start
    while i < len(lines):
        line = lines[i]
        header_m = _SCENE_HEADER_RE.match(line)
        if not header_m:
            i += 1
            continue
        scene_idx = int(header_m.group("scene_idx"))
        label = header_m.group("label").strip()

        # 다음 비어있지 않은 라인이 씬 메타여야 함
        meta_idx = i + 1
        while meta_idx < len(lines) and not lines[meta_idx].strip():
            meta_idx += 1
        if meta_idx >= len(lines):
            raise ScriptParseError(
                f"Scene {scene_idx} 헤더 다음에 메타 주석이 없다"
            )
        meta_m = _SCENE_META_RE.match(lines[meta_idx])
        if not meta_m:
            raise ScriptParseError(
                f"Scene {scene_idx} 의 씬 메타 주석이 잘못됐다: {lines[meta_idx]!r}"
            )
        duration_s = int(meta_m.group("duration_s"))
        visual_hint_ko = meta_m.group("visual_hint").strip()

        # 본문은 메타 다음 라인부터 다음 ## Scene 직전까지
        body_start = meta_idx + 1
        body_end = body_start
        while body_end < len(lines) and not _SCENE_HEADER_RE.match(lines[body_end]):
            body_end += 1
        body = "\n".join(lines[body_start:body_end]).strip()

        scenes.append(
            SceneEntry(
                scene_idx=scene_idx,
                label=label,
                duration_s=duration_s,
                visual_hint_ko=visual_hint_ko,
                body=body,
            )
        )
        i = body_end

    return scenes
