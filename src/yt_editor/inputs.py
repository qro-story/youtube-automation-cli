"""Stage 5 manifest + Stage 3 meta/audio/SRT 로드 + 일관성 검증."""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass
from pathlib import Path


class Stage6InputError(Exception):
    """입력 디렉토리/파일 문제 또는 일관성 검증 실패."""


@dataclass(frozen=True)
class Stage5Inputs:
    """Stage 5 출력 디렉토리에서 로드한 데이터."""

    manifest: dict
    brief_id: str
    scene_count: int
    scene_image_paths: list[Path]  # scene_idx 오름차순


@dataclass(frozen=True)
class Stage3Inputs:
    """Stage 3 출력 디렉토리에서 로드한 데이터."""

    meta: dict
    brief_id: str
    scene_count: int
    scene_durations: list[int]
    audio_path: Path
    srt_path: Path
    srt_text: str


def load_stage5(stage5_dir: Path) -> Stage5Inputs:
    manifest_path = stage5_dir / "manifest.json"
    if not manifest_path.exists():
        raise Stage6InputError(f"manifest.json 이 없습니다: {manifest_path}")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Stage6InputError(f"manifest.json 파싱 실패: {e}") from e

    brief_id = manifest.get("brief_id")
    scene_count = manifest.get("scene_count")
    scenes = manifest.get("scenes", [])
    if not brief_id or not isinstance(scene_count, int) or len(scenes) != scene_count:
        raise Stage6InputError(
            f"manifest.json 형식 오류: brief_id={brief_id}, scene_count={scene_count}, "
            f"scenes_len={len(scenes)}"
        )

    image_paths: list[Path] = []
    for scene in sorted(scenes, key=lambda s: s["scene_idx"]):
        png_path = stage5_dir / scene["filename"]
        if not png_path.exists():
            raise Stage6InputError(f"씬 PNG 가 없습니다: {png_path}")
        image_paths.append(png_path)

    return Stage5Inputs(
        manifest=manifest,
        brief_id=brief_id,
        scene_count=scene_count,
        scene_image_paths=image_paths,
    )


def load_stage3(stage3_dir: Path) -> Stage3Inputs:
    meta_path = stage3_dir / "meta.json"
    audio_path = stage3_dir / "audio.mp3"
    srt_path = stage3_dir / "subtitles.srt"
    for label, p in [("meta.json", meta_path), ("audio.mp3", audio_path), ("subtitles.srt", srt_path)]:
        if not p.exists():
            raise Stage6InputError(f"Stage 3 출력에 {label} 이 없습니다: {p}")

    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise Stage6InputError(f"Stage 3 meta.json 파싱 실패: {e}") from e

    brief_id = meta.get("brief_id")
    scene_count = meta.get("scene_count")
    scene_durations = meta.get("scene_durations")
    if (
        not brief_id
        or not isinstance(scene_count, int)
        or not isinstance(scene_durations, list)
        or len(scene_durations) != scene_count
        or not all(isinstance(d, (int, float)) and d > 0 for d in scene_durations)
    ):
        raise Stage6InputError(
            f"Stage 3 meta.json 형식 오류: brief_id={brief_id}, "
            f"scene_count={scene_count}, scene_durations={scene_durations}"
        )

    return Stage3Inputs(
        meta=meta,
        brief_id=brief_id,
        scene_count=scene_count,
        scene_durations=[int(d) if float(d).is_integer() else float(d) for d in scene_durations],
        audio_path=audio_path,
        srt_path=srt_path,
        srt_text=srt_path.read_text(encoding="utf-8"),
    )


def validate_consistency(stage5: Stage5Inputs, stage3: Stage3Inputs) -> None:
    """scene_count 불일치 → 예외, brief_id 불일치 → stderr 경고만."""
    if stage5.scene_count != stage3.scene_count:
        raise Stage6InputError(
            f"Stage 5 manifest scene_count({stage5.scene_count}) ≠ "
            f"Stage 3 meta scene_count({stage3.scene_count})"
        )
    if stage5.brief_id != stage3.brief_id:
        print(
            f"[warn] brief_id 불일치 — stage5={stage5.brief_id!r} "
            f"vs stage3={stage3.brief_id!r}",
            file=sys.stderr,
        )
