"""E2E: full Stage 1 pipeline with all external calls mocked."""

import json
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

from yt_benchmarker.cli import main


SAMPLE_STAGE0 = {
    "query": "AI 뉴스",
    "fetched_at": "2026-05-07T10:00:00Z",
    "params": {"days": 30, "type": "all", "regions": ["KR", "US"], "top": 30},
    "quota_used": 480,
    "candidates": [
        {
            "rank": i, "video_id": f"v{i}",
            "url": f"https://youtube.com/watch?v=v{i}",
            "title": f"Video {i}",
            "channel_id": "c1", "channel_title": "Test Channel",
            "subscriber_count": 10000,
            "published_at": "2026-04-20T12:00:00Z",
            "duration_seconds": 480, "type": "long", "region": "KR",
            "stats": {"views": 100000 - i * 1000, "likes": 1000, "comments": 100},
            "scores": {
                "outlier_score": 10.0 - i * 0.5,
                "score_method": "channel_relative",
                "channel_recent_avg_views": 10000,
                "engagement_rate": 0.01,
            },
            "thumbnail_url": "https://x", "description": "",
        }
        for i in range(1, 6)  # 5 candidates for speed
    ],
}

PASS1_RESPONSE = {
    "patterns_observed": [{"pattern": "demo pattern", "evidence": ["v1"]}],
    "top_outlier_insights": [{"video_id": "v1", "title": "Video 1", "why_it_worked": "..."}],
    "what_to_avoid": [],
    "audience_signals": [],
    "topic_clusters": [],
}

PASS2_RESPONSE = {
    "video_proposal": {
        "title_primary": "다음 영상 테스트 제목",
        "title_alternatives": ["alt1", "alt2"],
        "hook_first_5s": "이건 5초 훅 문장입니다.",
        "topic_angle": "각도",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분",
        "thumbnail_concept": "얼굴 클로즈업",
        "cta": "구독!"
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
        {"section": "Body", "duration_s": 472, "content": "..."}
    ],
    "key_talking_points": ["p1", "p2"],
    "analysis": {
        "patterns_observed": ["demo pattern"],
        "top_outlier_insights": [],
        "what_to_avoid": []
    }
}


class FakeFetchedTranscript(list):
    def to_raw_data(self):
        return list(self)


@pytest.fixture
def stage0_file(tmp_path):
    p = tmp_path / "stage0.json"
    p.write_text(json.dumps(SAMPLE_STAGE0, ensure_ascii=False), encoding="utf-8")
    return p


def test_full_pipeline_no_comments(stage0_file, tmp_path):
    output_dir = tmp_path / "out"
    cache_db = tmp_path / "cache.db"

    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_yt, \
         patch("yt_benchmarker.pass1_patterns.call_claude_json",
               return_value=PASS1_RESPONSE) as p1, \
         patch("yt_benchmarker.pass2_brief.call_claude_json",
               return_value=PASS2_RESPONSE) as p2:
        mock_yt.return_value.fetch.return_value = FakeFetchedTranscript([
            {"text": "안녕하세요", "start": 0.0, "duration": 1.0}
        ])
        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(cache_db),
        ])

    assert rc == 0
    run_dir = output_dir / "stage0"
    assert run_dir.exists()
    assert (run_dir / "brief.json").exists()
    assert (run_dir / "patterns.json").exists()
    assert (run_dir / "brief.md").exists()
    assert (run_dir / "meta.json").exists()
    assert (run_dir / "inputs" / "transcript_evidence.json").exists()
    assert not (run_dir / "inputs" / "comments.json").exists()

    saved_brief = json.loads((run_dir / "brief.json").read_text(encoding="utf-8"))
    assert saved_brief["video_proposal"]["title_primary"] == "다음 영상 테스트 제목"

    # spec §3.3: top-level fields must be present in saved brief.json
    assert "brief_id" in saved_brief
    assert "generated_at" in saved_brief
    assert saved_brief["generated_at"].endswith("Z")
    assert saved_brief["source_query"] == SAMPLE_STAGE0["query"]
    assert saved_brief["source_candidates"] == len(SAMPLE_STAGE0["candidates"])
    assert "metadata" in saved_brief
    meta_keys = {"captions_available", "comments_analyzed", "analyzed_videos",
                 "model_used", "tokens_estimated"}
    assert meta_keys.issubset(saved_brief["metadata"].keys())
    saved_meta = json.loads((run_dir / "meta.json").read_text(encoding="utf-8"))
    assert saved_meta["transcript_evidence_packs"] == len(SAMPLE_STAGE0["candidates"])


def test_full_pipeline_with_comments(stage0_file, tmp_path):
    output_dir = tmp_path / "out"
    cache_db = tmp_path / "cache.db"

    fake_threads = [{
        "id": "t1",
        "snippet": {"topLevelComment": {"snippet": {
            "authorDisplayName": "u1", "textDisplay": "wow",
            "likeCount": 5, "publishedAt": "2026-04-21T00:00:00Z"
        }}}
    }]

    with patch("yt_benchmarker.transcripts.YouTubeTranscriptApi") as mock_yt, \
         patch("yt_benchmarker.cli.build_service") as mock_build, \
         patch("yt_benchmarker.pass1_patterns.call_claude_json",
               return_value=PASS1_RESPONSE), \
         patch("yt_benchmarker.pass2_brief.call_claude_json",
               return_value=PASS2_RESPONSE):
        mock_yt.return_value.fetch.return_value = FakeFetchedTranscript([
            {"text": "x", "start": 0.0, "duration": 1.0}
        ])
        # Mock the underlying googleapiclient service used by build_service
        svc = MagicMock()
        svc.commentThreads.return_value.list.return_value.execute.return_value = {
            "items": fake_threads
        }
        mock_build.return_value = svc

        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(cache_db),
            "--with-comments",
        ])

    assert rc == 0
    run_dir = output_dir / "stage0"
    assert (run_dir / "inputs" / "comments.json").exists()


def test_skip_pass1_reuses_existing_patterns(stage0_file, tmp_path):
    output_dir = tmp_path / "out"
    run_dir = output_dir / "stage0"
    run_dir.mkdir(parents=True)
    (run_dir / "patterns.json").write_text(
        json.dumps(PASS1_RESPONSE), encoding="utf-8"
    )

    with patch("yt_benchmarker.pass1_patterns.call_claude_json") as p1, \
         patch("yt_benchmarker.pass2_brief.call_claude_json", return_value=PASS2_RESPONSE):
        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(tmp_path / "cache.db"),
            "--skip-pass1",
        ])

    assert rc == 0
    p1.assert_not_called()  # Pass 1 was skipped
    assert (run_dir / "brief.json").exists()


def test_skip_pass1_preserves_existing_transcripts(stage0_file, tmp_path):
    """--skip-pass1 must NOT overwrite existing inputs/transcripts.json."""
    output_dir = tmp_path / "out"
    run_dir = output_dir / "stage0"
    inputs_dir = run_dir / "inputs"
    inputs_dir.mkdir(parents=True)
    (run_dir / "patterns.json").write_text(
        json.dumps(PASS1_RESPONSE), encoding="utf-8"
    )

    # Pre-populate transcripts from a prior normal run
    prior_transcripts = {"v1": "안녕하세요 자막 내용", "v2": None}
    (inputs_dir / "transcripts.json").write_text(
        json.dumps(prior_transcripts, ensure_ascii=False), encoding="utf-8"
    )

    with patch("yt_benchmarker.pass1_patterns.call_claude_json") as p1, \
         patch("yt_benchmarker.pass2_brief.call_claude_json", return_value=PASS2_RESPONSE):
        rc = main([
            str(stage0_file),
            "--output-dir", str(output_dir),
            "--cache-db", str(tmp_path / "cache.db"),
            "--skip-pass1",
        ])

    assert rc == 0
    p1.assert_not_called()

    # transcripts.json must be preserved (not overwritten with {})
    saved_transcripts = json.loads(
        (inputs_dir / "transcripts.json").read_text(encoding="utf-8")
    )
    assert saved_transcripts == prior_transcripts
