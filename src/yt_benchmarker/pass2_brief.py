"""Pass 2: generate next-video brief from Pass 1 patterns via Claude CLI."""

from __future__ import annotations

import json
from typing import Sequence

from yt_benchmarker.claude_runner import call_claude_json
from yt_benchmarker.config import DEFAULT_TARGET_LENGTH_S, PROMPTS_DIR
from yt_common.channel_context import render_channel_context_block


def _build_prompt(
    patterns: dict,
    candidates: Sequence[dict],
    source_query: str,
    target_length_s: int | None = DEFAULT_TARGET_LENGTH_S,
    instructions: str | None = None,
    channel_context: dict | None = None,
) -> str:
    system = (PROMPTS_DIR / "pass2_system.md").read_text(encoding="utf-8")
    user_template = (PROMPTS_DIR / "pass2_user.md.tmpl").read_text(encoding="utf-8")

    top_5 = sorted(
        candidates,
        key=lambda c: c.get("scores", {}).get("outlier_score", 0),
        reverse=True,
    )[:5]

    top_summary = [
        {
            "video_id": c["video_id"],
            "title": c.get("title", ""),
            "description": c.get("description", ""),
            "outlier_score": c.get("scores", {}).get("outlier_score", 0),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
        }
        for c in top_5
    ]

    user = user_template.format(
        source_query=source_query,
        patterns_json=json.dumps(patterns, ensure_ascii=False, indent=2),
        top_candidates_summary=json.dumps(top_summary, ensure_ascii=False, indent=2),
    )

    # 기본/명시 target_length 가 있으면 system prompt 의
    # "후보 평균 길이 근처" 룰을 override. None 을 명시하면 기존 동작.
    if target_length_s is not None:
        target_type = "short" if target_length_s <= 60 else "long"
        user += (
            f"\n\n## 강제 target_length\n\n"
            f"- 반드시 `video_proposal.target_length_seconds` = "
            f"**{target_length_s}** 로 설정하라. 후보 평균 길이는 무시.\n"
            f"- `video_proposal.target_type` = `{target_type}` 로 설정.\n"
            f"- `structure[].duration_s` 합계도 정확히 {target_length_s}초 ± 5%.\n"
        )

    channel_block = render_channel_context_block(
        channel_context,
        stage="benchmarker",
    )
    if channel_block:
        user += (
            "\n\n"
            f"{channel_block}"
            "\n이 ChannelContext 는 topic angle, title pattern, retention 판단에 반영하되 "
            "후보 영상 근거를 대체하지 말라.\n"
        )

    if instructions:
        user += (
            f"\n\n## 사용자 추가 지시사항\n\n"
            f"이전 brief 를 참고하되, 사용자가 다음 변경을 명시했다. 이 지시를 최우선으로 반영하라:\n\n"
            f"{instructions}\n"
        )

    return f"{system}\n\n---\n\n{user}"


def generate_brief(
    patterns: dict,
    candidates: Sequence[dict],
    source_query: str,
    target_length_s: int | None = DEFAULT_TARGET_LENGTH_S,
    instructions: str | None = None,
    channel_context: dict | None = None,
) -> dict:
    """Run Pass 2 brief generation. Not cached (creative output).

    target_length_s 기본값은 180초이며, None 을 명시하면 LLM 의
    평균-길이 추정을 사용한다.

    instructions 가 주어지면 prompt 에 사용자 지시사항 block 을 추가해
    원래 brief 와 다른 방향으로 재생성하도록 유도. 호출 측에서 이전
    brief 의 텍스트를 함께 넘기고 싶으면 instructions 안에 직접 인용.
    """
    prompt = _build_prompt(
        patterns,
        candidates,
        source_query,
        target_length_s=target_length_s,
        instructions=instructions,
        channel_context=channel_context,
    )
    return call_claude_json(prompt)
