"""Claude CLI oneshot 호출 + 마커 추출 + 캐시 + 통합 retry 1회."""

from __future__ import annotations

import json
import re
from hashlib import sha256
from importlib.resources import files

from yt_benchmarker.claude_runner import call_claude
from yt_scraper.cache import Cache
from yt_storyboarder.config import (
    ASPECT_BY_TARGET_TYPE,
    ASPECT_DEFAULT,
    CACHE_NAMESPACE,
    CACHE_TTL,
    CLAUDE_RETRIES,
    CLAUDE_TIMEOUT_S,
    PROMPTS_PACKAGE,
    SYSTEM_PROMPT_FILE,
    USER_PROMPT_TEMPLATE_FILE,
)
from yt_storyboarder.extract import ScriptDoc
from yt_storyboarder.validate import StoryboardFormatError, validate_storyboard


class OutputMarkerError(RuntimeError):
    """Claude 응답에서 <output>...</output> 마커를 찾지 못함."""


_OUTPUT_RE = re.compile(r"<output>\s*(.+?)\s*</output>", re.DOTALL)


def aspect_for(target_type: str) -> str:
    return ASPECT_BY_TARGET_TYPE.get(target_type, ASPECT_DEFAULT)


def script_hash(script_text: str) -> str:
    return sha256(script_text.encode("utf-8")).hexdigest()


def _load_prompt(filename: str) -> str:
    return files(PROMPTS_PACKAGE).joinpath(filename).read_text(encoding="utf-8")


def build_prompt(doc: ScriptDoc, *, instructions: str | None = None) -> str:
    """system + user 프롬프트 합본. Claude CLI 단일 prompt 인자로 넘긴다.

    instructions 가 주어지면 prompt 끝에 "## 사용자 추가 지시사항" 블록을
    append 한다 — LLM 은 이전 storyboard 를 참고하되 사용자 지시를 최우선
    반영한다. (Stage 2 yt-scriptwriter 와 동일 형식.)
    """
    system_md = _load_prompt(SYSTEM_PROMPT_FILE)
    user_tmpl = _load_prompt(USER_PROMPT_TEMPLATE_FILE)

    aspect = aspect_for(doc.target_type)
    scenes_block = "\n\n".join(
        (
            f"### Scene {s.scene_idx} — {s.label}\n"
            f"- duration_s: {s.duration_s}\n"
            f"- visual_hint_ko: {s.visual_hint_ko}\n"
            f"- body (Korean):\n{_indent(s.body)}"
        )
        for s in doc.scenes
    )
    user_msg = user_tmpl.format(
        brief_id=doc.brief_id,
        target_length_s=doc.target_length_s,
        target_type=doc.target_type,
        style_tone=doc.style_tone,
        aspect_ratio=aspect,
        title_line=doc.title_line,
        scene_count=len(doc.scenes),
        scenes_block=scenes_block,
    )

    parts = [system_md, "---", user_msg]
    if instructions:
        parts.append(
            "## 사용자 추가 지시사항\n\n"
            "이전 storyboard 를 참고하되, 사용자가 다음 변경을 명시했다. "
            "이 지시를 최우선으로 반영하라 "
            "(scene 순서 / image_prompt 영문 / no-on-image-text 규칙은 절대 유지):\n\n"
            f"{instructions}\n"
        )
    return "\n\n".join(parts)


def _indent(text: str, prefix: str = "    ") -> str:
    return "\n".join(f"{prefix}{line}" for line in text.splitlines())


def _extract_output(response: str) -> dict:
    m = _OUTPUT_RE.search(response)
    if not m:
        raise OutputMarkerError(
            f"응답에서 <output>...</output> 마커를 찾지 못함. "
            f"excerpt: {response[:300]!r}"
        )
    return json.loads(m.group(1))


def generate_storyboard(
    doc: ScriptDoc,
    *,
    cache: Cache,
    skip_cache: bool = False,
    instructions: str | None = None,
    timeout_s: int = CLAUDE_TIMEOUT_S,
) -> tuple[dict, dict]:
    """ScriptDoc → (storyboard_dict, extras).

    extras keys: cache_hit (bool), retry_count (0 or 1).

    instructions 가 set 이면 자동으로 skip_cache 가 강제된다 — 사용자 지시는
    매번 다를 수 있으므로 cache hit 가 잘못된 결과를 돌려주는 것을 방지한다.
    """
    expected_idxs = [s.scene_idx for s in doc.scenes]
    expected_aspect = aspect_for(doc.target_type)

    effective_skip_cache = skip_cache or (instructions is not None)

    # 1) cache lookup — script_hash 단일 키
    raw_for_hash = _hashable_repr(doc)
    cache_key = sha256(raw_for_hash.encode("utf-8")).hexdigest()

    if not effective_skip_cache:
        cached = cache.get(CACHE_NAMESPACE, cache_key)
        if cached is not None:
            return cached["storyboard"], {"cache_hit": True, "retry_count": 0}

    # 2) Claude 호출 + 통합 retry 1회
    prompt = build_prompt(doc, instructions=instructions)
    last_err: Exception | None = None
    storyboard: dict | None = None
    retry_count = 0

    for attempt in range(CLAUDE_RETRIES + 1):
        try:
            response = call_claude(prompt, timeout_s=timeout_s)
            storyboard = _extract_output(response)
            validate_storyboard(
                storyboard,
                expected_scene_idxs=expected_idxs,
                expected_aspect_ratio=expected_aspect,
            )
            break
        except (OutputMarkerError, json.JSONDecodeError, StoryboardFormatError) as e:
            last_err = e
            if attempt < CLAUDE_RETRIES:
                retry_count += 1
                continue
            raise

    assert storyboard is not None  # for type checker

    # 3) cache write — instructions 가 있으면 안 씀
    if not effective_skip_cache:
        cache.set(
            CACHE_NAMESPACE,
            cache_key,
            {"storyboard": storyboard, "scene_count": len(storyboard["scenes"])},
            CACHE_TTL,
        )

    return storyboard, {"cache_hit": False, "retry_count": retry_count}


def _hashable_repr(doc: ScriptDoc) -> str:
    """ScriptDoc 의 핵심 필드를 deterministic 문자열로 직렬화 — 캐시 키 안정성."""
    parts = [
        f"brief_id={doc.brief_id}",
        f"target_length_s={doc.target_length_s}",
        f"target_type={doc.target_type}",
        f"style_tone={doc.style_tone}",
        f"title={doc.title_line}",
    ]
    for s in doc.scenes:
        parts.append(
            f"scene[{s.scene_idx}]:label={s.label}|dur={s.duration_s}"
            f"|hint={s.visual_hint_ko}|body={s.body}"
        )
    return "\n".join(parts)
