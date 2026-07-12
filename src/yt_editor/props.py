"""inputs + timing + srt → Remotion props dict 빌더."""

from __future__ import annotations

from yt_editor.config import RESOLUTIONS_DRAFT, RESOLUTIONS_FINAL
from yt_editor.inputs import Stage3Inputs, Stage5Inputs
from yt_editor.srt import SubtitleSegment
from yt_editor.subtitle_layout import layout_subtitles
from yt_editor.timing import SceneFrames


def _default_motion_phases(duration_frames: int) -> list[dict]:
    """씬 1개에 대한 기본 다중 phase Ken Burns.

    MVP: 한 씬을 두 phase 로 분할 — 전체샷 zoom-in 후 우상단 pan.
    후속 사이클에 LLM 또는 휴리스틱으로 phase 다양화 가능.
    """
    half = max(1, duration_frames // 2)
    rest = duration_frames - half
    return [
        {
            "startFrame": 0,
            "durationFrames": half,
            "fromScale": 1.00, "toScale": 1.06,
            "fromX": 0.0, "toX": 0.0,
            "fromY": 0.0, "toY": 0.0,
        },
        {
            "startFrame": half,
            "durationFrames": rest,
            "fromScale": 1.06, "toScale": 1.12,
            "fromX": 0.0, "toX": -40.0,
            "fromY": 0.0, "toY": -30.0,
        },
    ]


def build_props(
    *,
    stage5: Stage5Inputs,
    stage3: Stage3Inputs,
    scene_frames: list[SceneFrames],
    subtitles: list[SubtitleSegment],
    aspect: str,
    fps: int,
    quality: str = "final",
) -> dict:
    """Stage6 입력 + 계산 결과 → Remotion 에 그대로 넘길 props dict.

    quality: "draft" → 720p, "final" → 1080p (spec 기준).
    """
    if aspect not in RESOLUTIONS_FINAL:
        raise ValueError(f"unsupported aspect: {aspect!r}")
    table = RESOLUTIONS_DRAFT if quality == "draft" else RESOLUTIONS_FINAL
    width, height = table[aspect]

    scenes = []
    for sf, img_path in zip(scene_frames, stage5.scene_image_paths):
        scenes.append({
            "imagePath": str(img_path.resolve()),
            "startFrame": sf.start_frame,
            "durationFrames": sf.duration_frames,
            "motionPhases": _default_motion_phases(sf.duration_frames),
        })

    last = scene_frames[-1]
    total_frames = last.start_frame + last.duration_frames

    # 한국어 자막 layout: 어절 단위 줄바꿈 + 긴 cue 자동 sub-cue 분할.
    # 9:16 화면에서 70+자 cue 가 5+ 줄로 wrap 되어 화면을 가리는 문제 해소.
    laid_out = layout_subtitles(subtitles, aspect=aspect)

    return {
        "scenes": scenes,
        "subtitles": [
            {"fromFrame": s.from_frame, "durationFrames": s.duration_frames, "text": s.text}
            for s in laid_out
        ],
        "audioPath": str(stage3.audio_path.resolve()),
        "aspect": aspect,
        "fps": fps,
        "totalDurationFrames": total_frames,
        "width": width,
        "height": height,
    }
