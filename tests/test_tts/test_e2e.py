"""yt_tts 전체 파이프라인 E2E (모든 외부 API mock + tmp_path)."""

import json
import os
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_tts import align, cli


FIXTURES = Path(__file__).parent / "fixtures"
SAMPLE_AUDIO_BYTES = (FIXTURES / "silent_1s.mp3").read_bytes()
SAMPLE_WHISPER_JSON = json.loads(
    (FIXTURES / "whisper_response.json").read_text(encoding="utf-8")
)
SAMPLE_SCRIPT = (FIXTURES / "script_sample.md").read_text(encoding="utf-8")


@pytest.fixture(autouse=True)
def _set_openai_key(monkeypatch):
    """모든 e2e 테스트에 OPENAI_API_KEY 환경변수 설정."""
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-fake")


@pytest.fixture
def fake_engine_factory(monkeypatch):
    """OpenAITTSEngine.synthesize 를 mock 으로 교체. 호출 횟수 추적."""
    counter = {"n": 0}

    def install():
        from yt_tts.engines.openai import OpenAITTSEngine

        def fake_synthesize(self, text, voice, model, speed):
            counter["n"] += 1
            return SAMPLE_AUDIO_BYTES

        # __init__ 의 OpenAI() 호출도 mock (API key 없는 환경)
        def fake_init(self, api_key=None, client=None):
            self._client = MagicMock()

        monkeypatch.setattr(OpenAITTSEngine, "__init__", fake_init)
        monkeypatch.setattr(OpenAITTSEngine, "synthesize", fake_synthesize)
        return counter

    return install


@pytest.fixture
def fake_whisper_factory(monkeypatch):
    """align.whisper_transcribe 를 mock. 호출 횟수 추적."""
    counter = {"n": 0}

    def install(response=SAMPLE_WHISPER_JSON):
        def fake(audio_path, language, client, prompt=None):
            counter["n"] += 1
            return response

        monkeypatch.setattr(align, "whisper_transcribe", fake)
        # OpenAI() 호출도 mock
        import openai
        monkeypatch.setattr(openai, "OpenAI", lambda *a, **kw: MagicMock())
        return counter

    return install


def _write_script(tmp_path: Path) -> Path:
    p = tmp_path / "script.md"
    p.write_text(SAMPLE_SCRIPT, encoding="utf-8")
    return p


# ─── 정상 흐름 ───────────────────────────────────────────────────────

def test_e2e_full_pipeline(
    tmp_path: Path, fake_engine_factory, fake_whisper_factory, monkeypatch
) -> None:
    fake_engine_factory()
    fake_whisper_factory()
    script_path = _write_script(tmp_path)
    output_events = []
    monkeypatch.setattr(
        cli,
        "emit_output_saved",
        lambda **kwargs: output_events.append(kwargs),
    )

    rc = cli.main([
        str(script_path),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "cache.db"),
    ])
    assert rc == 0

    out_dir = tmp_path / "out" / "ai-news-20260507-103000"
    assert (out_dir / "audio.mp3").exists()
    assert (out_dir / "subtitles.srt").exists()
    assert (out_dir / "meta.json").exists()
    assert (out_dir / "inputs" / "script_snapshot.md").exists()

    # per-scene mp3 files (script_sample.md has 2 scenes)
    assert (out_dir / "scenes" / "scene_01.mp3").exists()
    assert (out_dir / "scenes" / "scene_02.mp3").exists()

    meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["engine"] == "openai"
    assert meta["voice"] == "nova"
    assert meta["subtitle_count"] == 6
    assert meta["tts_cache_hit"] is False
    assert meta["tts_scene_cache_hits"] == [False, False]
    assert meta["alignment_cache_hit"] is False
    assert any(
        event["output_type"] == "audio_pack"
        and event["file_path"].endswith("meta.json")
        for event in output_events
    )


# ─── 캐시 hit (TTS + alignment 둘 다) ────────────────────────────────

def test_e2e_cache_hit_skips_both(
    tmp_path: Path, fake_engine_factory, fake_whisper_factory
) -> None:
    tts_counter = fake_engine_factory()
    whisper_counter = fake_whisper_factory()
    script_path = _write_script(tmp_path)
    cache_db = tmp_path / "cache.db"

    cli.main([
        str(script_path),
        "--output-dir", str(tmp_path / "out1"),
        "--cache-db", str(cache_db),
    ])
    cli.main([
        str(script_path),
        "--output-dir", str(tmp_path / "out2"),
        "--cache-db", str(cache_db),
    ])

    # script_sample.md 에 씬 2개 → 첫 번째 실행 2 calls, 두 번째는 캐시 hit → 0 calls
    assert tts_counter["n"] == 2, "두 번째는 TTS 캐시 hit (씬 2개 × 1회)"
    assert whisper_counter["n"] == 1, "두 번째는 alignment 캐시 hit"


# ─── --no-tts-cache (TTS 다시, alignment 캐시) ───────────────────────

def test_e2e_no_tts_cache_bypasses_tts_only(
    tmp_path: Path, fake_engine_factory, fake_whisper_factory
) -> None:
    tts_counter = fake_engine_factory()
    whisper_counter = fake_whisper_factory()
    script_path = _write_script(tmp_path)
    cache_db = tmp_path / "cache.db"

    cli.main([str(script_path), "--output-dir", str(tmp_path / "o1"),
              "--cache-db", str(cache_db)])
    cli.main([str(script_path), "--output-dir", str(tmp_path / "o2"),
              "--cache-db", str(cache_db), "--no-tts-cache"])

    # 씬 2개 × 2회(run1 캐시 miss + run2 --no-tts-cache 강제 재합성) = 4
    assert tts_counter["n"] == 4  # TTS 다시 (씬 2개 × 2 runs)
    # alignment 는 audio bytes 가 동일하면 hit, 다른 audio 면 miss
    # mock 이 항상 같은 bytes 반환하므로 hit
    assert whisper_counter["n"] == 1


# ─── --no-cache (둘 다) ──────────────────────────────────────────────

def test_e2e_no_cache_bypasses_both(
    tmp_path: Path, fake_engine_factory, fake_whisper_factory
) -> None:
    tts_counter = fake_engine_factory()
    whisper_counter = fake_whisper_factory()
    script_path = _write_script(tmp_path)
    cache_db = tmp_path / "cache.db"

    cli.main([str(script_path), "--output-dir", str(tmp_path / "o1"),
              "--cache-db", str(cache_db)])
    cli.main([str(script_path), "--output-dir", str(tmp_path / "o2"),
              "--cache-db", str(cache_db), "--no-cache"])

    # 씬 2개 × 2 runs = 4 TTS calls; --no-cache 로 alignment 도 2회
    assert tts_counter["n"] == 4
    assert whisper_counter["n"] == 2


# ─── 미지원 engine ───────────────────────────────────────────────────

def test_e2e_unsupported_engine_returns_2(
    tmp_path: Path, fake_engine_factory, fake_whisper_factory
) -> None:
    fake_engine_factory()
    fake_whisper_factory()
    script_path = _write_script(tmp_path)

    rc = cli.main([
        str(script_path),
        "--engine", "elevenlabs",
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "cache.db"),
    ])
    assert rc == 2


# ─── OPENAI_API_KEY 누락 ────────────────────────────────────────────

def test_e2e_missing_api_key_returns_1(
    tmp_path: Path, monkeypatch
) -> None:
    # cli.main 의 load_dotenv() 가 cwd 의 .env 를 다시 읽어 OPENAI_API_KEY 를
    # 복구하는 것을 막기 위해 .env 가 없는 tmp_path 로 cwd 를 옮긴다.
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    script_path = _write_script(tmp_path)

    rc = cli.main([
        str(script_path),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "cache.db"),
    ])
    assert rc == 1


# ─── script.md 파일 없음 ────────────────────────────────────────────

def test_e2e_missing_script_returns_1(tmp_path: Path) -> None:
    rc = cli.main([
        str(tmp_path / "nope.md"),
        "--output-dir", str(tmp_path / "out"),
        "--cache-db", str(tmp_path / "cache.db"),
    ])
    assert rc == 1
