"""brief.json + script.md 로드 + 검증."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any


class BriefLoadError(RuntimeError):
    """brief.json 로드/검증 실패."""


class ScriptLoadError(RuntimeError):
    """script.md 로드/검증 실패."""


@dataclass(frozen=True)
class BriefDoc:
    """Stage 1 brief.json 의 핵심 필드."""

    brief_id: str
    proposed_title: str
    hook: str
    topic_angle: str
    key_talking_points: list[str]
    raw: dict[str, Any] = field(repr=False)


@dataclass(frozen=True)
class ScriptDoc:
    """Stage 2 script.md 의 핵심 필드."""

    brief_id: str
    h1: str
    scene1_text: str
    style_tone: str
    raw: str = field(repr=False)


def load_brief(text: str) -> BriefDoc:
    """brief.json 텍스트 → BriefDoc."""
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise BriefLoadError(f"brief.json JSON parse 실패: {e}") from e

    brief_id = data.get("brief_id")
    if not isinstance(brief_id, str) or not brief_id:
        raise BriefLoadError("brief_id 가 누락 또는 비어있음")

    vp = data.get("video_proposal") or {}
    # Stage 1 (yt-benchmarker) 의 실 산출물은 title_primary / hook_first_5s 사용.
    # proposed_title / hook 은 Stage 7 spec 초기 가정이었으나 실제와 불일치.
    # 양쪽 다 받되 Stage 1 schema 를 우선.
    proposed_title = vp.get("title_primary") or vp.get("proposed_title")
    if not isinstance(proposed_title, str) or not proposed_title:
        raise BriefLoadError(
            "video_proposal.title_primary (또는 proposed_title) 누락"
        )

    hook = vp.get("hook_first_5s") or vp.get("hook") or ""
    topic_angle = vp.get("topic_angle") or ""

    ktp = data.get("key_talking_points") or []
    if not isinstance(ktp, list):
        raise BriefLoadError("key_talking_points 가 list 가 아님")

    return BriefDoc(
        brief_id=brief_id,
        proposed_title=proposed_title,
        hook=hook,
        topic_angle=topic_angle,
        key_talking_points=[str(p) for p in ktp],
        raw=data,
    )


_HEADER_RE = re.compile(
    r"^<!--\s*yt-scriptwriter@[^/]+/\s*brief:\s*(?P<brief_id>[^/]+?)\s*/\s*generated:\s*[^>]+-->",
    re.MULTILINE,
)
_H1_RE = re.compile(r"^#\s+(?P<title>.+?)\s*$", re.MULTILINE)
_STYLE_TONE_RE = re.compile(r"style_tone:\s*(?P<tone>.+?)\s*-->")
_SCENE1_RE = re.compile(
    r"^##\s+Scene\s+1.*?\n(?:<!--[^>]*-->\s*\n)?\s*\n(?P<body>.+?)(?=\n##\s+Scene|\Z)",
    re.DOTALL | re.MULTILINE,
)


def load_script(text: str) -> ScriptDoc:
    """script.md → ScriptDoc."""
    header_m = _HEADER_RE.search(text)
    if not header_m:
        raise ScriptLoadError("script.md header (yt-scriptwriter 주석) 누락")
    brief_id = header_m.group("brief_id").strip()

    h1_m = _H1_RE.search(text)
    if not h1_m:
        raise ScriptLoadError("script.md H1 (영상 제목) 누락")
    h1 = h1_m.group("title").strip()

    tone_m = _STYLE_TONE_RE.search(text)
    style_tone = tone_m.group("tone").strip() if tone_m else ""

    s1_m = _SCENE1_RE.search(text)
    scene1_text = s1_m.group("body").strip() if s1_m else ""

    return ScriptDoc(
        brief_id=brief_id,
        h1=h1,
        scene1_text=scene1_text,
        style_tone=style_tone,
        raw=text,
    )
