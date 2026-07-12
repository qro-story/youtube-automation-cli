from unittest.mock import patch

from yt_benchmarker.transcript_digest import (
    build_evidence_packs,
    chunk_transcript,
    select_evidence_chunks,
    summarize_transcript,
)
from yt_scraper.cache import Cache


def test_chunk_transcript_splits_long_text():
    chunks = chunk_transcript("가" * 2200, chunk_chars=900, overlap_chars=100)
    assert len(chunks) == 3
    assert chunks[0]["start_char"] == 0
    assert chunks[1]["start_char"] == 800


def test_select_evidence_chunks_prefers_query_overlap():
    transcript = (
        "도입 이야기입니다. " * 30
        + "가스라이팅에서 벗어나는 방법은 죄책감을 분리하는 것입니다. "
        + "마무리 이야기입니다. " * 30
    )
    chunks = select_evidence_chunks(transcript, "가스라이팅 벗어나는 방법")
    assert chunks
    assert any("가스라이팅" in chunk["text"] for chunk in chunks)


def test_summarize_short_transcript_uses_heuristic(tmp_path):
    cache = Cache(tmp_path / "cache.db")
    digest = summarize_transcript(
        {"video_id": "v1", "title": "t"},
        "짧은 자막입니다.",
        "query",
        cache,
    )
    assert digest["method"] == "heuristic_short_transcript"


def test_summarize_long_transcript_uses_llm_and_cache(tmp_path):
    cache = Cache(tmp_path / "cache.db")
    candidate = {"video_id": "v1", "title": "t", "description": "d"}
    transcript = "가스라이팅에서 벗어나는 방법입니다. " * 200
    fake = {
        "overall_summary": "요약",
        "main_claims": ["주장"],
        "structure": ["도입"],
        "solution_steps": ["거리두기"],
        "tone": "상담",
        "notable_phrases": ["죄책감"],
    }
    with patch("yt_benchmarker.transcript_digest.call_claude_json", return_value=fake) as call:
        first = summarize_transcript(candidate, transcript, "가스라이팅", cache)
        second = summarize_transcript(candidate, transcript, "가스라이팅", cache)
    assert first == second
    assert first["method"] == "llm_digest"
    call.assert_called_once()


def test_build_evidence_packs_contains_digest_and_chunks(tmp_path):
    cache = Cache(tmp_path / "cache.db")
    candidates = [{"video_id": "v1", "title": "가스라이팅", "description": "벗어나는 방법"}]
    transcripts = {"v1": "가스라이팅에서 벗어나는 방법입니다. " * 20}
    packs = build_evidence_packs(candidates, transcripts, "가스라이팅", cache)
    assert packs[0]["transcript_available"] is True
    assert packs[0]["digest"]["method"] == "heuristic_short_transcript"
    assert packs[0]["evidence_chunks"]
