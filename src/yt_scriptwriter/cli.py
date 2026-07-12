"""yt-scriptwriter CLI — argparse + 오케스트레이션."""

from __future__ import annotations

import argparse
import copy
import json
import os
import sys
from pathlib import Path

from yt_common.dotenv_loader import load_project_env
from yt_common.channel_context import load_channel_context
from yt_common.protocol import emit_completed, emit_output_saved, emit_progress, emit_started
from yt_scraper.cache import Cache
from yt_scriptwriter import config, generate, output
from yt_scriptwriter.render import ScriptFormatError


REQUIRED_BRIEF_KEYS = ("brief_id", "video_proposal", "structure")

# brief.structure 합계 vs target_length_seconds 허용 오차 (spec §3.3)
STRUCTURE_TOLERANCE_PCT = 5.0


class BriefLoadError(RuntimeError):
    """brief.json 로드/검증 실패."""


def _validate_brief_structure(brief: dict) -> str | None:
    """brief.structure 의 duration_s 합 vs target_length_seconds 검증.

    어긋나면 사람이 읽을 수 있는 경고 메시지 반환 (None 이면 정상).
    spec 룰 ±5% 적용. 거부하지 않고 경고만 — 사용자가 명시적으로 수정한
    brief 도 처리할 수 있게.
    """
    proposal = brief.get("video_proposal", {})
    target = proposal.get("target_length_seconds")
    structure = brief.get("structure", [])
    if not isinstance(target, (int, float)) or target <= 0:
        return None  # target 자체가 없거나 0 이면 검증 skip
    try:
        total = sum(int(s.get("duration_s", 0)) for s in structure)
    except (TypeError, ValueError):
        return "structure[].duration_s 가 정수가 아니다"
    if total <= 0:
        return "structure[].duration_s 합이 0"
    delta_pct = (total - target) / target * 100.0
    if abs(delta_pct) > STRUCTURE_TOLERANCE_PCT:
        return (
            f"structure 합계 {total}s 가 target_length_seconds {target}s "
            f"와 {delta_pct:+.1f}% 어긋남 (허용 ±{STRUCTURE_TOLERANCE_PCT}%). "
            f"Stage 3 (TTS) / Stage 6 (편집) 의 길이 검증에서 경고가 날 수 있음. "
            f"brief.json 의 structure 또는 target_length_seconds 를 손봐야 함."
        )
    return None


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-scriptwriter",
        description="Stage 2: brief.json → script.md (씬 단위 마크다운 대본)",
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument("brief_path", type=Path, nargs='?', default=None, help="Stage 1 brief.json 경로")
    p.add_argument(
        "--output-dir", type=Path, default=config.DEFAULT_OUTPUT_DIR,
        help=f"결과 저장 위치 (기본 {config.DEFAULT_OUTPUT_DIR})",
    )
    p.add_argument(
        "--channel",
        type=str,
        default=None,
        help="Channel slug for CLI compatibility; --channel-context supplies v1 guidance",
    )
    p.add_argument(
        "--channel-context",
        type=Path,
        default=None,
        help="Resolved ChannelContext JSON snapshot",
    )
    p.add_argument(
        "--strategy", choices=["oneshot", "per_scene", "hybrid"],
        default="oneshot",
        help="생성 전략 (POC는 oneshot 만 구현)",
    )
    p.add_argument(
        "--target-length-s",
        type=int,
        default=None,
        help=(
            "대본 목표 길이를 초 단위로 강제. brief.json 의 "
            "video_proposal.target_length_seconds 와 structure duration_s 를 "
            "같은 비율로 조정한 뒤 생성한다."
        ),
    )
    p.add_argument("--no-cache", action="store_true", help="캐시 무시")
    p.add_argument(
        "--cache-db", type=Path, default=config.CACHE_DB_PATH,
        help=f"캐시 DB 경로 (기본 {config.CACHE_DB_PATH})",
    )
    p.add_argument(
        "--regenerate-instructions", type=str, default=None,
        help=(
            "사용자 자연어 지시사항을 prompt 에 추가해 script 를 재생성. "
            "--script-version-suffix 로 새 파일명 지정 권장."
        ),
    )
    p.add_argument(
        "--script-version-suffix", type=str, default=None,
        help=(
            "script 출력 파일명을 script_<suffix>.md 로 저장. "
            "재생성 시 기존 script.md 를 보존하기 위해 사용. "
            "허용 문자: 영숫자, '_', '-'."
        ),
    )
    return p


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    import re
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.script_version_suffix is not None:
        if not re.fullmatch(r"[A-Za-z0-9_\-]+", args.script_version_suffix):
            parser.error(
                "--script-version-suffix 는 영숫자, '_', '-' 만 허용됩니다"
            )
    return args


def load_brief(path: Path) -> dict:
    if not path.exists():
        raise BriefLoadError(f"brief.json 파일이 없다: {path}")
    try:
        text = path.read_text(encoding="utf-8")
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise BriefLoadError(f"brief.json JSON 파싱 실패: {e}") from e

    for key in REQUIRED_BRIEF_KEYS:
        if key not in data:
            raise BriefLoadError(f"brief.json 필수 필드 누락: {key}")

    if not data.get("structure"):
        raise BriefLoadError("brief.json structure 배열이 비어 있다")

    return data


def main(argv: list[str] | None = None) -> int:
    # cwd 기반으로 .env 검색 (yt_common 의 load_project_env 로 위임)
    load_project_env()
    args = parse_args(argv)

    if args.run_id is not None:
        _build_parser().error(
            "--run-id is reserved for DB-backed input lookup; pass brief_path instead"
        )
    if args.brief_path is None:
        _build_parser().error("brief_path is required")

    run_id = getattr(args, "run_id", 0) or 0
    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))

    emit_started(stage="scriptwriter", run_id=run_id, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args, stage_run_id=stage_run_id)
        emit_completed(stage_run_id=stage_run_id, status="completed", total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except BriefLoadError as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 1
    except Exception as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(args: argparse.Namespace, stage_run_id: int = 0) -> int:
    try:
        brief = load_brief(args.brief_path)
    except BriefLoadError:
        raise
    channel_context = load_channel_context(args.channel_context)
    if args.target_length_s is not None:
        brief = _apply_target_length_override(brief, args.target_length_s)

    structure_warning = _validate_brief_structure(brief)
    if structure_warning:
        print(f"⚠️  brief structure 경고: {structure_warning}", file=sys.stderr)

    proposal = brief.get("video_proposal", {})
    emit_progress(
        stage="scriptwriter",
        message=(
            f"Stage 2 시작 — input: {args.brief_path} | "
            f"제목: {proposal.get('title_primary')} | "
            f"목표: {proposal.get('target_type')} form, "
            f"{proposal.get('target_length_seconds')}s, "
            f"{proposal.get('style_tone')} 톤"
        ),
    )
    print(
        f"🎬 Stage 2 시작 — input: {args.brief_path}\n"
        f"   제목:  {proposal.get('title_primary')}\n"
        f"   목표:  {proposal.get('target_type')} form, "
        f"{proposal.get('target_length_seconds')}s, "
        f"{proposal.get('style_tone')} 톤",
        file=sys.stderr,
    )

    cache = Cache(args.cache_db)  # Cache 가 내부에서 parent dir 생성

    emit_progress(stage="scriptwriter", message=f"대본 생성 중 ({args.strategy})...")
    print(f"\n🤖 대본 생성 중 ({args.strategy})... ", end="", flush=False, file=sys.stderr)
    try:
        markdown, meta = generate.generate_script(
            brief, cache=cache,
            strategy=args.strategy, skip_cache=args.no_cache,
            instructions=args.regenerate_instructions,
            channel_context=channel_context,
        )
    except generate.OutputMarkerError as e:
        print("실패", file=sys.stderr)
        print(f"❌ Claude 응답에서 마커 추출 실패: {e}", file=sys.stderr)
        raise
    except ScriptFormatError as e:
        print("실패", file=sys.stderr)
        print(f"❌ 생성된 마크다운이 형식 규약 위반: {e}", file=sys.stderr)
        raise
    except NotImplementedError as e:
        print("실패", file=sys.stderr)
        print(f"❌ {e}", file=sys.stderr)
        raise

    print(
        f"✓ ({meta['scene_count']}개 씬, "
        f"{meta['char_count']}자, "
        f"cache_hit={meta['cache_hit']})",
        file=sys.stderr,
    )

    out_dir = output.save_result(
        output_root=args.output_dir, brief=brief,
        markdown=markdown, meta=meta,
        script_filename_suffix=args.script_version_suffix,
    )

    delta = meta.get("length_delta_pct")
    delta_str = f"{delta:+.1f}%" if delta is not None else "n/a"
    print(file=sys.stderr)
    print("📋 Script 요약:", file=sys.stderr)
    print(f"   씬 수: {meta['scene_count']}개", file=sys.stderr)
    print(
        f"   길이:  {meta['duration_seconds_sum']}s "
        f"(target {meta['target_length_s']}s, {delta_str})",
        file=sys.stderr,
    )
    print(f"   글자:  {meta['char_count']}자", file=sys.stderr)
    print(file=sys.stderr)
    script_stem = (
        "script" if not args.script_version_suffix
        else f"script_{args.script_version_suffix}"
    )
    print(f"💾 Saved: {out_dir}/", file=sys.stderr)
    print(f"   ├── {script_stem}.md      ← 검수하고 다듬은 뒤 Stage 3로 넘기세요", file=sys.stderr)
    print("   ├── meta.json", file=sys.stderr)
    print("   └── inputs/brief_snapshot.json", file=sys.stderr)

    emit_output_saved(output_id=0, output_type="scriptwriter_script",
                      file_path=str(out_dir / f"{script_stem}.md"))
    return 0


def _apply_target_length_override(brief: dict, target_length_s: int) -> dict:
    if target_length_s <= 0:
        raise BriefLoadError("--target-length-s 는 1 이상의 초 단위 정수여야 한다")

    adjusted = copy.deepcopy(brief)
    proposal = adjusted.setdefault("video_proposal", {})
    proposal["target_length_seconds"] = int(target_length_s)

    structure = adjusted.get("structure")
    if not isinstance(structure, list) or not structure:
        return adjusted

    old_total = 0
    durations: list[int] = []
    for section in structure:
        try:
            duration = int(section.get("duration_s", 0))
        except (TypeError, ValueError):
            duration = 0
        durations.append(max(0, duration))
        old_total += max(0, duration)
    if old_total <= 0:
        return adjusted

    scaled = [max(1, round(d / old_total * target_length_s)) for d in durations]
    delta = target_length_s - sum(scaled)
    if scaled:
        scaled[-1] = max(1, scaled[-1] + delta)
    for section, duration in zip(structure, scaled):
        if isinstance(section, dict):
            section["duration_s"] = int(duration)
    return adjusted


if __name__ == "__main__":
    sys.exit(main())
