"""yt_scriptwriter.cli 단위 테스트 — 인자 파싱 + brief 로드."""

import json
from pathlib import Path

import pytest

from yt_scriptwriter import cli


VALID_BRIEF = {
    "brief_id": "ai-news-20260507-103000",
    "source_query": "AI 뉴스",
    "video_proposal": {
        "title_primary": "X",
        "target_length_seconds": 480,
        "target_type": "long",
        "style_tone": "차분",
    },
    "structure": [
        {"section": "Hook", "duration_s": 8, "content": "..."},
    ],
}


def test_parse_args_positional_only() -> None:
    args = cli.parse_args(["path/to/brief.json"])
    assert args.brief_path == Path("path/to/brief.json")
    assert args.strategy == "oneshot"
    assert args.no_cache is False


def test_parse_args_with_options() -> None:
    args = cli.parse_args([
        "brief.json",
        "--output-dir", "out",
        "--channel", "maeumchapter",
        "--channel-context", "output/channel_contexts/run_1_scriptwriter.json",
        "--strategy", "oneshot",
        "--no-cache",
        "--cache-db", "/tmp/x.db",
    ])
    assert args.brief_path == Path("brief.json")
    assert args.output_dir == Path("out")
    assert args.channel == "maeumchapter"
    assert args.channel_context == Path("output/channel_contexts/run_1_scriptwriter.json")
    assert args.no_cache is True
    assert args.cache_db == Path("/tmp/x.db")


def test_load_brief_normal(tmp_path: Path) -> None:
    p = tmp_path / "brief.json"
    p.write_text(json.dumps(VALID_BRIEF, ensure_ascii=False), encoding="utf-8")
    loaded = cli.load_brief(p)
    assert loaded["brief_id"] == "ai-news-20260507-103000"


def test_load_brief_missing_file_raises(tmp_path: Path) -> None:
    with pytest.raises(cli.BriefLoadError, match="파일이 없"):
        cli.load_brief(tmp_path / "nope.json")


def test_load_brief_invalid_json_raises(tmp_path: Path) -> None:
    p = tmp_path / "bad.json"
    p.write_text("{not json", encoding="utf-8")
    with pytest.raises(cli.BriefLoadError, match="JSON"):
        cli.load_brief(p)


def test_load_brief_missing_required_field_raises(tmp_path: Path) -> None:
    bad = dict(VALID_BRIEF)
    del bad["video_proposal"]
    p = tmp_path / "b.json"
    p.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(cli.BriefLoadError, match="video_proposal"):
        cli.load_brief(p)


def test_load_brief_missing_structure_raises(tmp_path: Path) -> None:
    bad = dict(VALID_BRIEF)
    bad["structure"] = []
    p = tmp_path / "b.json"
    p.write_text(json.dumps(bad), encoding="utf-8")
    with pytest.raises(cli.BriefLoadError, match="structure"):
        cli.load_brief(p)


# ---------- _validate_brief_structure ----------


def _brief_with_structure(target_s: int, durations: list[int]) -> dict:
    return {
        "brief_id": "x",
        "video_proposal": {
            "title_primary": "T",
            "target_length_seconds": target_s,
            "target_type": "long",
            "style_tone": "차분",
        },
        "structure": [
            {"section": f"S{i}", "duration_s": d, "content": "..."}
            for i, d in enumerate(durations, 1)
        ],
    }


def test_validate_structure_pass_within_tolerance() -> None:
    # 240 vs sum 245 = +2.08% (≤5%)
    brief = _brief_with_structure(240, [40, 100, 100, 5])
    assert cli._validate_brief_structure(brief) is None


def test_validate_structure_warns_when_over_tolerance() -> None:
    # 240 vs sum 360 = +50%
    brief = _brief_with_structure(240, [60, 60, 240])
    msg = cli._validate_brief_structure(brief)
    assert msg is not None
    assert "+50" in msg or "+50.0" in msg
    assert "240s" in msg


def test_validate_structure_warns_when_under_tolerance() -> None:
    # 240 vs sum 100 = -58.3%
    brief = _brief_with_structure(240, [50, 50])
    msg = cli._validate_brief_structure(brief)
    assert msg is not None
    assert "-58" in msg


def test_validate_structure_skip_when_target_missing() -> None:
    # target_length_seconds 자체가 없으면 검증 skip
    brief = {"brief_id": "x", "video_proposal": {}, "structure": [{"duration_s": 100}]}
    assert cli._validate_brief_structure(brief) is None


def test_validate_structure_warns_on_zero_sum() -> None:
    brief = _brief_with_structure(240, [0, 0])
    msg = cli._validate_brief_structure(brief)
    assert msg is not None
    assert "0" in msg


def test_validate_structure_handles_non_int_duration() -> None:
    brief = _brief_with_structure(240, [60, 60])
    brief["structure"][0]["duration_s"] = "not-a-number"
    msg = cli._validate_brief_structure(brief)
    assert msg is not None
    assert "정수" in msg
