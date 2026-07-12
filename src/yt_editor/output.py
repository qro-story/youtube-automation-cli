"""final.mp4 + subtitles.srt 복사 + meta.json + snapshots 저장."""

from __future__ import annotations

import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

from yt_editor.config import BRIEF_ID_SAFE_REPLACE, META_SCHEMA_VERSION, VERSION


_SAFE_RE = re.compile(BRIEF_ID_SAFE_REPLACE)


def safe_brief_id(brief_id: str) -> str:
    cleaned = _SAFE_RE.sub("_", brief_id) if brief_id else ""
    return cleaned or "unknown"


def save_outputs(
    *,
    output_root: Path,
    brief_id: str,
    rendered_mp4: Path,
    srt_source: Path,
    manifest_snapshot: dict,
    stage3_meta_snapshot: dict,
    props_snapshot: dict,
    meta: dict,
    rendered_no_subs_mp4: Path | None = None,
    audio_source: Path | None = None,
) -> Path:
    """rendered mp4 + SRT 복사 + meta.json + snapshots 저장.

    같은 brief_id 가 이미 있으면 덮어쓴다 (idempotent).

    rendered_no_subs_mp4 / audio_source 가 주어지면 외부 편집용 stem 파일도
    함께 복사 (--export-stems flag 의 결과).

    Returns: 출력 디렉토리 Path.
    """
    out_dir = output_root / safe_brief_id(brief_id)
    inputs_dir = out_dir / "inputs"
    out_dir.mkdir(parents=True, exist_ok=True)
    inputs_dir.mkdir(exist_ok=True)

    shutil.copyfile(rendered_mp4, out_dir / "final.mp4")
    shutil.copyfile(srt_source, out_dir / "subtitles.srt")
    if rendered_no_subs_mp4 is not None:
        shutil.copyfile(rendered_no_subs_mp4, out_dir / "final_no_subs.mp4")
    if audio_source is not None:
        shutil.copyfile(audio_source, out_dir / f"audio{audio_source.suffix}")

    full_meta = {
        "schema_version": META_SCHEMA_VERSION,
        "brief_id": brief_id,
        "yt_editor_version": VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        **meta,
    }
    (out_dir / "meta.json").write_text(
        json.dumps(full_meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (inputs_dir / "manifest_snapshot.json").write_text(
        json.dumps(manifest_snapshot, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (inputs_dir / "stage3_meta_snapshot.json").write_text(
        json.dumps(stage3_meta_snapshot, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (inputs_dir / "props_snapshot.json").write_text(
        json.dumps(props_snapshot, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return out_dir
