"""씬별 timing 계산: audio 실측 길이 × scene_durations 비율 분배."""

from __future__ import annotations

import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class SceneFrames:
    idx: int
    start_frame: int
    duration_frames: int


def probe_audio_duration_s(audio_path: Path) -> float:
    """ffprobe 로 audio 파일의 duration(초) 추출."""
    if not audio_path.exists():
        raise FileNotFoundError(f"audio 파일이 없습니다: {audio_path}")
    if shutil.which("ffprobe") is None:
        raise RuntimeError("ffprobe 가 PATH 에 없습니다. ffmpeg 를 설치하세요.")
    result = subprocess.run(
        [
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "csv=p=0",
            str(audio_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(result.stdout.strip())


def compute_scene_frames(
    audio_duration_s: float,
    scene_durations: list[int | float],
    fps: int,
) -> list[SceneFrames]:
    """audio 실측 × scene_durations 비율로 씬별 (start_frame, duration_frames) 계산.

    누적 rounding 보정으로 마지막 씬 end_frame 이 audio 끝과 정확히 일치하게 한다.
    """
    if not scene_durations:
        raise ValueError("scene_durations 가 비어 있습니다.")
    if any(d <= 0 for d in scene_durations):
        raise ValueError("scene_durations 의 모든 원소는 양수여야 합니다.")
    if audio_duration_s <= 0:
        raise ValueError("audio_duration 은 양수여야 합니다.")

    total_predicted = sum(scene_durations)
    total_frames = round(audio_duration_s * fps)

    # 누적 초를 누적 frame 으로 변환해 rounding 누적 오차를 마지막에서 흡수
    cum_seconds = 0.0
    end_frames: list[int] = []
    for i, dur in enumerate(scene_durations):
        cum_seconds += audio_duration_s * (dur / total_predicted)
        if i == len(scene_durations) - 1:
            end_frames.append(total_frames)  # 마지막 씬은 강제로 끝에 붙임
        else:
            end_frames.append(round(cum_seconds * fps))

    frames: list[SceneFrames] = []
    prev_end = 0
    for idx, end in enumerate(end_frames):
        frames.append(SceneFrames(idx=idx, start_frame=prev_end, duration_frames=end - prev_end))
        prev_end = end
    return frames
