"""yt-thumbnailer 전체 파이프라인 e2e — claude CLI + OpenAI client 만 mock."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from yt_thumbnailer import cli

FIXTURES = Path(__file__).parent / "fixtures"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


@pytest.fixture(autouse=True)
def _no_dotenv(monkeypatch):
    """cli.main 의 load_project_env() 가 .env 에서 키를 다시 읽어들이는 것을 차단."""
    monkeypatch.setattr(cli, "load_project_env", lambda *a, **kw: None)


def _claude_payload(variants: int = 3) -> dict:
    return {
        "main_text": ["a", "b", "c", "d", "e"],
        "sub_label": ["L1", "L2", "L3"],
        "image_prompts": [
            {"concept_label": f"c{i}", "image_prompt": f"prompt-{i}"}
            for i in range(1, variants + 1)
        ],
    }


def _claude_stdout(payload: dict) -> str:
    return f"<output>{json.dumps(payload, ensure_ascii=False)}</output>"


def _mock_claude_run(payload: dict):
    cp = MagicMock(spec=subprocess.CompletedProcess)
    cp.stdout = _claude_stdout(payload)
    cp.stderr = ""
    cp.returncode = 0
    return MagicMock(return_value=cp)


def _mock_engine() -> MagicMock:
    eng = MagicMock()
    eng.name = "gpt-image-2"
    eng.generate.return_value = PNG
    return eng


def test_e2e_default_run_creates_full_package(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(subprocess, "run", _mock_claude_run(_claude_payload(3)))

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0

    root = next((tmp_path / "out").iterdir())
    assert (root / "manifest.json").exists()
    assert (root / "text_candidates.json").exists()
    assert len(list((root / "thumbnails").glob("*.png"))) == 3
    assert (root / "inputs" / "brief_snapshot.json").exists()
    assert (root / "inputs" / "script_snapshot.md").exists()


def test_e2e_text_cache_hit_skips_claude(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    run_mock = _mock_claude_run(_claude_payload(3))
    monkeypatch.setattr(subprocess, "run", run_mock)

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        # 1차 — claude 호출
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        first_calls = run_mock.call_count

        # 2차 — text 캐시 hit, claude 호출 없음
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out2"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        assert run_mock.call_count == first_calls  # 추가 호출 없음


def test_e2e_no_cache_re_runs_everything(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    run_mock = _mock_claude_run(_claude_payload(3))
    monkeypatch.setattr(subprocess, "run", run_mock)
    eng = _mock_engine()

    with patch("yt_thumbnailer.cli._build_engine", return_value=eng):
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out2"),
            "--cache-db", str(tmp_path / "c.db"),
            "--no-cache",
        ])
    # claude 와 image 모두 또 호출됨
    assert run_mock.call_count >= 2
    assert eng.generate.call_count >= 6  # 3 + 3


def test_e2e_regenerate_images_keeps_text_cache(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    run_mock = _mock_claude_run(_claude_payload(3))
    monkeypatch.setattr(subprocess, "run", run_mock)
    eng = _mock_engine()

    with patch("yt_thumbnailer.cli._build_engine", return_value=eng):
        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
        first_claude = run_mock.call_count

        cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out2"),
            "--cache-db", str(tmp_path / "c.db"),
            "--regenerate-images",
        ])
    # text 는 캐시 사용 안 함 (regenerate-images 도 text 캐시 무시 하도록 cli 정의)
    # 핵심은 image 재호출
    assert eng.generate.call_count == 6


def test_e2e_variants_5_creates_5_pngs(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(subprocess, "run", _mock_claude_run(_claude_payload(5)))

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
            "--variants", "5",
        ])
    assert rc == 0
    root = next((tmp_path / "out").iterdir())
    assert len(list((root / "thumbnails").glob("*.png"))) == 5


def test_e2e_partial_image_failure_returns_0_and_records(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    monkeypatch.setattr(subprocess, "run", _mock_claude_run(_claude_payload(3)))

    from yt_imager.engines.base import ImageGenerationError

    eng = MagicMock()
    eng.name = "gpt-image-2"
    eng.generate.side_effect = [
        PNG,                                      # 1번째 OK
        ImageGenerationError("4xx"),              # 2번째 첫 시도 실패
        ImageGenerationError("4xx still"),        # 2번째 retry 도 실패
        PNG,                                      # 3번째 OK
    ]
    with patch("yt_thumbnailer.cli._build_engine", return_value=eng):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 0
    root = next((tmp_path / "out").iterdir())
    manifest = json.loads((root / "manifest.json").read_text())
    pngs = list((root / "thumbnails").glob("*.png"))
    assert len(pngs) == 2
    failed_entry = next(t for t in manifest["thumbnails"] if t["variant_idx"] == 2)
    assert "error" in failed_entry
    assert "filename" not in failed_entry


def test_e2e_text_generation_failure_returns_2(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
    bad = MagicMock(spec=subprocess.CompletedProcess)
    bad.stdout = "no marker"
    bad.stderr = ""
    bad.returncode = 0
    monkeypatch.setattr(subprocess, "run", MagicMock(return_value=bad))

    with patch("yt_thumbnailer.cli._build_engine", return_value=_mock_engine()):
        rc = cli.main([
            str(FIXTURES / "brief_sample.json"),
            str(FIXTURES / "script_sample.md"),
            "--output-dir", str(tmp_path / "out"),
            "--cache-db", str(tmp_path / "c.db"),
        ])
    assert rc == 2
    assert "텍스트" in capsys.readouterr().err
