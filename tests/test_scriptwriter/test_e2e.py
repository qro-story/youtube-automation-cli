"""yt_scriptwriter 전체 파이프라인 E2E (claude mock + tmp_path)."""

import json
from pathlib import Path

import pytest

from yt_scriptwriter import cli, generate


FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def brief_sample() -> dict:
    return json.loads(
        (FIXTURES / "brief_sample.json").read_text(encoding="utf-8")
    )


@pytest.fixture
def claude_response_sample() -> str:
    return (FIXTURES / "claude_response_sample.md").read_text(encoding="utf-8")


@pytest.fixture
def fake_call_factory(monkeypatch, claude_response_sample):
    """call_claude 를 mock 으로 교체. 호출 횟수도 추적."""
    counter = {"n": 0}

    def install(response_func=None) -> dict:
        def fake_call(prompt: str, timeout_s: int = 300) -> str:
            counter["n"] += 1
            if response_func is not None:
                return response_func(counter["n"], prompt)
            return claude_response_sample

        monkeypatch.setattr(generate, "call_claude", fake_call)
        return counter

    return install


def _write_brief(tmp_path: Path, brief: dict) -> Path:
    p = tmp_path / "brief.json"
    p.write_text(json.dumps(brief, ensure_ascii=False), encoding="utf-8")
    return p


def test_e2e_full_pipeline(tmp_path: Path, brief_sample, fake_call_factory) -> None:
    fake_call_factory()
    brief_path = _write_brief(tmp_path, brief_sample)

    rc = cli.main([
        str(brief_path),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "cache.db"),
    ])
    assert rc == 0

    out_dir = tmp_path / "out" / "ai-news-20260507-103000"
    assert (out_dir / "script.md").exists()
    assert (out_dir / "meta.json").exists()
    assert (out_dir / "inputs" / "brief_snapshot.json").exists()

    script = (out_dir / "script.md").read_text(encoding="utf-8")
    assert script.startswith("<!-- yt-scriptwriter@")
    assert "## Scene 1" in script
    assert "## Scene 6" in script

    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["scene_count"] == 6
    assert meta["duration_seconds_sum"] == 8 + 30 + 120 + 120 + 90 + 60


def test_e2e_cache_hit_skips_claude(tmp_path: Path, brief_sample, fake_call_factory) -> None:
    counter = fake_call_factory()
    brief_path = _write_brief(tmp_path, brief_sample)
    cache_db = tmp_path / "cache.db"

    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out1"),
              "--cache-db", str(cache_db)])
    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out2"),
              "--cache-db", str(cache_db)])

    assert counter["n"] == 1, "두 번째 실행은 cache hit 여야 함"

    meta2 = json.loads(
        (tmp_path / "out2" / "ai-news-20260507-103000" / "meta.json")
        .read_text(encoding="utf-8")
    )
    assert meta2["cache_hit"] is True


def test_e2e_no_cache_flag_bypasses(tmp_path: Path, brief_sample, fake_call_factory) -> None:
    counter = fake_call_factory()
    brief_path = _write_brief(tmp_path, brief_sample)
    cache_db = tmp_path / "cache.db"

    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out1"),
              "--cache-db", str(cache_db)])
    cli.main([str(brief_path), "--output-dir", str(tmp_path / "out2"),
              "--cache-db", str(cache_db), "--no-cache"])

    assert counter["n"] == 2


def test_e2e_marker_missing_then_succeed(
    tmp_path: Path, brief_sample, fake_call_factory, claude_response_sample
) -> None:
    def response_func(n: int, prompt: str) -> str:
        if n == 1:
            return "마커 없는 응답"
        return claude_response_sample

    counter = fake_call_factory(response_func=response_func)
    brief_path = _write_brief(tmp_path, brief_sample)

    rc = cli.main([str(brief_path),
                   "--output-dir", str(tmp_path / "out"),
                   "--cache-db", str(tmp_path / "cache.db")])

    assert rc == 0
    assert counter["n"] == 2


def test_e2e_marker_missing_after_retry_fails(
    tmp_path: Path, brief_sample, fake_call_factory
) -> None:
    fake_call_factory(response_func=lambda n, p: "마커 없는 응답")
    brief_path = _write_brief(tmp_path, brief_sample)

    rc = cli.main([str(brief_path),
                   "--output-dir", str(tmp_path / "out"),
                   "--cache-db", str(tmp_path / "cache.db")])

    assert rc == 2


def test_e2e_brief_missing_field_fails(tmp_path: Path) -> None:
    bad = {"brief_id": "x"}  # video_proposal/structure 누락
    p = tmp_path / "bad.json"
    p.write_text(json.dumps(bad), encoding="utf-8")

    rc = cli.main([str(p), "--output-dir", str(tmp_path / "out"),
                   "--cache-db", str(tmp_path / "cache.db")])

    assert rc == 1
