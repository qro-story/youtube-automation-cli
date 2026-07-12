"""yt_scriptwriter.generate 단위 테스트 — claude/cache mock."""

import pytest

from yt_scriptwriter import generate


SAMPLE_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "source_query": "AI 뉴스",
    "video_proposal": {
        "title_primary": "GPT-5 출시 시점 분석",
        "hook_first_5s": "지금부터 5분 안에...",
        "topic_angle": "출시 지연 이유",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분한 정보 전달",
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
        {"section": "Intro", "duration_s": 30, "content": "..."},
    ],
    "key_talking_points": ["내부 leak 정황"],
}

CHANNEL_CONTEXT = {
    "channel": {"slug": "maeumchapter", "display_name": "마음챕터"},
    "profile": {
        "voice": {"tone": "차분하지만 첫 문장은 분명하게"},
        "avoid_patterns": ["초반 정의 설명"],
        "script_rules": {
            "retention_goal_avg_percentage": 35,
            "intro_policy": "첫 15초 안에 고민과 기준을 제시",
        },
    },
    "learning_state": {
        "retention_issues": ["초반 30~60초 이탈"],
    },
}


SAMPLE_CLAUDE_RESPONSE = """OK, 작성합니다.

<output>
# GPT-5 출시 시점 분석

<!-- target_length_s: 480, target_type: long, style_tone: 차분한 정보 전달 -->

## Scene 1 — Hook
<!-- duration_s: 8, visual_hint: 클로즈업 -->

지금부터 5분 안에 알려드리는 정황 5가지를 들으면, GPT-5 출시일이 더 이상 미스터리가 아닙니다.

## Scene 2 — Intro
<!-- duration_s: 30, visual_hint: 콜라주 -->

OpenAI 가 GPT-5 출시를 의도적으로 미루는 진짜 이유.
</output>"""


class FakeCache:
    """Cache 인터페이스 호환 in-memory mock."""

    def __init__(self) -> None:
        self.store: dict[tuple[str, str], dict] = {}

    def get(self, namespace: str, key: str) -> dict | None:
        return self.store.get((namespace, key))

    def set(self, namespace: str, key: str, value: dict, ttl) -> None:
        self.store[(namespace, key)] = value


def test_input_hash_deterministic() -> None:
    h1 = generate.input_hash(SAMPLE_BRIEF)
    h2 = generate.input_hash(SAMPLE_BRIEF)
    assert h1 == h2
    assert len(h1) == 64  # sha256 hex


def test_input_hash_changes_on_brief_change() -> None:
    h1 = generate.input_hash(SAMPLE_BRIEF)
    brief2 = {**SAMPLE_BRIEF, "source_query": "다른 검색어"}
    h2 = generate.input_hash(brief2)
    assert h1 != h2


def test_input_hash_changes_on_channel_context_change() -> None:
    h1 = generate.input_hash(SAMPLE_BRIEF)
    h2 = generate.input_hash(SAMPLE_BRIEF, channel_context=CHANNEL_CONTEXT)
    assert h1 != h2


def test_extract_output_marker_normal() -> None:
    md = generate.extract_output_marker(SAMPLE_CLAUDE_RESPONSE)
    assert md.startswith("# GPT-5 출시 시점 분석")
    assert "## Scene 2" in md


def test_extract_output_marker_missing_raises() -> None:
    with pytest.raises(generate.OutputMarkerError):
        generate.extract_output_marker("응답에 마커 없음")


def test_render_user_prompt_includes_brief() -> None:
    rendered = generate.render_user_prompt(SAMPLE_BRIEF)
    assert "GPT-5 출시 시점 분석" in rendered
    assert "ai-news-20260507-103000" in rendered or "AI 뉴스" in rendered


def test_render_user_prompt_includes_channel_context() -> None:
    rendered = generate.render_user_prompt(
        SAMPLE_BRIEF,
        channel_context=CHANNEL_CONTEXT,
    )
    assert "ChannelContext" in rendered
    assert "차분하지만" in rendered
    assert "첫 15초" in rendered
    assert "retention_goal: 35" in rendered


def test_generate_oneshot_calls_claude_and_returns(monkeypatch) -> None:
    cache = FakeCache()
    captured: dict = {}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        captured["prompt"] = prompt
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    md, meta = generate.generate_script(
        SAMPLE_BRIEF,
        cache=cache,
        channel_context=CHANNEL_CONTEXT,
    )

    assert md.startswith("<!-- yt-scriptwriter@")
    assert "## Scene 1" in md
    assert meta["scene_count"] == 2
    assert meta["duration_seconds_sum"] == 38
    assert meta["cache_hit"] is False
    assert "GPT-5 출시 시점 분석" in captured["prompt"]
    assert "첫 15초" in captured["prompt"]


def test_generate_oneshot_caches_result(monkeypatch) -> None:
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    # 1차 호출
    generate.generate_script(SAMPLE_BRIEF, cache=cache)
    # 2차 호출 (cache hit)
    md, meta = generate.generate_script(SAMPLE_BRIEF, cache=cache)

    assert call_count["n"] == 1, "2차 호출은 캐시 hit 여야 한다"
    assert meta["cache_hit"] is True


def test_generate_oneshot_skip_cache_bypasses(monkeypatch) -> None:
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    generate.generate_script(SAMPLE_BRIEF, cache=cache)
    generate.generate_script(SAMPLE_BRIEF, cache=cache, skip_cache=True)

    assert call_count["n"] == 2


def test_generate_strategy_per_scene_raises() -> None:
    with pytest.raises(NotImplementedError, match="per_scene"):
        generate.generate_script(SAMPLE_BRIEF, cache=FakeCache(), strategy="per_scene")


def test_generate_strategy_hybrid_raises() -> None:
    with pytest.raises(NotImplementedError, match="hybrid"):
        generate.generate_script(SAMPLE_BRIEF, cache=FakeCache(), strategy="hybrid")


def test_generate_oneshot_retries_on_marker_missing(monkeypatch) -> None:
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        if call_count["n"] == 1:
            return "응답에 마커 없음"
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    md, meta = generate.generate_script(SAMPLE_BRIEF, cache=cache)

    assert call_count["n"] == 2
    assert "## Scene 1" in md


def test_generate_oneshot_fails_after_retry(monkeypatch) -> None:
    cache = FakeCache()

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        return "응답에 마커 없음"

    monkeypatch.setattr(generate, "call_claude", fake_call)

    with pytest.raises(generate.OutputMarkerError):
        generate.generate_script(SAMPLE_BRIEF, cache=cache)


# 마커는 있지만 형식이 어긋난 응답 (씬 메타 주석 누락)
SAMPLE_BAD_FORMAT_RESPONSE = """<output>
# GPT-5 출시 시점 분석

<!-- target_length_s: 480, target_type: long, style_tone: 차분 -->

## Scene 1 — Hook

본문 (메타 주석 없음)

## Scene 2 — Intro

본문
</output>"""


def test_generate_oneshot_retries_on_format_error_then_succeed(monkeypatch) -> None:
    """1차 응답이 형식 검증 실패 → 2차 OK → 성공."""
    cache = FakeCache()
    call_count = {"n": 0}

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        call_count["n"] += 1
        if call_count["n"] == 1:
            return SAMPLE_BAD_FORMAT_RESPONSE
        return SAMPLE_CLAUDE_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    md, meta = generate.generate_script(SAMPLE_BRIEF, cache=cache)

    assert call_count["n"] == 2
    assert "## Scene 1" in md
    assert meta["cache_hit"] is False


def test_generate_oneshot_format_error_after_retry_raises(monkeypatch) -> None:
    """항상 형식 검증 실패 → ScriptFormatError 재raise."""
    cache = FakeCache()

    def fake_call(prompt: str, timeout_s: int = 300) -> str:
        return SAMPLE_BAD_FORMAT_RESPONSE

    monkeypatch.setattr(generate, "call_claude", fake_call)

    from yt_scriptwriter.render import ScriptFormatError

    with pytest.raises(ScriptFormatError):
        generate.generate_script(SAMPLE_BRIEF, cache=cache)
