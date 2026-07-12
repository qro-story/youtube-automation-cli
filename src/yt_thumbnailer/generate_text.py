"""Claude CLI 로 텍스트 후보 + image_prompt 생성."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from yt_thumbnailer import config
from yt_thumbnailer.load import BriefDoc, ScriptDoc
from yt_common.channel_context import render_channel_context_block

PROMPTS_DIR = Path(__file__).parent / "prompts"


class TextGenerationError(RuntimeError):
    """Claude CLI 호출 또는 응답 검증 실패."""


_MARKER_RE = re.compile(r"<output>\s*(?P<body>.+?)\s*</output>", re.DOTALL)


def extract_marker_json(text: str) -> dict[str, Any]:
    """`<output>...</output>` 사이의 JSON 추출."""
    m = _MARKER_RE.search(text)
    if not m:
        raise TextGenerationError("응답에 <output>...</output> 마커가 없다")
    body = m.group("body").strip()
    try:
        return json.loads(body)
    except json.JSONDecodeError as e:
        raise TextGenerationError(f"마커 안 JSON parse 실패: {e}") from e


def render_user_prompt(
    brief: BriefDoc,
    script: ScriptDoc,
    *,
    variants: int,
    channel_context: dict[str, Any] | None = None,
) -> str:
    """user.tmpl 변수 치환."""
    tmpl = (PROMPTS_DIR / "user.tmpl").read_text(encoding="utf-8")
    bullets = "\n".join(f"- {p}" for p in brief.key_talking_points) or "- (none)"

    replacements = {
        "{{brief.proposed_title}}": brief.proposed_title,
        "{{brief.hook}}": brief.hook,
        "{{brief.topic_angle}}": brief.topic_angle,
        "{{brief.key_talking_points_bulleted}}": bullets,
        "{{script.h1}}": script.h1,
        "{{script.style_tone}}": script.style_tone,
        "{{script.scene1_text}}": script.scene1_text,
        "{{variants}}": str(variants),
    }
    out = tmpl
    for k, v in replacements.items():
        out = out.replace(k, v)
    channel_block = render_channel_context_block(
        channel_context,
        stage="thumbnailer",
    )
    if channel_block:
        out += (
            "\n\n"
            f"{channel_block}"
            "\nUse this only for title/thumbnail packaging choices. "
            "Do not create a director report or rewrite the script.\n"
        )
    return out


def _validate_payload(payload: dict[str, Any], *, variants: int) -> None:
    """JSON 형식 검증."""
    if not isinstance(payload.get("main_text"), list):
        raise TextGenerationError("main_text 가 list 가 아님")
    if len(payload["main_text"]) != config.MAIN_TEXT_COUNT:
        raise TextGenerationError(
            f"main_text 길이 = {len(payload['main_text'])}, "
            f"기대 {config.MAIN_TEXT_COUNT}"
        )
    if not isinstance(payload.get("sub_label"), list):
        raise TextGenerationError("sub_label 가 list 가 아님")
    if len(payload["sub_label"]) != config.SUB_LABEL_COUNT:
        raise TextGenerationError(
            f"sub_label 길이 = {len(payload['sub_label'])}, "
            f"기대 {config.SUB_LABEL_COUNT}"
        )
    prompts = payload.get("image_prompts")
    if not isinstance(prompts, list):
        raise TextGenerationError("image_prompts 가 list 가 아님")
    if len(prompts) != variants:
        raise TextGenerationError(
            f"image_prompts 길이 = {len(prompts)}, 기대 variants={variants}"
        )
    for i, p in enumerate(prompts, 1):
        if not isinstance(p, dict):
            raise TextGenerationError(f"image_prompts[{i}] 가 dict 가 아님")
        if not p.get("concept_label"):
            raise TextGenerationError(f"image_prompts[{i}].concept_label 누락")
        if not p.get("image_prompt"):
            raise TextGenerationError(f"image_prompts[{i}].image_prompt 누락")


def _call_claude(user_prompt: str) -> str:
    """claude CLI subprocess 호출. stdout 반환."""
    if not shutil.which("claude"):
        raise TextGenerationError(
            "claude CLI 가 PATH 에 없다. 설치 필요."
        )

    system_prompt = (PROMPTS_DIR / "system.md").read_text(encoding="utf-8")

    cmd = ["claude", "-p", user_prompt, "--system-prompt", system_prompt]
    if config.CLAUDE_MODEL:
        cmd += ["--model", config.CLAUDE_MODEL]

    try:
        cp = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=config.CLAUDE_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired as e:
        raise TextGenerationError(
            f"claude CLI timeout after {config.CLAUDE_TIMEOUT_S}s"
        ) from e
    if cp.returncode != 0:
        raise TextGenerationError(
            f"claude CLI exit {cp.returncode}: {cp.stderr.strip()[:200]}"
        )
    return cp.stdout


def generate_text_candidates(
    brief: BriefDoc,
    script: ScriptDoc,
    *,
    variants: int,
    channel_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Claude CLI 호출 → 텍스트 후보 + image_prompts 반환. retry 1회."""
    user_prompt = render_user_prompt(
        brief,
        script,
        variants=variants,
        channel_context=channel_context,
    )

    last_err: Exception | None = None
    for attempt in range(config.RETRIES + 1):
        try:
            stdout = _call_claude(user_prompt)
            payload = extract_marker_json(stdout)
            _validate_payload(payload, variants=variants)
            return payload
        except TextGenerationError as e:
            last_err = e
            if attempt < config.RETRIES:
                continue
            raise
    raise TextGenerationError(f"unreachable: {last_err}")
