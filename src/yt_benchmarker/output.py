"""Save Stage 1 results to disk and render human-readable markdown."""

from __future__ import annotations

import json
from pathlib import Path


def save_results(
    brief: dict,
    patterns: dict,
    meta: dict,
    transcripts: dict[str, str | None],
    comments: dict[str, list[dict]] | None,
    output_root: Path,
    run_dir_name: str,
    brief_filename_suffix: str | None = None,
    evidence_packs: list[dict] | None = None,
) -> dict[str, Path]:
    """Write all output artifacts. Returns a dict of created paths.

    brief_filename_suffix 가 주어지면 brief.json/brief.md 만 brief_<suffix>.json /
    brief_<suffix>.md 로 저장. patterns.json / meta.json / inputs/ 는 항상 동일 이름.
    """
    run_dir = Path(output_root) / run_dir_name
    inputs_dir = run_dir / "inputs"
    run_dir.mkdir(parents=True, exist_ok=True)
    inputs_dir.mkdir(parents=True, exist_ok=True)

    brief_stem = "brief" if not brief_filename_suffix else f"brief_{brief_filename_suffix}"

    paths = {
        "run_dir": run_dir,
        "brief_json": run_dir / f"{brief_stem}.json",
        "patterns_json": run_dir / "patterns.json",
        "brief_md": run_dir / f"{brief_stem}.md",
        "meta_json": run_dir / "meta.json",
    }

    paths["brief_json"].write_text(
        json.dumps(brief, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    paths["patterns_json"].write_text(
        json.dumps(patterns, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    paths["meta_json"].write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    (inputs_dir / "transcripts.json").write_text(
        json.dumps(transcripts, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    if comments is not None:
        (inputs_dir / "comments.json").write_text(
            json.dumps(comments, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    if evidence_packs is not None:
        (inputs_dir / "transcript_evidence.json").write_text(
            json.dumps(evidence_packs, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    paths["brief_md"].write_text(
        render_brief_markdown(brief, source_query=meta.get("source_query", "")),
        encoding="utf-8",
    )

    return paths


def render_brief_markdown(brief: dict, source_query: str) -> str:
    """Render a brief.json into human-readable Korean markdown."""
    proposal = brief.get("video_proposal", {})
    structure = brief.get("structure", [])
    talking = brief.get("key_talking_points", [])
    analysis = brief.get("analysis", {})

    lines = [
        f"# 영상 Brief — {source_query}",
        "",
        "## 제목",
        f"- **주 제목**: {proposal.get('title_primary', '')}",
    ]
    alts = proposal.get("title_alternatives", []) or []
    if alts:
        lines.append("- **대안**:")
        for alt in alts:
            lines.append(f"  - {alt}")
    lines += [
        "",
        "## 훅 (5초)",
        f"> {proposal.get('hook_first_5s', '')}",
        "",
        "## 컨셉",
        f"- **톤**: {proposal.get('style_tone', '')}",
        f"- **각도**: {proposal.get('topic_angle', '')}",
        f"- **목표 길이**: {proposal.get('target_length_seconds', 0)}초 ({proposal.get('target_type', '')})",
        f"- **CTA**: {proposal.get('cta', '')}",
        "",
        "## 썸네일 컨셉",
        f"{proposal.get('thumbnail_concept', '')}",
        "",
        "## 구조",
    ]
    for s in structure:
        lines.append(
            f"- **{s.get('section', '')}** "
            f"({s.get('duration_s', 0)}s): {s.get('content', '')}"
        )

    lines += ["", "## 핵심 포인트"]
    for tp in talking:
        lines.append(f"- {tp}")

    lines += ["", "## 분석 근거"]
    patterns = analysis.get("patterns_observed", [])
    if patterns:
        lines.append("**관찰된 패턴**:")
        for p in patterns:
            if isinstance(p, dict):
                lines.append(f"- {p.get('pattern', '')}")
            else:
                lines.append(f"- {p}")
    insights = analysis.get("top_outlier_insights", [])
    if insights:
        lines.append("")
        lines.append("**아웃라이어 인사이트**:")
        for ins in insights:
            lines.append(
                f"- `{ins.get('video_id', '')}` — {ins.get('title', '')}: "
                f"{ins.get('why_it_worked', '')}"
            )
    avoid = analysis.get("what_to_avoid", [])
    if avoid:
        lines.append("")
        lines.append("**피할 것**:")
        for a in avoid:
            lines.append(f"- {a}")

    return "\n".join(lines) + "\n"
