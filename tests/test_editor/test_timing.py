"""yt_editor.timing 단위 테스트."""

from pathlib import Path

import pytest

from yt_editor.timing import (
    SceneFrames,
    compute_scene_frames,
    probe_audio_duration_s,
)


FIX = Path(__file__).parent / "fixtures"


def test_probe_audio_duration_returns_seconds():
    d = probe_audio_duration_s(FIX / "audio_10s.mp3")
    assert 9.5 <= d <= 10.5


def test_probe_audio_duration_missing_file_raises():
    with pytest.raises(FileNotFoundError):
        probe_audio_duration_s(Path("/nonexistent/audio.mp3"))


def test_compute_scene_frames_simple_ratio():
    # 10s audio, scene_durations=[3,4,3], fps=30
    #  → 비율 [0.3, 0.4, 0.3] → 초 [3.0, 4.0, 3.0] → frame 누적 [90, 210, 300]
    frames = compute_scene_frames(audio_duration_s=10.0, scene_durations=[3, 4, 3], fps=30)
    assert len(frames) == 3
    assert frames[0] == SceneFrames(idx=0, start_frame=0, duration_frames=90)
    assert frames[1] == SceneFrames(idx=1, start_frame=90, duration_frames=120)
    assert frames[2] == SceneFrames(idx=2, start_frame=210, duration_frames=90)


def test_compute_scene_frames_total_equals_audio_duration_in_frames():
    """누적 rounding 보정 — 마지막 씬 끝 frame 이 audio 길이 frame 과 정확히 일치."""
    frames = compute_scene_frames(audio_duration_s=7.123, scene_durations=[1, 2, 3], fps=30)
    total_frames = round(7.123 * 30)
    last = frames[-1]
    assert last.start_frame + last.duration_frames == total_frames


def test_compute_scene_frames_handles_uneven_ratio():
    """소수점 비율도 frame 단위로 안전하게 누적."""
    frames = compute_scene_frames(audio_duration_s=11.7, scene_durations=[5, 3, 7], fps=30)
    total_frames = round(11.7 * 30)
    assert frames[0].start_frame == 0
    assert frames[-1].start_frame + frames[-1].duration_frames == total_frames
    # 누적 단조 증가
    for prev, cur in zip(frames, frames[1:]):
        assert cur.start_frame == prev.start_frame + prev.duration_frames


def test_compute_scene_frames_empty_durations_raises():
    with pytest.raises(ValueError, match="scene_durations"):
        compute_scene_frames(audio_duration_s=10.0, scene_durations=[], fps=30)


def test_compute_scene_frames_zero_audio_raises():
    with pytest.raises(ValueError, match="audio_duration"):
        compute_scene_frames(audio_duration_s=0.0, scene_durations=[1, 2], fps=30)


def test_compute_scene_frames_zero_duration_raises():
    with pytest.raises(ValueError, match="scene_durations"):
        compute_scene_frames(audio_duration_s=10.0, scene_durations=[3, 0, 4], fps=30)
