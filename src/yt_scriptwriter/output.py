"""script.md / meta.json / brief_snapshot.json 디스크 저장."""

import json
import re
from pathlib import Path


_SAFE_DIR_RE = re.compile(r"[^\w\d._-]+")


def _safe_dirname(brief_id: str) -> str:
    """brief_id 를 디렉토리명으로 안전하게."""
    return _SAFE_DIR_RE.sub("_", brief_id) or "unknown"


def save_result(
    output_root: Path,
    brief: dict,
    markdown: str,
    meta: dict,
    script_filename_suffix: str | None = None,
) -> Path:
    """결과를 output_root/<safe_brief_id>/ 에 저장.

    script_filename_suffix 가 주어지면 script.md 만 script_<suffix>.md 로 저장.
    meta.json / inputs/brief_snapshot.json 은 항상 동일 이름 (overwrite).

    구조:
      <out_dir>/
        ├── script.md (또는 script_<suffix>.md)
        ├── meta.json
        └── inputs/
            └── brief_snapshot.json

    Returns out_dir Path.
    """
    brief_id = str(brief.get("brief_id", "unknown"))
    out_dir = output_root / _safe_dirname(brief_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "inputs").mkdir(exist_ok=True)

    script_stem = (
        "script" if not script_filename_suffix else f"script_{script_filename_suffix}"
    )
    (out_dir / f"{script_stem}.md").write_text(markdown, encoding="utf-8")
    (out_dir / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "inputs" / "brief_snapshot.json").write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return out_dir
