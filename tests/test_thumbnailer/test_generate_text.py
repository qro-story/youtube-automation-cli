"""generate_text 단위 테스트 — claude CLI subprocess mock + JSON 추출 + retry."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from yt_thumbnailer.generate_text import (
    TextGenerationError,
    extract_marker_json,
    generate_text_candidates,
    render_user_prompt,
)
from yt_thumbnailer.load import BriefDoc, ScriptDoc

FIXTURES = Path(__file__).parent / "fixtures"


def _brief() -> BriefDoc:
    return BriefDoc(
        brief_id="x",
        proposed_title="제목",
        hook="후킹",
        topic_angle="앵글",
        key_talking_points=["A", "B"],
        raw={},
    )


def _script() -> ScriptDoc:
    return ScriptDoc(
        brief_id="x",
        h1="제목",
        scene1_text="1씬 대본",
        style_tone="긴장",
        raw="",
    )


CHANNEL_CONTEXT = {
    "channel": {"slug": "maeumchapter", "display_name": "마음챕터"},
    "profile": {
        "voice": {"tone": "차분하지만 선명한 상담형"},
        "packaging_rules": {
            "title_role": "구체적 행동 판단",
            "thumbnail_role": "자기 투영",
            "avoid_repetition": True,
        },
    },
    "learning_state": {
        "winning_title_patterns": ["~해도 되는 타이밍 N가지"],
        "next_experiments": ["먼저 연락해도 되는 타이밍"],
    },
}


def _valid_payload(variants: int = 3) -> dict:
    return {
        "main_text": ["a", "b", "c", "d", "e"],
        "sub_label": ["x", "y", "z"],
        "image_prompts": [
            {"concept_label": f"concept-{i}", "image_prompt": f"prompt {i}"}
            for i in range(1, variants + 1)
        ],
    }


def _wrap(payload: dict) -> str:
    return f"<output>\n{json.dumps(payload, ensure_ascii=False)}\n</output>"


# ---------- extract_marker_json ----------


def test_extract_marker_json_basic():
    payload = _valid_payload()
    out = extract_marker_json(_wrap(payload))
    assert out == payload


def test_extract_marker_json_no_marker_raises():
    with pytest.raises(TextGenerationError, match="output"):
        extract_marker_json("no marker here")


def test_extract_marker_json_invalid_json_raises():
    with pytest.raises(TextGenerationError, match="JSON"):
        extract_marker_json("<output>not-json{{{</output>")


# ---------- render_user_prompt ----------


def test_render_user_prompt_substitutes_all_variables():
    rendered = render_user_prompt(_brief(), _script(), variants=3)
    assert "제목" in rendered
    assert "후킹" in rendered
    assert "1씬 대본" in rendered
    assert "긴장" in rendered
    assert "variants: 3" in rendered


def test_render_user_prompt_includes_channel_packaging_guidance():
    rendered = render_user_prompt(
        _brief(),
        _script(),
        variants=3,
        channel_context=CHANNEL_CONTEXT,
    )
    assert "ChannelContext" in rendered
    assert "title_role" in rendered
    assert "thumbnail_role" in rendered
    assert "packaging guidance only" in rendered


# ---------- generate_text_candidates ----------


def _claude_mock(stdout: str, returncode: int = 0):
    cp = MagicMock(spec=subprocess.CompletedProcess)
    cp.stdout = stdout
    cp.stderr = ""
    cp.returncode = returncode
    return cp


def test_generate_text_success_first_try(monkeypatch):
    mock_run = MagicMock(return_value=_claude_mock(_wrap(_valid_payload(3))))
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)

    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert len(result["image_prompts"]) == 3
    assert mock_run.call_count == 1


def test_generate_text_passes_channel_context_to_prompt(monkeypatch):
    mock_run = MagicMock(return_value=_claude_mock(_wrap(_valid_payload(3))))
    monkeypatch.setattr(subprocess, "run", mock_run)

    generate_text_candidates(
        _brief(),
        _script(),
        variants=3,
        channel_context=CHANNEL_CONTEXT,
    )

    cmd = mock_run.call_args.args[0]
    assert "마음챕터" in cmd[2]
    assert "title_role" in cmd[2]


def test_generate_text_retries_on_marker_missing(monkeypatch):
    bad = _claude_mock("garbage no marker")
    good = _claude_mock(_wrap(_valid_payload(3)))
    mock_run = MagicMock(side_effect=[bad, good])
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)

    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert mock_run.call_count == 2


def test_generate_text_two_failures_raises(monkeypatch):
    bad = _claude_mock("no marker")
    mock_run = MagicMock(side_effect=[bad, bad])
    monkeypatch.setattr(subprocess, "run", mock_run)

    with pytest.raises(TextGenerationError):
        generate_text_candidates(_brief(), _script(), variants=3)


def test_generate_text_validates_variants_count(monkeypatch):
    # variants=3 인데 응답이 image_prompts 2개만
    payload = _valid_payload(2)
    mock_run = MagicMock(return_value=_claude_mock(_wrap(payload)))
    monkeypatch.setattr(subprocess, "run", mock_run)

    # 한 번 retry 후도 같은 응답 → 실패
    monkeypatch.setattr(
        subprocess, "run", MagicMock(return_value=_claude_mock(_wrap(payload)))
    )

    with pytest.raises(TextGenerationError, match="variants"):
        generate_text_candidates(_brief(), _script(), variants=3)


def test_generate_text_validates_main_text_count(monkeypatch):
    payload = _valid_payload(3)
    payload["main_text"] = ["a", "b"]  # 5개여야 함
    mock_run = MagicMock(return_value=_claude_mock(_wrap(payload)))
    monkeypatch.setattr(subprocess, "run", mock_run)

    with pytest.raises(TextGenerationError, match="main_text"):
        generate_text_candidates(_brief(), _script(), variants=3)


def test_generate_text_claude_nonzero_exit_retries(monkeypatch):
    fail = _claude_mock("", returncode=1)
    good = _claude_mock(_wrap(_valid_payload(3)))
    mock_run = MagicMock(side_effect=[fail, good])
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)
    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert mock_run.call_count == 2


def test_generate_text_timeout_retries(monkeypatch):
    timeout_exc = subprocess.TimeoutExpired(cmd=["claude"], timeout=1)
    good = _claude_mock(_wrap(_valid_payload(3)))
    mock_run = MagicMock(side_effect=[timeout_exc, good])
    monkeypatch.setattr(subprocess, "run", mock_run)

    result = generate_text_candidates(_brief(), _script(), variants=3)
    assert result["main_text"] == _valid_payload(3)["main_text"]
    assert mock_run.call_count == 2
