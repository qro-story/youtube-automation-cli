"""Build output JSON payload, save to file, and format stdout summary."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence


def build_output_payload(
    query: str,
    params: dict,
    scored: Sequence[dict],
    quota_used: int,
    region_for_video: dict[str, str] | None = None,
    diagnostics: dict | None = None,
) -> dict:
    """Construct the canonical JSON output for downstream stages."""
    region_for_video = region_for_video or {}
    candidates = []
    for rank, c in enumerate(scored, start=1):
        candidates.append({
            "rank": rank,
            "video_id": c["video_id"],
            "url": f"https://youtube.com/watch?v={c['video_id']}",
            "title": c.get("title", ""),
            "channel_id": c["channel_id"],
            "channel_title": c.get("channel_title", ""),
            "subscriber_count": c.get("subscriber_count", 0),
            "published_at": c.get("published_at", ""),
            "duration_seconds": c.get("duration_seconds", 0),
            "type": c.get("type", ""),
            "region": region_for_video.get(c["video_id"], ""),
            "stats": c.get("stats", {}),
            "scores": c.get("scores", {}),
            "thumbnail_url": c.get("thumbnail_url", ""),
            "description": c.get("description", ""),
            "source": c.get("source", "search"),
        })
        if c.get("source_url"):
            candidates[-1]["source_url"] = c["source_url"]
    payload = {
        "query": query,
        "fetched_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "params": params,
        "quota_used": quota_used,
        "candidates": candidates,
    }
    if diagnostics is not None:
        payload["diagnostics"] = dict(diagnostics)
    return payload


def save_payload(
    payload: dict,
    output_dir: Path,
    query: str,
    timestamp: str | None = None,
) -> Path:
    """Write payload as JSON to `<output_dir>/<query>__<timestamp>.json`."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    safe_query = re.sub(r"[^\w가-힣ㄱ-ㅎㅏ-ㅣ\-]+", "_", query).strip("_") or "query"
    ts = timestamp or datetime.now().strftime("%Y%m%d_%H%M%S")
    path = output_dir / f"{safe_query}__{ts}.json"
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def _humanize(n: int) -> str:
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n / 1_000:.1f}K"
    return str(n)


def format_summary_table(scored: Sequence[dict]) -> str:
    """Render a stdout-friendly summary of the scored candidates."""
    lines = ["Rank  Outlier  Views     Channel              Title"]
    for rank, c in enumerate(scored, start=1):
        score = c["scores"]["outlier_score"]
        views = _humanize(c["stats"]["views"])
        channel = c.get("channel_title", "")[:18]
        title = c.get("title", "")[:60]
        lines.append(f"{rank:>4}  {score:>5.1f}×   {views:<8}  {channel:<19}  {title}")
    return "\n".join(lines)
