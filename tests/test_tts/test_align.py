"""yt_tts.align 단위 테스트."""

import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_tts import align
from yt_tts import config


# ─── audio_hash ───────────────────────────────────────────────────────

def test_audio_hash_deterministic(tmp_path: Path) -> None:
    p = tmp_path / "a.mp3"
    p.write_bytes(b"hello")
    h1 = align.audio_hash(p)
    h2 = align.audio_hash(p)
    assert h1 == h2
    assert len(h1) == 64


def test_audio_hash_changes_on_content(tmp_path: Path) -> None:
    p1 = tmp_path / "a.mp3"
    p2 = tmp_path / "b.mp3"
    p1.write_bytes(b"hello")
    p2.write_bytes(b"world")
    assert align.audio_hash(p1) != align.audio_hash(p2)


# ─── ms_to_srt_timestamp ──────────────────────────────────────────────

def test_ms_to_srt_timestamp_basic() -> None:
    assert align.ms_to_srt_timestamp(0) == "00:00:00,000"
    assert align.ms_to_srt_timestamp(1500) == "00:00:01,500"
    assert align.ms_to_srt_timestamp(3661250) == "01:01:01,250"


# ─── segments_to_srt ──────────────────────────────────────────────────

SAMPLE_SEGMENTS_SHORT = [
    {"start": 0.0, "end": 3.5, "text": "지금부터 5분 안에"},
    {"start": 3.5, "end": 7.2, "text": "GPT-5 출시일이 미스터리가 아닙니다."},
]


def test_segments_to_srt_simple() -> None:
    srt, meta = align.segments_to_srt(SAMPLE_SEGMENTS_SHORT)
    assert "1\n00:00:00,000 --> 00:00:03,500\n지금부터 5분 안에" in srt
    assert "2\n00:00:03,500 --> 00:00:07,200\nGPT-5" in srt
    assert meta["subtitle_count"] == 2


def test_segments_to_srt_empty_returns_empty() -> None:
    srt, meta = align.segments_to_srt([])
    assert srt == ""
    assert meta["subtitle_count"] == 0


def test_segments_to_srt_strips_whitespace() -> None:
    segs = [{"start": 0.0, "end": 1.0, "text": "  안녕  "}]
    srt, _ = align.segments_to_srt(segs)
    assert "안녕\n\n" in srt or srt.endswith("안녕\n")


def test_segments_to_srt_long_korean_wraps() -> None:
    """한국어 15글자 초과 시 \\n 줄바꿈 1회 (자연 호흡 우선)."""
    long_text = "지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다."
    segs = [{"start": 0.0, "end": 5.0, "text": long_text}]
    srt, _ = align.segments_to_srt(segs)
    # 줄바꿈 정확히 1회 (\n) — 빈 cue 사이 \n 제외하고 본문 안의 줄바꿈
    cue_body = srt.strip().split("\n", 2)[2].rstrip("\n")  # 1번째 cue 의 텍스트
    assert "\n" in cue_body
    assert cue_body.count("\n") == 1


def test_segments_to_srt_long_latin_wraps() -> None:
    """영어 35chars 초과 시 \\n 줄바꿈 1회."""
    long_text = "OpenAI is intentionally delaying GPT-5 release for these reasons."
    segs = [{"start": 0.0, "end": 5.0, "text": long_text}]
    srt, _ = align.segments_to_srt(segs)
    cue_body = srt.strip().split("\n", 2)[2].rstrip("\n")
    assert "\n" in cue_body


def test_segments_to_srt_no_wrap_when_short() -> None:
    """짧은 텍스트는 줄바꿈 없음."""
    segs = [{"start": 0.0, "end": 1.0, "text": "안녕하세요"}]
    srt, _ = align.segments_to_srt(segs)
    cue_body = srt.strip().split("\n", 2)[2].rstrip("\n")
    assert "\n" not in cue_body


def test_segments_to_srt_prefers_breath_split() -> None:
    """한국어 15글자 초과 + 쉼표/마침표 있으면 그곳에서 줄바꿈."""
    text = "정황 1, 정황 2, 정황 3, 정황 4 그리고 정황 5"
    segs = [{"start": 0.0, "end": 5.0, "text": text}]
    srt, _ = align.segments_to_srt(segs)
    cue_body = srt.strip().split("\n", 2)[2].rstrip("\n")
    # \n 위치가 마침표/쉼표 직후
    parts = cue_body.split("\n")
    assert len(parts) == 2
    assert parts[0].endswith(",") or parts[0].endswith(".") or parts[0].endswith("?") or parts[0].endswith("!")


# ─── align_to_srt (캐시 통합) ─────────────────────────────────────────

class FakeCache:
    """Cache 인터페이스 호환 in-memory mock."""

    def __init__(self) -> None:
        self.store: dict[tuple[str, str], dict] = {}

    def get(self, namespace: str, key: str) -> dict | None:
        return self.store.get((namespace, key))

    def set(self, namespace: str, key: str, value: dict, ttl) -> None:
        self.store[(namespace, key)] = value


SAMPLE_VERBOSE_JSON = {
    "segments": [
        {"start": 0.0, "end": 2.0, "text": "안녕"},
        {"start": 2.0, "end": 4.0, "text": "세계"},
    ]
}


def test_align_to_srt_calls_whisper_and_caches(tmp_path: Path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake audio bytes")
    cache = FakeCache()
    captured: dict = {}

    def fake_whisper(audio_path, language, client, prompt=None):
        captured["audio_path"] = audio_path
        captured["language"] = language
        return SAMPLE_VERBOSE_JSON

    monkeypatch.setattr(align, "whisper_transcribe", fake_whisper)

    srt, meta = align.align_to_srt(
        audio_path=audio, language="ko", cache=cache, client=MagicMock(),
    )
    assert "안녕" in srt
    assert "세계" in srt
    assert meta["subtitle_count"] == 2
    assert meta["cache_hit"] is False
    assert captured["language"] == "ko"


def test_align_to_srt_cache_hit_skips_whisper(tmp_path: Path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_whisper(audio_path, language, client, prompt=None):
        call_count["n"] += 1
        return SAMPLE_VERBOSE_JSON

    monkeypatch.setattr(align, "whisper_transcribe", fake_whisper)

    align.align_to_srt(audio_path=audio, language="ko", cache=cache, client=MagicMock())
    srt, meta = align.align_to_srt(audio_path=audio, language="ko", cache=cache, client=MagicMock())

    assert call_count["n"] == 1
    assert meta["cache_hit"] is True


def test_align_to_srt_skip_cache_bypasses(tmp_path: Path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_whisper(audio_path, language, client, prompt=None):
        call_count["n"] += 1
        return SAMPLE_VERBOSE_JSON

    monkeypatch.setattr(align, "whisper_transcribe", fake_whisper)

    align.align_to_srt(audio_path=audio, language="ko", cache=cache, client=MagicMock())
    align.align_to_srt(
        audio_path=audio, language="ko", cache=cache,
        client=MagicMock(), skip_cache=True,
    )

    assert call_count["n"] == 2


def test_whisper_transcribe_passes_word_timestamp_and_prompt(tmp_path) -> None:
    audio = tmp_path / "a.mp3"
    audio.write_bytes(b"x")
    client = MagicMock()
    client.audio.transcriptions.create.return_value = MagicMock(
        segments=[], words=[]
    )
    align.whisper_transcribe(audio, "ko", client, prompt="폴란드 K2 한국")
    kwargs = client.audio.transcriptions.create.call_args.kwargs
    assert kwargs["timestamp_granularities"] == ["word", "segment"]
    assert kwargs["prompt"] == "폴란드 K2 한국"
    assert kwargs["language"] == "ko"
    assert kwargs["response_format"] == "verbose_json"
    assert kwargs["timeout"] == config.OPENAI_TIMEOUT_S


# ─── align_to_srt — script_text 분기 ────────────────────────────────────

SAMPLE_WORDS = {
    "segments": [
        {"start": 0.0, "end": 1.0, "text": "안녕 세계"},
    ],
    "words": [
        {"word": "안녕", "start": 0.0, "end": 0.5},
        {"word": "세계", "start": 0.5, "end": 1.0},
    ],
}


def test_align_to_srt_uses_script_text_when_provided(tmp_path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()
    monkeypatch.setattr(align, "whisper_transcribe", lambda *a, **k: SAMPLE_WORDS)

    srt, meta = align.align_to_srt(
        audio_path=audio,
        language="ko",
        cache=cache,
        client=MagicMock(),
        script_text="안녕 세계.",
    )
    assert "안녕 세계." in srt
    assert meta["alignment_method"] == "word"
    assert meta["alignment_confidence"] == 1.0


def test_align_to_srt_falls_back_when_low_confidence(tmp_path, monkeypatch) -> None:
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake")
    cache = FakeCache()
    # script 와 전혀 다른 word stream → 매칭 0%
    monkeypatch.setattr(align, "whisper_transcribe", lambda *a, **k: {
        "segments": [{"start": 0.0, "end": 1.0, "text": "전혀 다른"}],
        "words": [{"word": "전혀", "start": 0.0, "end": 0.5},
                  {"word": "다른", "start": 0.5, "end": 1.0}],
    })

    srt, meta = align.align_to_srt(
        audio_path=audio, language="ko", cache=cache,
        client=MagicMock(), script_text="안녕 세계.",
    )
    assert meta["alignment_method"] == "segment_fallback"
    assert "전혀 다른" in srt  # fallback 은 segment 텍스트


# ─── e2e fixture — Whisper word mock → script 원문 cue 검증 ──────────────

def test_align_to_srt_e2e_korean_with_stt_typos(tmp_path: Path, monkeypatch) -> None:
    """STT 오타('백이십사대')가 SRT 에 나타나지 않고 script 원문('124대')이 보존되는지 검증."""
    audio = tmp_path / "x.mp3"
    audio.write_bytes(b"fake audio bytes")
    cache = FakeCache()

    script = (
        "폴란드는 절박했다.\n"
        "한국이 응답했다.\n"
        "전차 124대를 인도했다."
    )

    fake_resp = {
        "segments": [
            {"start": 0.0, "end": 1.0, "text": "폴란드가 절박했다."},
            {"start": 1.2, "end": 2.0, "text": "한국이 응답했다."},
            {"start": 2.5, "end": 4.0, "text": "전차 백이십사대를 인도했다."},
        ],
        "words": [
            {"word": "폴란드가", "start": 0.0, "end": 0.5},   # stem-matches "폴란드는"
            {"word": "절박했다", "start": 0.5, "end": 1.0},
            {"word": "한국이",   "start": 1.2, "end": 1.5},
            {"word": "응답했다", "start": 1.5, "end": 2.0},
            {"word": "전차",     "start": 2.5, "end": 2.8},   # exact match
            {"word": "백이십사대를", "start": 2.8, "end": 3.4},  # STT typo for "124대를"
            {"word": "인도했다", "start": 3.4, "end": 4.0},
        ],
    }

    monkeypatch.setattr(align, "whisper_transcribe", lambda *a, **k: fake_resp)

    srt, meta = align.align_to_srt(
        audio_path=audio,
        language="ko",
        cache=cache,
        client=MagicMock(),
        script_text=script,
    )

    # script 원문이 SRT 에 나타나야 한다
    assert "폴란드는" in srt
    assert "전차 124대를 인도했다." in srt

    # STT 오타는 SRT 에 없어야 한다
    assert "백이십사대" not in srt

    # word alignment 경로를 탔어야 한다
    assert meta["alignment_method"] == "word"
    assert meta["alignment_confidence"] >= 0.6
