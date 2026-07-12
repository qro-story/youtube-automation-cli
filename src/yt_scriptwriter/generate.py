"""script.md 생성 — Claude CLI oneshot 호출 + 캐싱 + strategy dispatch."""

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from yt_benchmarker.claude_runner import call_claude
from yt_common.channel_context import render_channel_context_block
from yt_scriptwriter import config, render

Strategy = Literal["oneshot", "per_scene", "hybrid"]

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"


class OutputMarkerError(RuntimeError):
    """Claude 응답에 <output>...</output> 마커가 없다."""


def input_hash(brief: dict, channel_context: dict | None = None) -> str:
    """brief + 현재 prompt 파일 내용의 SHA256 hex digest.

    prompt (system.md / user.md.tmpl) 가 변경되면 캐시가 자동 invalidate
    되어 새 가이드 (예: 한국어 발화 속도 5~6자/s) 가 반영된 결과를 받는다.
    """
    canonical = json.dumps(brief, sort_keys=True, ensure_ascii=False)
    canonical_context = json.dumps(
        channel_context or {},
        sort_keys=True,
        ensure_ascii=False,
    )
    system, user_tmpl = _load_prompts()
    composite = f"{canonical}\x1f{canonical_context}\x1f{system}\x1f{user_tmpl}"
    return hashlib.sha256(composite.encode("utf-8")).hexdigest()


def extract_output_marker(response: str) -> str:
    """<output>...</output> 사이 마크다운 추출."""
    m = re.search(r"<output>\s*(.+?)\s*</output>", response, re.DOTALL)
    if not m:
        raise OutputMarkerError("응답에 <output>...</output> 마커가 없다")
    return m.group(1).strip()


def _load_prompts() -> tuple[str, str]:
    system = (PROMPTS_DIR / "system.md").read_text(encoding="utf-8")
    user_tmpl = (PROMPTS_DIR / "user.md.tmpl").read_text(encoding="utf-8")
    return system, user_tmpl


def render_user_prompt(brief: dict, channel_context: dict | None = None) -> str:
    """user.md.tmpl 렌더 — brief_json + sample_title 치환."""
    _, user_tmpl = _load_prompts()
    rendered = user_tmpl.format(
        brief_json=json.dumps(brief, ensure_ascii=False, indent=2),
        sample_title=brief.get("video_proposal", {}).get(
            "title_primary", "<제목>"
        ),
    )
    channel_block = render_channel_context_block(
        channel_context,
        stage="scriptwriter",
    )
    if channel_block:
        rendered += (
            "\n\n"
            f"{channel_block}"
            "\n이 ChannelContext 는 목소리, 첫 15초 도입, retention 목표에 반영하라. "
            "brief 의 사실관계와 구조를 대체하지 말라.\n"
        )
    return rendered


def _build_prompt(
    brief: dict,
    strengthen: bool = False,
    instructions: str | None = None,
    channel_context: dict | None = None,
) -> str:
    """system + user prompt 결합. strengthen=True 면 형식 강조 안내 추가.

    instructions: 사용자가 제공한 추가 지시사항을 prompt 끝에 주입.
    """
    system, _ = _load_prompts()
    user = render_user_prompt(brief, channel_context=channel_context)
    parts = [system, "", user]
    if strengthen:
        parts.append(
            "\n\n[중요] 이전 응답이 형식 규약을 어겼다. 다음을 엄수:\n"
            "1. 응답 전체를 <output> 와 </output> 마커로 감쌀 것\n"
            "2. <output> 안에는 마크다운만. <parameter>, <function>, <tool>, "
            "기타 XML/태그 절대 사용 금지\n"
            "3. 첫 줄은 # H1 (제목), 두 번째 빈 줄, 세 번째 줄은 영상 메타 주석\n"
            "4. 각 ## Scene N 헤더 다음 라인에 즉시 씬 메타 주석 (빈 줄 없이)"
        )
    if instructions:
        parts.append(
            "\n\n## 사용자 추가 지시사항\n\n"
            "이전 script 를 참고하되, 사용자가 다음 변경을 명시했다. 이 지시를 "
            "최우선으로 반영하라:\n\n"
            f"{instructions}\n"
        )
    return "\n\n".join(parts)


def _compute_meta(
    brief: dict,
    markdown: str,
    *,
    cache_hit: bool,
    input_hash_value: str,
) -> dict:
    durations = render.parse_scene_durations(markdown)
    duration_sum = sum(durations)
    target_length = brief.get("video_proposal", {}).get("target_length_seconds", 0)
    delta_pct = (
        round((duration_sum - target_length) / target_length * 100, 1)
        if target_length
        else None
    )
    return {
        "brief_id": brief.get("brief_id"),
        "generated_at": datetime.now(timezone.utc).isoformat().replace(
            "+00:00", "Z"
        ),
        "yt_scriptwriter_version": config.VERSION,
        "strategy": "oneshot",
        "scene_count": len(durations),
        "duration_seconds_sum": duration_sum,
        "char_count": render.count_body_chars(markdown),
        "target_length_s": target_length,
        "length_delta_pct": delta_pct,
        "cache_hit": cache_hit,
        "input_hash": input_hash_value,
    }


def _generate_oneshot(
    brief: dict,
    cache,
    skip_cache: bool,
    instructions: str | None = None,
    channel_context: dict | None = None,
) -> tuple[str, dict]:
    h = input_hash(brief, channel_context=channel_context)
    cache_ns = "script_oneshot"

    if instructions is not None:
        skip_cache = True

    if not skip_cache:
        cached = cache.get(cache_ns, h)
        if cached is not None:
            md = cached["markdown"]
            meta = {**cached["meta"], "cache_hit": True}
            return md, meta

    # Claude 호출 (1회 + 마커 누락 / 형식 검증 실패 시 재시도 1회)
    last_err: Exception | None = None
    response = ""
    full_md: str | None = None
    for attempt in range(config.CLAUDE_RETRIES + 1):
        prompt = _build_prompt(
            brief,
            strengthen=(attempt > 0),
            instructions=instructions,
            channel_context=channel_context,
        )
        response = call_claude(prompt, timeout_s=config.CLAUDE_TIMEOUT_S)
        try:
            body = extract_output_marker(response)
        except OutputMarkerError as e:
            last_err = e
            continue

        generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        candidate_md = render.add_traceability_header(
            body,
            version=config.VERSION,
            brief_id=brief.get("brief_id", "unknown"),
            generated_at=generated_at,
        )
        try:
            render.validate_script_format(candidate_md, brief)
        except render.ScriptFormatError as e:
            last_err = e
            continue

        full_md = candidate_md
        break
    else:
        # 재시도 후에도 실패: 원래 예외 종류를 보존해 다시 raise
        raise type(last_err)(
            f"재시도 후에도 실패: {last_err} | 마지막 응답={response[:500]!r}"
        ) from last_err

    assert full_md is not None  # for/else 가 break 하면 보장

    meta = _compute_meta(
        brief, full_md, cache_hit=False, input_hash_value=h
    )

    if not skip_cache:
        cache.set(
            cache_ns, h,
            {"markdown": full_md, "meta": meta},
            config.CACHE_TTL["script_oneshot"],
        )

    return full_md, meta


def generate_script(
    brief: dict,
    cache,
    strategy: Strategy = "oneshot",
    skip_cache: bool = False,
    instructions: str | None = None,
    channel_context: dict | None = None,
) -> tuple[str, dict]:
    """brief → (script_markdown, meta_dict).

    strategy:
      - oneshot: 1회 LLM 호출로 전체 대본 생성 (POC)
      - per_scene / hybrid: 향후 추가, 지금은 NotImplementedError
    instructions: 사용자가 제공한 추가 지시사항을 prompt 끝에 주입.
    """
    if strategy == "oneshot":
        return _generate_oneshot(
            brief,
            cache,
            skip_cache,
            instructions=instructions,
            channel_context=channel_context,
        )
    raise NotImplementedError(f"strategy={strategy} 아직 미구현")
