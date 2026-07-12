# tests/test_tts/test_word_align.py
from types import SimpleNamespace

from yt_tts.word_align import (
    normalize_word,
    whisper_words_from_response,
    words_match,
    WhisperWord,
    AlignedChunk,
    align_chunks_to_words,
    aligned_chunks_to_srt,
)


def test_normalize_strips_punct_and_lowers() -> None:
    assert normalize_word("Hello,") == "hello"
    assert normalize_word(" GPT-5! ") == "gpt-5"


def test_normalize_korean_keeps_letters() -> None:
    assert normalize_word("폴란드는") == "폴란드는"


def test_words_match_exact() -> None:
    assert words_match("한국", "한국") is True


def test_words_match_korean_josa_difference() -> None:
    # 조사 차이는 stem 매칭으로 허용
    assert words_match("폴란드는", "폴란드가") is True
    assert words_match("한국이", "한국은") is True


def test_words_match_different_stems() -> None:
    assert words_match("폴란드", "독일") is False


def test_words_match_short_korean_strict() -> None:
    # 2글자 이하는 stem 자르지 않고 정확히 비교
    assert words_match("그", "그가") is False
    assert words_match("그", "그") is True


def test_whisper_words_from_dict() -> None:
    resp = {"words": [
        {"word": "안녕", "start": 0.0, "end": 0.5},
        {"word": "세계", "start": 0.5, "end": 1.0},
    ]}
    out = whisper_words_from_response(resp)
    assert out == [
        WhisperWord(word="안녕", start=0.0, end=0.5),
        WhisperWord(word="세계", start=0.5, end=1.0),
    ]


def test_whisper_words_from_object() -> None:
    resp = SimpleNamespace(words=[
        SimpleNamespace(word="hello", start=0.0, end=0.4),
    ])
    out = whisper_words_from_response(resp)
    assert out == [WhisperWord(word="hello", start=0.0, end=0.4)]


def test_whisper_words_missing_returns_empty() -> None:
    assert whisper_words_from_response({"segments": []}) == []


def _ws(*pairs: tuple[str, float, float]) -> list[WhisperWord]:
    return [WhisperWord(word=w, start=s, end=e) for w, s, e in pairs]


def test_align_simple_two_chunks() -> None:
    chunks = ["폴란드는 절박했다.", "한국이 응답했다."]
    words = _ws(
        ("폴란드는", 0.0, 0.5),
        ("절박했다", 0.5, 1.0),
        ("한국이", 1.2, 1.6),
        ("응답했다", 1.6, 2.0),
    )
    out = align_chunks_to_words(chunks, words)
    assert out == [
        AlignedChunk(text="폴란드는 절박했다.", start=0.0, end=1.0, matched=True),
        AlignedChunk(text="한국이 응답했다.", start=1.2, end=2.0, matched=True),
    ]


def test_align_handles_josa_difference() -> None:
    # script: "폴란드는" — STT 결과: "폴란드가" → stem match
    chunks = ["폴란드는 절박했다."]
    words = _ws(
        ("폴란드가", 0.0, 0.5),
        ("절박했다", 0.5, 1.0),
    )
    out = align_chunks_to_words(chunks, words)
    assert out[0].matched is True
    assert out[0].start == 0.0
    assert out[0].end == 1.0


def test_align_missing_first_word_returns_unmatched() -> None:
    chunks = ["완전 다른 문장."]
    words = _ws(("전혀", 0.0, 0.3), ("관계없는", 0.3, 0.6))
    out = align_chunks_to_words(chunks, words)
    assert out[0].matched is False
    assert out[0].start is None


def test_align_monotonic_progress() -> None:
    # chunk 2 의 매칭은 chunk 1 의 end 뒤에서 시작
    chunks = ["첫째 문장이다.", "둘째 문장이다."]
    words = _ws(
        ("첫째", 0.0, 0.3),
        ("문장이다", 0.3, 0.7),
        ("둘째", 1.0, 1.3),
        ("문장이다", 1.3, 1.7),
    )
    out = align_chunks_to_words(chunks, words)
    assert out[0].end == 0.7
    assert out[1].start == 1.0


def test_aligned_to_srt_simple() -> None:
    cs = [
        AlignedChunk("첫 문장.", start=0.0, end=1.0, matched=True),
        AlignedChunk("둘째 문장.", start=1.2, end=2.5, matched=True),
    ]
    srt, meta = aligned_chunks_to_srt(cs)
    assert "1\n00:00:00,000 --> 00:00:01,000\n첫 문장." in srt
    assert "2\n00:00:01,200 --> 00:00:02,500\n둘째 문장." in srt
    assert meta["subtitle_count"] == 2
    assert meta["alignment_confidence"] == 1.0
    assert meta["fallback_cues"] == 0


def test_aligned_to_srt_interpolates_unmatched() -> None:
    cs = [
        AlignedChunk("첫 문장.", start=0.0, end=1.0, matched=True),
        AlignedChunk("못 맞춘 문장.", start=None, end=None, matched=False),
        AlignedChunk("셋째 문장.", start=3.0, end=4.0, matched=True),
    ]
    srt, meta = aligned_chunks_to_srt(cs)
    # 가운데 chunk 는 1.0 ~ 3.0 사이로 보간
    assert "00:00:01,000 --> 00:00:03,000\n못 맞춘 문장." in srt
    assert meta["alignment_confidence"] == 2 / 3
    assert meta["fallback_cues"] == 1
