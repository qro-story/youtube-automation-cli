import subprocess
import sys
from io import BytesIO
from unittest.mock import MagicMock, patch

import pytest

from yt_scraper.cli import main


def test_help_runs_without_error():
    result = subprocess.run(
        [sys.executable, "-m", "yt_scraper.cli", "--help"],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0
    assert "yt-scraper" in result.stdout.lower() or "usage" in result.stdout.lower()


def test_help_lists_key_options():
    result = subprocess.run(
        [sys.executable, "-m", "yt_scraper.cli", "--help"],
        capture_output=True,
        text=True,
    )
    out = result.stdout
    for opt in ["--days", "--type", "--region", "--top", "--output", "--include-url"]:
        assert opt in out, f"missing option: {opt}"


def test_no_cache_help_text():
    """--no-cache help should reflect in-memory-only semantics."""
    result = subprocess.run(
        [sys.executable, "-m", "yt_scraper.cli", "--help"],
        capture_output=True,
        text=True,
    )
    assert "in-memory" in result.stdout


def _candidate(video_id: str) -> dict:
    return {
        "video_id": video_id,
        "channel_id": f"channel-{video_id}",
        "channel_title": "Test Channel",
        "subscriber_count": 1000,
        "duration_seconds": 480,
        "published_at": "2026-05-01T00:00:00Z",
        "title": f"Video {video_id}",
        "thumbnail_url": "https://example.test/thumb.jpg",
        "description": "",
        "stats": {"views": 100, "likes": 10, "comments": 1},
    }


def _score_candidates(*, client, cache, candidates: list[dict]) -> list[dict]:
    scored = []
    for c in candidates:
        scored.append(
            {
                **c,
                "scores": {
                    "outlier_score": 1.0,
                    "score_method": "test",
                    "channel_recent_avg_views": 100,
                    "engagement_rate": 0.1,
                },
            }
        )
    return scored


def test_manual_include_url_bypasses_gate_and_is_saved(tmp_path, monkeypatch):
    captured = {}

    def fake_enrich(*, client, cache, video_ids):
        return [_candidate(video_id) for video_id in video_ids]

    def fake_save(payload, output_dir, query):
        captured["payload"] = payload
        captured["output_dir"] = output_dir
        captured["query"] = query
        return tmp_path / "out.json"

    monkeypatch.setenv("YOUTUBE_API_KEY", "test_key")
    with patch("yt_scraper.cli.build_service", return_value=MagicMock()), \
         patch("yt_scraper.cli.search_candidates", return_value=["searchVID01"]), \
         patch("yt_scraper.cli.enrich_videos", side_effect=fake_enrich), \
         patch("yt_scraper.cli.gate_filter", return_value=[]), \
         patch("yt_scraper.cli.score_candidates", side_effect=_score_candidates), \
         patch("yt_scraper.cli.save_payload", side_effect=fake_save):
        rc = main([
            "부자 되는 법",
            "--include-url",
            "https://www.youtube.com/watch?v=0xAH1onGyi8",
            "--no-cache",
            "--output",
            str(tmp_path),
        ])

    assert rc == 0
    payload = captured["payload"]
    assert payload["params"]["source_mode"] == "search_plus_manual"
    assert payload["diagnostics"]["manual_requested"] == 1
    assert payload["diagnostics"]["manual_added"] == 1
    assert payload["candidates"][0]["video_id"] == "0xAH1onGyi8"
    assert payload["candidates"][0]["source"] == "manual_url"
    assert payload["candidates"][0]["source_url"] == (
        "https://www.youtube.com/watch?v=0xAH1onGyi8"
    )


def test_direct_youtube_url_skips_keyword_search(tmp_path, monkeypatch):
    captured = {}

    def fake_enrich(*, client, cache, video_ids):
        return [_candidate(video_id) for video_id in video_ids]

    def fake_save(payload, output_dir, query):
        captured["payload"] = payload
        return tmp_path / "out.json"

    monkeypatch.setenv("YOUTUBE_API_KEY", "test_key")
    with patch("yt_scraper.cli.build_service", return_value=MagicMock()), \
         patch("yt_scraper.cli.search_candidates") as search, \
         patch("yt_scraper.cli.enrich_videos", side_effect=fake_enrich), \
         patch("yt_scraper.cli.score_candidates", side_effect=_score_candidates), \
         patch("yt_scraper.cli.save_payload", side_effect=fake_save):
        rc = main([
            "https://www.youtube.com/watch?v=0xAH1onGyi8",
            "--no-cache",
            "--output",
            str(tmp_path),
        ])

    assert rc == 0
    search.assert_not_called()
    assert captured["payload"]["params"]["source_mode"] == "direct_url"
    assert captured["payload"]["candidates"][0]["video_id"] == "0xAH1onGyi8"


# ---- Error handling tests ----

def _make_http_error(status: int, content: bytes) -> "googleapiclient.errors.HttpError":
    from googleapiclient.errors import HttpError
    resp = MagicMock()
    resp.status = status
    return HttpError(resp=resp, content=content)


def test_invalid_api_key_exits_2_with_message(capsys, monkeypatch):
    """build_service raising HttpError 403 keyInvalid → exit 2 + friendly message."""
    from googleapiclient.errors import HttpError

    err = _make_http_error(403, b'{"error":{"errors":[{"reason":"keyInvalid"}]}}')

    monkeypatch.setenv("YOUTUBE_API_KEY", "bad_key")
    with patch("yt_scraper.cli.build_service", side_effect=err):
        rc = main(["test_query"])

    assert rc == 2
    captured = capsys.readouterr()
    assert "keyInvalid" in captured.err or "invalid" in captured.err.lower()


def test_quota_exceeded_http_error_exits_2(capsys, monkeypatch):
    """build_service raising HttpError 403 quotaExceeded → exit 2 + friendly message."""
    err = _make_http_error(403, b'{"error":{"errors":[{"reason":"quotaExceeded"}]}}')

    monkeypatch.setenv("YOUTUBE_API_KEY", "some_key")
    with patch("yt_scraper.cli.build_service", side_effect=err):
        rc = main(["test_query"])

    assert rc == 2
    captured = capsys.readouterr()
    assert "quota" in captured.err.lower()


def test_missing_api_key_runtime_error_exits_2(capsys, monkeypatch):
    """build_service raising RuntimeError (no API key) → exit 2 + friendly message."""
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)
    with patch("yt_scraper.cli.build_service",
               side_effect=RuntimeError("YOUTUBE_API_KEY not set. Copy .env.example to .env and fill it in.")):
        rc = main(["test_query"])

    assert rc == 2
    captured = capsys.readouterr()
    assert "YOUTUBE_API_KEY" in captured.err


def test_quota_exceeded_error_exits_2(capsys, monkeypatch):
    """QuotaExceededError raised during pipeline → exit 2 + message."""
    from yt_scraper.api.quota import QuotaExceededError

    monkeypatch.setenv("YOUTUBE_API_KEY", "some_key")
    with patch("yt_scraper.cli.build_service", return_value=MagicMock()), \
         patch("yt_scraper.cli._run_pipeline", side_effect=QuotaExceededError("quota at 95%")):
        rc = main(["test_query"])

    assert rc == 2
    captured = capsys.readouterr()
    assert "quota" in captured.err.lower()


def test_generic_403_http_error_exits_2(capsys, monkeypatch):
    """Generic 403 HttpError (not keyInvalid/quotaExceeded) → exit 2 + message."""
    err = _make_http_error(403, b'{"error":{"errors":[{"reason":"forbidden"}]}}')

    monkeypatch.setenv("YOUTUBE_API_KEY", "some_key")
    with patch("yt_scraper.cli.build_service", side_effect=err):
        rc = main(["test_query"])

    assert rc == 2
    captured = capsys.readouterr()
    assert "403" in captured.err
