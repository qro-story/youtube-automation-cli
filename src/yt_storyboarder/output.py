"""storyboard.json + meta.json + inputs/script_snapshot.md 저장."""

from __future__ import annotations

import json
import re
from pathlib import Path

from yt_storyboarder.config import BRIEF_ID_SAFE_REPLACE


def _safe_brief_id(brief_id: str) -> str:
    return re.sub(BRIEF_ID_SAFE_REPLACE, "_", brief_id)


def save_result(
    *,
    output_dir: Path,
    brief_id: str,
    storyboard: dict,
    meta: dict,
    script_md_text: str,
    storyboard_filename_suffix: str | None = None,
) -> Path:
    """output_dir/<safe_brief_id>/ 에 결과 저장. 디렉토리 경로 반환.

    storyboard_filename_suffix 가 주어지면 storyboard.json 만
    storyboard_<suffix>.json 으로 저장 (기존 V1 파일 보존). meta.json /
    inputs/script_snapshot.md 는 항상 동일 이름 (덮어씀).
    """
    output_dir = Path(output_dir)
    target = output_dir / _safe_brief_id(brief_id)
    inputs = target / "inputs"
    inputs.mkdir(parents=True, exist_ok=True)

    stem = (
        "storyboard"
        if not storyboard_filename_suffix
        else f"storyboard_{storyboard_filename_suffix}"
    )
    (target / f"{stem}.json").write_text(
        json.dumps(storyboard, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (target / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (inputs / "script_snapshot.md").write_text(script_md_text, encoding="utf-8")

    return target
