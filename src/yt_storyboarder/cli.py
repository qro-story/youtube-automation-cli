"""yt-storyboarder CLI entry point."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
from hashlib import sha256
from pathlib import Path

from yt_benchmarker.claude_runner import ClaudeCliError
from yt_common.dotenv_loader import load_project_env
from yt_common.protocol import (
    emit_completed,
    emit_output_saved,
    emit_progress,
    emit_started,
)
from yt_scraper.cache import Cache
from yt_storyboarder import __version__
from yt_storyboarder.config import (
    CACHE_DB_PATH,
    DEFAULT_OUTPUT_DIR,
)
from yt_storyboarder.extract import ScriptParseError, parse_script
from yt_storyboarder.generate import (
    OutputMarkerError,
    aspect_for,
    generate_storyboard,
)
from yt_storyboarder.output import save_result
from yt_storyboarder.validate import StoryboardFormatError


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-storyboarder",
        description=(
            "Stage 4: script.md → 씬별 영어 이미지 프롬프트 storyboard.json"
        ),
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument("script_path", type=Path, nargs='?', default=None, help="Stage 2 script.md 경로")
    p.add_argument(
        "--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
        help="결과 저장 위치 (default: output/stage4)",
    )
    p.add_argument(
        "--no-cache", action="store_true",
        help="캐시 무시 (Claude CLI 재호출 강제, 캐시에 쓰지도 않음)",
    )
    p.add_argument(
        "--cache-db", type=Path, default=CACHE_DB_PATH,
        help="캐시 DB 경로 (default: data/stage4_cache.db)",
    )
    p.add_argument(
        "--regenerate-instructions",
        type=str,
        default=None,
        help=(
            "자연어 재생성 지시 — prompt 끝에 '사용자 추가 지시사항' 블록으로 "
            "주입된다. set 되면 --no-cache 와 동일하게 cache 를 건너뛴다."
        ),
    )
    p.add_argument(
        "--storyboard-version-suffix",
        type=str,
        default=None,
        help=(
            "버전 누적용 파일명 suffix (예: 'v2' → storyboard_v2.json). "
            "영숫자/'_'/'-' 만 허용."
        ),
    )
    return p


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.storyboard_version_suffix is not None:
        if not re.fullmatch(r"[A-Za-z0-9_\-]+", args.storyboard_version_suffix):
            parser.error(
                "--storyboard-version-suffix 는 영숫자/'_'/'-' 만 허용"
            )
    return args


def main(argv: list[str] | None = None) -> int:
    # cwd 기반으로 .env 검색 (yt_common 의 load_project_env 로 위임)
    load_project_env()
    args = parse_args(argv)

    if args.run_id is not None:
        _build_parser().error(
            "--run-id is reserved for DB-backed input lookup; pass script_path instead"
        )
    if args.script_path is None:
        _build_parser().error("script_path is required")

    run_id = getattr(args, "run_id", 0) or 0
    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))

    emit_started(stage="storyboarder", run_id=run_id, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args, stage_run_id=stage_run_id)
        emit_completed(stage_run_id=stage_run_id, status="completed", total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except (FileNotFoundError, ScriptParseError) as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 1
    except Exception as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(args: argparse.Namespace, stage_run_id: int = 0) -> int:
    # 1) script.md 로드
    if not args.script_path.is_file():
        raise FileNotFoundError(f"script.md 가 존재하지 않음: {args.script_path}")
    script_text = args.script_path.read_text(encoding="utf-8")

    try:
        doc = parse_script(script_text)
    except ScriptParseError as e:
        raise

    aspect = aspect_for(doc.target_type)
    N = len(doc.scenes)
    emit_progress(
        stage="storyboarder",
        message=(
            f"Stage 4 시작 — input: {args.script_path} | "
            f"brief_id: {doc.brief_id} | "
            f"씬 수: {N} · target_type: {doc.target_type} · aspect_ratio: {aspect}"
        ),
    )
    print(f"🎨 Stage 4 시작 — input: {args.script_path}", file=sys.stderr)
    print(f"   brief_id: {doc.brief_id}", file=sys.stderr)
    print(
        f"   씬 수:   {N} · target_type: {doc.target_type}"
        f" · aspect_ratio: {aspect}",
        file=sys.stderr,
    )

    # 2) Claude 호출
    cache = Cache(args.cache_db)
    emit_progress(stage="storyboarder", message="Claude CLI 호출 중...")
    print("🤖 Claude CLI 호출 중...", end=" ", flush=False, file=sys.stderr)
    try:
        storyboard, extras = generate_storyboard(
            doc, cache=cache, skip_cache=args.no_cache, instructions=args.regenerate_instructions
        )
    except ClaudeCliError as e:
        print(file=sys.stderr)
        raise
    except (OutputMarkerError, json.JSONDecodeError, StoryboardFormatError) as e:
        print(file=sys.stderr)
        raise

    print(
        f"✓ (cache_hit={extras['cache_hit']}, retry={extras['retry_count']})",
        file=sys.stderr,
    )
    print(
        f"✅ JSON 검증 통과 — global_style + {len(storyboard['scenes'])} scenes",
        file=sys.stderr,
    )

    # per-scene progress events
    for i, scene in enumerate(storyboard["scenes"], start=1):
        emit_progress(
            stage="storyboarder",
            scene=i,
            total=N,
            message=f"scene {i}/{N} image_prompt ready",
        )

    # 3) meta + 저장
    meta = {
        "brief_id": doc.brief_id,
        "yt_storyboarder_version": __version__,
        "generated_at": dt.datetime.now(tz=dt.timezone.utc).isoformat(),
        "script_hash": "sha256:" + sha256(script_text.encode("utf-8")).hexdigest(),
        "scene_count": len(doc.scenes),
        "target_length_s": doc.target_length_s,
        "target_type": doc.target_type,
        "aspect_ratio": aspect,
        "cache_hit": extras["cache_hit"],
        "retry_count": extras["retry_count"],
    }

    storyboard_stem = (
        "storyboard"
        if not args.storyboard_version_suffix
        else f"storyboard_{args.storyboard_version_suffix}"
    )

    try:
        out = save_result(
            output_dir=args.output_dir,
            brief_id=doc.brief_id,
            storyboard=storyboard,
            meta=meta,
            script_md_text=script_text,
            storyboard_filename_suffix=args.storyboard_version_suffix,
        )
    except OSError as e:
        raise

    emit_output_saved(
        output_id=0,
        output_type="storyboard",
        file_path=str(out / f"{storyboard_stem}.json"),
    )

    # 4) stderr 요약
    style_excerpt = storyboard["global_style"]
    if len(style_excerpt) > 80:
        style_excerpt = style_excerpt[:77] + "..."
    print(file=sys.stderr)
    print("📋 결과 요약:", file=sys.stderr)
    print(f"   global_style:  {style_excerpt}", file=sys.stderr)
    print(
        f"   scenes:        {len(storyboard['scenes'])} (모두 image_prompt 포함)",
        file=sys.stderr,
    )
    print(file=sys.stderr)
    print(f"💾 Saved: {out}/", file=sys.stderr)
    print(f"   ├── {storyboard_stem}.json    ← 열어보고 OK 면 Stage 5 로", file=sys.stderr)
    print("   ├── meta.json", file=sys.stderr)
    print("   └── inputs/script_snapshot.md", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
