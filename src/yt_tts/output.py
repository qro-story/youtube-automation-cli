"""audio.mp3 / subtitles.srt / meta.json / script_snapshot.md 디스크 저장."""

import json
import re
from pathlib import Path


_SAFE_DIR_RE = re.compile(r"[^\w\d._-]+")


def _safe_dirname(brief_id: str) -> str:
    """brief_id 를 디렉토리명으로 안전하게."""
    return _SAFE_DIR_RE.sub("_", brief_id) or "unknown"


def save_result(
    output_root: Path,
    brief_id: str,
    audio_bytes: bytes,
    srt_text: str,
    script_snapshot: str,
    meta: dict,
) -> Path:
    """결과를 output_root/<safe_brief_id>/ 에 저장.

    구조:
      <out_dir>/
        ├── audio.mp3
        ├── subtitles.srt
        ├── meta.json
        └── inputs/
            └── script_snapshot.md

    Returns out_dir Path.
    """
    out_dir = output_root / _safe_dirname(brief_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "inputs").mkdir(exist_ok=True)

    (out_dir / "audio.mp3").write_bytes(audio_bytes)
    (out_dir / "subtitles.srt").write_text(srt_text, encoding="utf-8")
    (out_dir / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "inputs" / "script_snapshot.md").write_text(
        script_snapshot, encoding="utf-8"
    )
    return out_dir
