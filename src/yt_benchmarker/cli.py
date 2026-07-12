"""Stage 1 CLI: input Stage 0 JSON → produce next-video brief."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from yt_common.dotenv_loader import load_project_env
from yt_common.channel_context import load_channel_context
from yt_common.protocol import emit_completed, emit_output_saved, emit_progress, emit_started
from yt_scraper.cache import Cache
from yt_scraper.api.client import YouTubeClient, build_service
from yt_scraper.api.quota import QuotaTracker

from yt_benchmarker.config import (
    CACHE_DB_PATH,
    DEFAULT_MAX_COMMENTS_PER_VIDEO,
    DEFAULT_OUTPUT_DIR,
    DEFAULT_TARGET_LENGTH_S,
    COMMENTS_DAILY_QUOTA_DEFAULT,
)
from yt_benchmarker.transcripts import fetch_transcripts
from yt_benchmarker.transcript_digest import build_evidence_packs
from yt_benchmarker.comments import fetch_comments
from yt_benchmarker.pass1_patterns import extract_patterns
from yt_benchmarker.pass2_brief import generate_brief
from yt_benchmarker.output import save_results
from yt_benchmarker.claude_runner import ClaudeCliError, ClaudeOutputParseError


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="yt-benchmarker",
        description="Stage 1: analyze Stage 0 viral candidates and produce a brief for the next video.",
    )
    parser.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    parser.add_argument("stage0_json", type=Path, nargs='?', default=None,
                        help="Path to Stage 0 output JSON")
    parser.add_argument("--with-comments", action="store_true",
                        help="Fetch top comments per video (uses YouTube API quota)")
    parser.add_argument("--top", type=int, default=None,
                        help="Analyze top N candidates (default: all in input JSON)")
    parser.add_argument("--max-comments-per-video", type=int,
                        default=DEFAULT_MAX_COMMENTS_PER_VIDEO,
                        help=f"Max comments per video (default: {DEFAULT_MAX_COMMENTS_PER_VIDEO})")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
                        help=f"Output directory (default: {DEFAULT_OUTPUT_DIR})")
    parser.add_argument(
        "--channel",
        type=str,
        default=None,
        help="Channel slug for CLI compatibility; --channel-context supplies v1 guidance",
    )
    parser.add_argument(
        "--channel-context",
        type=Path,
        default=None,
        help="Path to resolved ChannelContext JSON snapshot",
    )
    parser.add_argument("--skip-pass1", action="store_true",
                        help="Reuse existing patterns.json from output dir, regen brief only")
    parser.add_argument("--no-cache", action="store_true",
                        help="Bypass disk cache (in-memory only)")
    parser.add_argument("--cache-db", type=Path, default=CACHE_DB_PATH,
                        help=f"Cache DB path (default: {CACHE_DB_PATH})")
    parser.add_argument(
        "--target-length-s", type=int, default=DEFAULT_TARGET_LENGTH_S,
        help=(
            "Pass 2 brief 의 target_length_seconds 를 강제. "
            f"지정 안 하면 기본 {DEFAULT_TARGET_LENGTH_S}초. "
            "예: --target-length-s 240 → 4분 long brief"
        ),
    )
    parser.add_argument(
        "--regenerate-instructions", type=str, default=None,
        help=(
            "사용자 자연어 지시사항을 Pass 2 prompt 끝에 우선 지시로 주입. "
            "--skip-pass1 와 함께 쓰면 기존 patterns.json 재사용, 단독으로 쓰면 "
            "Pass 1 부터 새로 돌리면서 첫 brief 에 가이드 적용. "
            "기존 brief 를 보존하려면 --brief-version-suffix 같이 지정 권장."
        ),
    )
    parser.add_argument(
        "--brief-version-suffix", type=str, default=None,
        help=(
            "brief 출력 파일명을 brief_<suffix>.json / brief_<suffix>.md 로 저장. "
            "재생성 시 기존 brief.json 을 보존하기 위해 사용. "
            "허용 문자: 영숫자, '_', '-'."
        ),
    )
    return parser


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.brief_version_suffix is not None:
        if not re.fullmatch(r"[A-Za-z0-9_\-]+", args.brief_version_suffix):
            parser.error(
                "--brief-version-suffix 는 영숫자, '_', '-' 만 허용됩니다"
            )
    return args


def _derive_run_dir_name(stage0_json_path: Path) -> str:
    """e.g., 'AI_뉴스__20260507_103000.json' → 'AI_뉴스__20260507_103000'."""
    stem = stage0_json_path.stem
    return re.sub(r"[^\w가-힣ㄱ-ㅎㅏ-ㅣ\-_.]+", "_", stem) or "stage1_run"


def main(argv: list[str] | None = None) -> int:
    load_project_env()
    args = parse_args(argv)

    if args.run_id is not None:
        _build_parser().error(
            "--run-id is reserved for DB-backed input lookup; pass stage0_json instead"
        )
    if args.stage0_json is None:
        _build_parser().error("stage0_json is required")

    run_id = getattr(args, "run_id", 0) or 0
    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))

    emit_started(stage="benchmarker", run_id=run_id, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args)
        emit_completed(stage_run_id=stage_run_id, status="completed", total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except FileNotFoundError as e:
        print(f"❌ 파일을 찾을 수 없습니다: {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 1
    except ClaudeCliError as e:
        print(f"❌ Claude CLI 오류: {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2
    except ClaudeOutputParseError as e:
        print(f"❌ Claude 응답 파싱 실패: {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2
    except RuntimeError as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(args: argparse.Namespace) -> int:
    if not args.stage0_json.exists():
        raise FileNotFoundError(f"Stage 0 JSON not found: {args.stage0_json}")

    stage0 = json.loads(args.stage0_json.read_text(encoding="utf-8"))
    channel_context = load_channel_context(args.channel_context)
    candidates = stage0.get("candidates", [])
    source_query = stage0.get("query", "")

    if args.top is not None:
        candidates = candidates[: args.top]

    n = len(candidates)
    if n == 0:
        print("⚠️  입력 JSON에 candidates가 없습니다.", file=sys.stderr)
        return 1

    emit_progress(stage="benchmarker",
                  message=f"Stage 1 시작 — input: {args.stage0_json.name} ({n} candidates)")
    print(f"🎬 Stage 1 시작 — input: {args.stage0_json.name} ({n} candidates)",
          file=sys.stderr)

    # Cache
    cache_path = args.cache_db if not args.no_cache else Path(":memory:")
    cache = Cache(db_path=cache_path)
    run_dir_name = _derive_run_dir_name(args.stage0_json)

    # Skip Pass1 path
    if args.skip_pass1:
        existing = args.output_dir / run_dir_name / "patterns.json"
        if not existing.exists():
            raise RuntimeError(
                f"--skip-pass1 지정했으나 기존 patterns.json이 없습니다: {existing}"
            )
        print("⏩ Pass 1 skip — 기존 patterns.json 재사용", file=sys.stderr)
        patterns = json.loads(existing.read_text(encoding="utf-8"))

        # Load existing transcripts/comments to preserve them on save
        existing_run_dir = args.output_dir / run_dir_name
        existing_transcripts_path = existing_run_dir / "inputs" / "transcripts.json"
        if existing_transcripts_path.exists():
            transcripts: dict[str, str | None] = json.loads(
                existing_transcripts_path.read_text(encoding="utf-8")
            )
        else:
            transcripts = {}

        existing_comments_path = existing_run_dir / "inputs" / "comments.json"
        if existing_comments_path.exists():
            comments_payload: dict[str, list[dict]] | None = json.loads(
                existing_comments_path.read_text(encoding="utf-8")
            )
        else:
            comments_payload = None
        evidence_packs = None
    else:
        # 1. Transcripts
        video_ids = [c["video_id"] for c in candidates]
        print(f"📥 자막 수집...", file=sys.stderr)
        transcripts = fetch_transcripts(video_ids, cache=cache)
        captions_ok = sum(1 for v in transcripts.values() if v)
        print(f"   {captions_ok}/{n} OK, {n - captions_ok}/{n} 자막 없음 (메타로 fallback)",
              file=sys.stderr)

        # 2. Transcript digest + evidence chunks
        emit_progress(stage="benchmarker", message="자막 요약 및 근거 chunk 선별 중...")
        print("🧠 자막 요약 및 근거 chunk 선별...", file=sys.stderr)
        evidence_packs = build_evidence_packs(
            candidates=candidates,
            transcripts=transcripts,
            source_query=source_query,
            cache=cache,
        )
        digest_count = sum(
            1
            for pack in evidence_packs
            if pack.get("digest", {}).get("method") == "llm_digest"
        )
        print(
            f"   evidence packs {len(evidence_packs)}개 "
            f"(LLM digest {digest_count}개)",
            file=sys.stderr,
        )

        # 3. Comments (옵션)
        if args.with_comments:
            print("💬 댓글 수집...", file=sys.stderr)
            quota = QuotaTracker(daily_limit=COMMENTS_DAILY_QUOTA_DEFAULT)
            yt_service = build_service()
            yt_client = YouTubeClient(service=yt_service, quota=quota)
            comments_payload = fetch_comments(
                video_ids,
                client=yt_client,
                max_per_video=args.max_comments_per_video,
                cache=cache,
            )
            with_count = sum(len(v) for v in comments_payload.values())
            print(f"   {with_count}개 댓글 수집 완료 (quota {quota.used} units 사용)",
                  file=sys.stderr)
        else:
            comments_payload = None
            print("💬 댓글 수집은 옵션 — skip", file=sys.stderr)

        # 4. Pass 1
        emit_progress(stage="benchmarker", message="Pass 1: 패턴 추출 중...")
        print("🤖 Pass 1: 패턴 추출 중...", file=sys.stderr)
        t1 = time.monotonic()
        patterns = extract_patterns(
            candidates=candidates,
            transcripts=transcripts,
            comments=comments_payload,
            source_query=source_query,
            cache=cache,
            evidence_packs=evidence_packs,
        )
        print(f"   ✓ ({time.monotonic() - t1:.0f}s)", file=sys.stderr)

    # 4. Pass 2
    emit_progress(stage="benchmarker", message="Pass 2: Brief 생성 중...")
    print("🤖 Pass 2: Brief 생성 중...", file=sys.stderr)
    t2 = time.monotonic()
    brief = generate_brief(
        patterns=patterns,
        candidates=candidates,
        source_query=source_query,
        target_length_s=args.target_length_s,
        instructions=args.regenerate_instructions,
        channel_context=channel_context,
    )
    print(f"   ✓ ({time.monotonic() - t2:.0f}s)", file=sys.stderr)

    # Augment brief with top-level metadata per spec §3.3
    brief["brief_id"] = run_dir_name.lower().replace("_", "-")
    brief["generated_at"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    brief["source_query"] = source_query
    brief["source_candidates"] = n
    brief["metadata"] = {
        "captions_available": sum(1 for v in transcripts.values() if v) if transcripts else 0,
        "comments_analyzed": (
            sum(len(v) for v in comments_payload.values()) if comments_payload else 0
        ),
        "analyzed_videos": n,
        "transcript_evidence_packs": len(evidence_packs) if evidence_packs else 0,
        "transcript_llm_digests": (
            sum(
                1
                for pack in evidence_packs
                if pack.get("digest", {}).get("method") == "llm_digest"
            )
            if evidence_packs
            else 0
        ),
        "model_used": "claude-cli",
        "tokens_estimated": None,
    }

    # 5. Save
    captions_ok = sum(1 for v in transcripts.values() if v) if transcripts else 0
    meta = {
        "source_query": source_query,
        "source_path": str(args.stage0_json),
        "n_candidates": n,
        "captions_ok": captions_ok,
        "captions_total": n,
        "comments_analyzed": (
            sum(len(v) for v in comments_payload.values()) if comments_payload else 0
        ),
        "transcript_evidence_packs": len(evidence_packs) if evidence_packs else 0,
        "transcript_llm_digests": (
            sum(
                1
                for pack in evidence_packs
                if pack.get("digest", {}).get("method") == "llm_digest"
            )
            if evidence_packs
            else 0
        ),
        "with_comments": bool(args.with_comments),
        "skip_pass1": bool(args.skip_pass1),
    }
    paths = save_results(
        brief=brief, patterns=patterns, meta=meta,
        transcripts=transcripts, comments=comments_payload,
        evidence_packs=evidence_packs,
        output_root=args.output_dir, run_dir_name=run_dir_name,
        brief_filename_suffix=args.brief_version_suffix,
    )

    # 6. Summary → stderr (human-readable prose), stdout → machine-readable events
    proposal = brief.get("video_proposal", {})
    print(file=sys.stderr)
    print("📋 Brief 요약:", file=sys.stderr)
    print(f"   제목: {proposal.get('title_primary', '')}", file=sys.stderr)
    hook = proposal.get("hook_first_5s", "")
    print(f"   훅:   \"{hook[:60]}{'...' if len(hook) > 60 else ''}\"", file=sys.stderr)
    print(f"   길이: {proposal.get('target_length_seconds', 0)}s ({proposal.get('target_type', '')})", file=sys.stderr)
    print(f"   톤:   {proposal.get('style_tone', '')}", file=sys.stderr)
    print(file=sys.stderr)
    print(f"💾 Saved: {paths['run_dir']}/", file=sys.stderr)
    for label_key in ["patterns_json", "brief_json", "brief_md", "meta_json"]:
        print(f"   ├── {paths[label_key].name}", file=sys.stderr)

    emit_output_saved(output_id=0, output_type="patterns",
                      file_path=str(paths["patterns_json"]))
    emit_output_saved(output_id=1, output_type="brief",
                      file_path=str(paths["brief_json"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
