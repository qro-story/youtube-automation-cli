"""ChannelContext loading and prompt rendering helpers.

The app backend owns DB resolution in v1. Stage CLIs only consume a JSON
snapshot passed through ``--channel-context`` so local tests do not need app.db.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


class ChannelContextError(RuntimeError):
    """ChannelContext file is missing or malformed."""


def load_channel_context(path: str | Path | None) -> dict[str, Any] | None:
    """Load a ChannelContext JSON object.

    ``None`` means channel guidance is not configured for this CLI run and
    preserves the pre-v1 behavior.
    """
    if path is None:
        return None
    context_path = Path(path)
    if not context_path.exists():
        raise ChannelContextError(f"channel context file not found: {context_path}")
    try:
        data = json.loads(context_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise ChannelContextError(f"channel context JSON parse failed: {e}") from e
    if not isinstance(data, dict):
        raise ChannelContextError("channel context must be a JSON object")
    return data


def render_channel_context_block(
    context: dict[str, Any] | None,
    *,
    stage: str,
) -> str:
    """Return a compact prompt block for the requested stage."""
    if not context:
        return ""

    channel = _dict(context.get("channel"))
    profile = _dict(context.get("profile"))
    learning = _dict(context.get("learning_state"))

    display_name = channel.get("display_name") or channel.get("slug") or "unknown"
    slug = channel.get("slug") or "unknown"
    lines = [
        "## ChannelContext",
        "",
        f"- channel: {display_name} ({slug})",
    ]

    warnings = context.get("warnings")
    if warnings:
        lines.append(f"- resolver_warnings: {_compact(warnings)}")

    if stage == "benchmarker":
        _append(lines, "target_audience", profile.get("target_audience"))
        _append(lines, "content_pillars", profile.get("content_pillars"))
        _append(lines, "avoid_patterns", profile.get("avoid_patterns"))
        _append(lines, "weak_topics", learning.get("weak_topics"))
        _append(lines, "winning_title_patterns", learning.get("winning_title_patterns"))
        _append(lines, "retention_issues", learning.get("retention_issues"))
        _append(lines, "retention_goal", _dict(profile.get("script_rules")).get("retention_goal_avg_percentage"))
    elif stage == "scriptwriter":
        _append(lines, "voice", profile.get("voice"))
        _append(lines, "intro_policy", _dict(profile.get("script_rules")).get("intro_policy"))
        _append(lines, "retention_goal", _dict(profile.get("script_rules")).get("retention_goal_avg_percentage"))
        _append(lines, "avoid_patterns", profile.get("avoid_patterns"))
        _append(lines, "retention_issues", learning.get("retention_issues"))
    elif stage == "thumbnailer":
        _append(lines, "packaging_rules", profile.get("packaging_rules"))
        _append(lines, "voice", profile.get("voice"))
        _append(lines, "winning_title_patterns", learning.get("winning_title_patterns"))
        _append(lines, "next_experiments", learning.get("next_experiments"))
        lines.append("- scope: thumbnail packaging guidance only; do not create a director report")
    else:
        _append(lines, "profile", profile)
        _append(lines, "learning_state", learning)

    return "\n".join(lines).rstrip() + "\n"


def _append(lines: list[str], label: str, value: Any) -> None:
    if value is None or value == [] or value == {} or value == "":
        return
    lines.append(f"- {label}: {_compact(value)}")


def _compact(value: Any) -> str:
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}
