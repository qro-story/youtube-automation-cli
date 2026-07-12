"""1st-stage gate filter: discard videos that don't pass type-specific thresholds."""

from __future__ import annotations

import copy
from typing import Iterable

from yt_scraper.config import THRESHOLDS


def classify_type(duration_seconds: int) -> str:
    """Return 'short' if duration <= 60s, else 'long'."""
    return "short" if duration_seconds <= 60 else "long"


def gate_filter(
    videos: Iterable[dict],
    type_filter: str = "all",
    overrides: dict[str, dict] | None = None,
) -> list[dict]:
    """Apply type-specific threshold gates.

    Args:
        videos: Video dicts with keys: video_id, stats.views, stats.likes, duration_seconds
        type_filter: 'long' | 'short' | 'all'
        overrides: optional partial override of THRESHOLDS, e.g. {"long": {"min_views": 1000}}

    Returns:
        Videos that pass, with `type` field added.
    """
    thresholds = copy.deepcopy(THRESHOLDS)
    if overrides:
        for type_name, overrides_for_type in overrides.items():
            thresholds[type_name].update(overrides_for_type)

    passed: list[dict] = []
    for v in videos:
        vtype = classify_type(v["duration_seconds"])
        if type_filter != "all" and type_filter != vtype:
            continue
        t = thresholds[vtype]
        views = v["stats"]["views"]
        likes = v["stats"]["likes"]
        duration = v["duration_seconds"]
        if views < t["min_views"]:
            continue
        if likes < t["min_likes"]:
            continue
        if duration < t["min_duration_s"]:
            continue
        if t["max_duration_s"] is not None and duration > t["max_duration_s"]:
            continue
        v_with_type = dict(v)
        v_with_type["type"] = vtype
        passed.append(v_with_type)
    return passed
