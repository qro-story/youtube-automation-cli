"""yt_tts.output 단위 테스트 (tmp_path)."""

import json
from pathlib import Path

from yt_tts import output


SAMPLE_META = {
    "brief_id": "ai-news-20260507-103000",
    "engine": "openai",
    "voice": "nova",
    "subtitle_count": 38,
}


def test_save_result_creates_dir(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path,
        brief_id="ai-news-20260507-103000",
        audio_bytes=b"fake mp3",
        srt_text="1\n00:00:00,000 --> 00:00:01,000\n안녕\n",
        script_snapshot="# 제목\n\n본문",
        meta=SAMPLE_META,
    )
    assert out_dir == tmp_path / "ai-news-20260507-103000"
    assert out_dir.is_dir()
    assert (out_dir / "inputs").is_dir()


def test_save_result_writes_audio_mp3(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief_id="x",
        audio_bytes=b"fake mp3",
        srt_text="", script_snapshot="", meta=SAMPLE_META,
    )
    assert (out_dir / "audio.mp3").read_bytes() == b"fake mp3"


def test_save_result_writes_srt(tmp_path: Path) -> None:
    srt = "1\n00:00:00,000 --> 00:00:01,000\n안녕\n"
    out_dir = output.save_result(
        output_root=tmp_path, brief_id="x",
        audio_bytes=b"", srt_text=srt,
        script_snapshot="", meta=SAMPLE_META,
    )
    assert (out_dir / "subtitles.srt").read_text(encoding="utf-8") == srt


def test_save_result_writes_meta_json(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief_id="x",
        audio_bytes=b"", srt_text="",
        script_snapshot="", meta=SAMPLE_META,
    )
    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["voice"] == "nova"
    assert meta["subtitle_count"] == 38


def test_save_result_writes_script_snapshot(tmp_path: Path) -> None:
    snap = "# 제목\n\n원본 script.md 내용"
    out_dir = output.save_result(
        output_root=tmp_path, brief_id="x",
        audio_bytes=b"", srt_text="",
        script_snapshot=snap, meta=SAMPLE_META,
    )
    saved = (out_dir / "inputs" / "script_snapshot.md").read_text(encoding="utf-8")
    assert saved == snap


def test_save_result_handles_brief_id_with_special_chars(tmp_path: Path) -> None:
    out_dir = output.save_result(
        output_root=tmp_path, brief_id="weird/id with spaces",
        audio_bytes=b"", srt_text="",
        script_snapshot="", meta=SAMPLE_META,
    )
    assert "/" not in out_dir.name
    assert out_dir.is_dir()
