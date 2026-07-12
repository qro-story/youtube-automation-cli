"""yt_editor.props 단위 테스트."""

from pathlib import Path

import pytest

from yt_editor.inputs import Stage3Inputs, Stage5Inputs
from yt_editor.props import build_props
from yt_editor.srt import SubtitleSegment
from yt_editor.timing import SceneFrames


def _stage5(tmp_path) -> Stage5Inputs:
    paths = []
    for i in (1, 2, 3):
        p = tmp_path / f"scene_{i:02d}.png"
        p.write_bytes(b"\x89PNG\r\n\x1a\n")  # 더미
        paths.append(p)
    return Stage5Inputs(
        manifest={"brief_id": "x", "scene_count": 3, "scenes": []},
        brief_id="x",
        scene_count=3,
        scene_image_paths=paths,
    )


def _stage3(tmp_path) -> Stage3Inputs:
    return Stage3Inputs(
        meta={},
        brief_id="x",
        scene_count=3,
        scene_durations=[3, 4, 3],
        audio_path=tmp_path / "audio.mp3",
        srt_path=tmp_path / "subtitles.srt",
        srt_text="",
    )


def test_build_props_returns_top_level_keys(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [
        SceneFrames(idx=0, start_frame=0, duration_frames=90),
        SceneFrames(idx=1, start_frame=90, duration_frames=120),
        SceneFrames(idx=2, start_frame=210, duration_frames=90),
    ]
    subs = [SubtitleSegment(from_frame=0, duration_frames=75, text="hi")]
    props = build_props(
        stage5=s5,
        stage3=s3,
        scene_frames=frames,
        subtitles=subs,
        aspect="9:16",
        fps=30,
    )
    assert set(props.keys()) >= {
        "scenes", "subtitles", "audioPath", "aspect", "fps",
        "totalDurationFrames", "width", "height",
    }


def test_build_props_scenes_have_motion_phases(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(idx=i, start_frame=i * 90, duration_frames=90) for i in range(3)]
    props = build_props(
        stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30,
    )
    assert len(props["scenes"]) == 3
    for scene in props["scenes"]:
        assert "imagePath" in scene
        assert "startFrame" in scene
        assert "durationFrames" in scene
        assert "motionPhases" in scene
        assert isinstance(scene["motionPhases"], list)
        assert len(scene["motionPhases"]) >= 1
        ph = scene["motionPhases"][0]
        for k in ("startFrame", "durationFrames", "fromScale", "toScale", "fromX", "toX", "fromY", "toY"):
            assert k in ph


def test_build_props_aspect_resolves_resolution(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(0, 0, 90)]
    p_v = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30)
    p_h = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="16:9", fps=30)
    assert (p_v["width"], p_v["height"]) == (1080, 1920)
    assert (p_h["width"], p_h["height"]) == (1920, 1080)


def test_build_props_total_duration_matches_last_scene_end(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [
        SceneFrames(idx=0, start_frame=0, duration_frames=90),
        SceneFrames(idx=1, start_frame=90, duration_frames=120),
        SceneFrames(idx=2, start_frame=210, duration_frames=90),
    ]
    props = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30)
    assert props["totalDurationFrames"] == 300


def test_build_props_subtitles_serialized(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(0, 0, 90)]
    subs = [
        SubtitleSegment(from_frame=0, duration_frames=75, text="가"),
        SubtitleSegment(from_frame=75, duration_frames=75, text="나"),
    ]
    props = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=subs, aspect="9:16", fps=30)
    assert props["subtitles"] == [
        {"fromFrame": 0, "durationFrames": 75, "text": "가"},
        {"fromFrame": 75, "durationFrames": 75, "text": "나"},
    ]


def test_build_props_image_paths_are_absolute_strings(tmp_path):
    s5 = _stage5(tmp_path)
    s3 = _stage3(tmp_path)
    frames = [SceneFrames(idx=i, start_frame=i * 90, duration_frames=90) for i in range(3)]
    props = build_props(stage5=s5, stage3=s3, scene_frames=frames, subtitles=[], aspect="9:16", fps=30)
    for scene in props["scenes"]:
        p = Path(scene["imagePath"])
        assert p.is_absolute()
