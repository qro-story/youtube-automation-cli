"""prompts/ 디렉토리의 system.md / user.md.tmpl 존재 + 형식 sanity 테스트."""

from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parents[2] / "src" / "yt_scriptwriter" / "prompts"


def test_system_prompt_exists() -> None:
    p = PROMPTS_DIR / "system.md"
    assert p.exists()
    text = p.read_text(encoding="utf-8")
    assert "<output>" in text
    assert "씬 단위 마크다운" in text


def test_user_prompt_template_exists() -> None:
    p = PROMPTS_DIR / "user.md.tmpl"
    assert p.exists()
    text = p.read_text(encoding="utf-8")
    assert "{brief_json}" in text
    assert "{sample_title}" in text
