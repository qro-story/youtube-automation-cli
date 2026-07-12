"""Command-line entry point: keyword → top-N viral candidates JSON."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from googleapiclient.errors import HttpError

from yt_common.dotenv_loader import load_project_env
from yt_common.protocol import emit_completed, emit_output_saved, emit_progress, emit_started

from yt_scraper.api.client import YouTubeClient, build_service
from yt_scraper.api.quota import QuotaExceededError, QuotaTracker
from yt_scraper.cache import Cache
from yt_scraper.config import (
    CACHE_DB_PATH,
    DAILY_QUOTA_DEFAULT,
    DEFAULT_DAYS,
    DEFAULT_REGIONS,
    DEFAULT_TOP_N,
    DEFAULT_TYPE,
    OUTPUT_DIR,
    QUOTA_REFUSE_PCT,
    QUOTA_WARN_PCT,
)
from yt_scraper.pipeline.enrich import enrich_videos
from yt_scraper.pipeline.filter import classify_type, gate_filter
from yt_scraper.pipeline.manual import collect_manual_video_ids, extract_youtube_video_id
from yt_scraper.pipeline.output import (
    build_output_payload,
    format_summary_table,
    save_payload,
)
from yt_scraper.pipeline.score import score_candidates
from yt_scraper.pipeline.search import search_candidates


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="yt-scraper",
        description="Step 0: viral candidate crawler for YouTube video automation.",
    )
    parser.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    parser.add_argument("query", nargs='?', default=None, help="Search keyword")
    parser.add_argument("--days", type=int, default=DEFAULT_DAYS,
                        help=f"Look back N days (default: {DEFAULT_DAYS})")
    parser.add_argument("--type", default=DEFAULT_TYPE,
                        choices=["long", "short", "all"],
                        help=f"Video type filter (default: {DEFAULT_TYPE})")
    parser.add_argument("--region", default=",".join(DEFAULT_REGIONS),
                        help=f"Comma-separated region codes (default: {','.join(DEFAULT_REGIONS)})")
    parser.add_argument("--top", type=int, default=DEFAULT_TOP_N,
                        help=f"Number of top results (default: {DEFAULT_TOP_N})")
    parser.add_argument("--min-views", type=int, default=None,
                        help="Override min views threshold")
    parser.add_argument("--min-likes", type=int, default=None,
                        help="Override min likes threshold")
    parser.add_argument("--output", type=Path, default=OUTPUT_DIR,
                        help=f"Output directory (default: {OUTPUT_DIR})")
    parser.add_argument("--no-cache", action="store_true",
                        help="Use in-memory cache only (do not read or write disk cache)")
    parser.add_argument(
        "--include-url",
        "--video-url",
        dest="include_urls",
        action="append",
        default=[],
        help=(
            "Manually include a YouTube URL/video id in addition to search results. "
            "Can be repeated."
        ),
    )
    args = parser.parse_args(argv)
    if args.run_id is not None:
        parser.error(
            "--run-id is reserved for DB-backed input lookup; pass query instead"
        )
    if args.query is None:
        parser.error("query is required")
    return args


def _handle_http_error(e: HttpError) -> int:
    status = getattr(e.resp, "status", None)
    content = (e.content or b"").decode("utf-8", errors="replace")
    if status == 403:
        if "keyInvalid" in content or "invalidKey" in content or "API key not valid" in content:
            print(
                "❌ YouTube API key is invalid. Check .env (YOUTUBE_API_KEY) and that "
                "YouTube Data API v3 is enabled in Google Cloud Console.",
                file=sys.stderr,
            )
        elif "quotaExceeded" in content:
            print(
                "❌ YouTube API quota exceeded. Wait until midnight Pacific Time, "
                "or apply for quota increase.",
                file=sys.stderr,
            )
        else:
            print(f"❌ YouTube API rejected the request (403): {content}", file=sys.stderr)
        return 2
    print(f"❌ YouTube API error ({status}): {content}", file=sys.stderr)
    return 2


def _run_pipeline(args: argparse.Namespace) -> int:
    regions = [r.strip().upper() for r in args.region.split(",") if r.strip()]
    overrides = {}
    for type_name in ("long", "short"):
        opts = {}
        if args.min_views is not None:
            opts["min_views"] = args.min_views
        if args.min_likes is not None:
            opts["min_likes"] = args.min_likes
        if opts:
            overrides[type_name] = opts

    quota = QuotaTracker(
        daily_limit=DAILY_QUOTA_DEFAULT,
        warn_pct=QUOTA_WARN_PCT,
        refuse_pct=QUOTA_REFUSE_PCT,
    )
    service = build_service()
    client = YouTubeClient(service=service, quota=quota)
    cache = Cache(db_path=CACHE_DB_PATH if not args.no_cache else Path(":memory:"))

    include_refs = list(args.include_urls or [])
    direct_query_id: str | None = None
    try:
        # If the positional query itself is a YouTube URL/id, treat this run as
        # direct import rather than accidentally searching for the URL string.
        direct_query_id = extract_youtube_video_id(args.query)
    except ValueError:
        direct_query_id = None
    if direct_query_id is not None:
        include_refs.insert(0, args.query)

    try:
        manual_ids, manual_source_by_id = collect_manual_video_ids(include_refs)
    except ValueError as e:
        raise RuntimeError(f"manual YouTube URL 오류: {e}") from e

    direct_only = direct_query_id is not None

    if direct_only:
        emit_progress(stage="scraper", message=f"직접 링크 가져오는 중: {manual_ids[0]}")
        print(f"🔗 Importing manual YouTube URL: {manual_ids[0]}", file=sys.stderr)
    else:
        emit_progress(stage="scraper",
                      message=f"검색 중: '{args.query}' ({'+'.join(regions)}, last {args.days}d)")
        print(f"🔍 Searching '{args.query}' across {regions} (last {args.days} days)...",
              file=sys.stderr)

    # [2] search → video IDs (track region per video)
    region_for_video: dict[str, str] = {}
    all_ids: list[str] = []
    seen: set[str] = set()
    if not direct_only:
        for region in regions:
            ids = search_candidates(
                client=client, query=args.query, regions=[region], days=args.days,
            )
            for vid in ids:
                if vid not in seen:
                    seen.add(vid)
                    all_ids.append(vid)
                    region_for_video[vid] = region

    if not all_ids and not manual_ids:
        print("⚠️  No search results.", file=sys.stderr)
        payload = build_output_payload(
            query=args.query,
            params={
                "days": args.days,
                "type": args.type,
                "regions": regions,
                "top": args.top,
                "manual_urls": include_refs,
                "source_mode": "direct_url" if direct_only else "search",
            },
            scored=[],
            quota_used=quota.used,
            region_for_video={},
            diagnostics={
                "searched": 0,
                "enriched": 0,
                "passed": 0,
                "manual_requested": len(manual_ids),
                "manual_added": 0,
                "saved": 0,
            },
        )
        path = save_payload(payload, output_dir=args.output, query=args.query)
        print(f"Saved: {path}", file=sys.stderr)
        emit_output_saved(output_id=0, output_type="scraper_candidates",
                          file_path=str(path))
        return 0

    # [3] enrich
    enriched = enrich_videos(client=client, cache=cache, video_ids=all_ids) if all_ids else []

    # [4] gate filter
    filtered = gate_filter(enriched, type_filter=args.type, overrides=overrides)

    if not filtered:
        print("⚠️  No candidates passed the gate filter.", file=sys.stderr)

    manual_enriched = (
        enrich_videos(client=client, cache=cache, video_ids=manual_ids)
        if manual_ids
        else []
    )
    manual_found_ids = {v["video_id"] for v in manual_enriched}
    missing_manual_ids = [vid for vid in manual_ids if vid not in manual_found_ids]
    if missing_manual_ids:
        raise RuntimeError(
            "manual YouTube video not found: " + ", ".join(missing_manual_ids)
        )

    manual_candidates = []
    for item in manual_enriched:
        manual = dict(item)
        manual["type"] = classify_type(manual["duration_seconds"])
        manual["source"] = "manual_url"
        manual["source_url"] = manual_source_by_id.get(manual["video_id"], "")
        manual_candidates.append(manual)

    manual_id_set = {c["video_id"] for c in manual_candidates}
    search_candidates_for_score = [
        c for c in filtered if c["video_id"] not in manual_id_set
    ]

    # [5][6] score
    scored = score_candidates(
        client=client,
        cache=cache,
        candidates=[*search_candidates_for_score, *manual_candidates],
    )

    # [7] top N plus explicit manual additions. Manual URLs are intentionally
    # kept even when they would fail search thresholds or fall below top N.
    search_scored = [c for c in scored if c.get("source") != "manual_url"]
    manual_scored = [c for c in scored if c.get("source") == "manual_url"]
    top = [*search_scored[: args.top], *manual_scored]

    payload = build_output_payload(
        query=args.query,
        params={
            "days": args.days,
            "type": args.type,
            "regions": regions,
            "top": args.top,
            "manual_urls": include_refs,
            "source_mode": (
                "direct_url"
                if direct_only
                else ("search_plus_manual" if manual_ids else "search")
            ),
        },
        scored=top,
        quota_used=quota.used,
        region_for_video=region_for_video,
        diagnostics={
            "searched": len(all_ids),
            "enriched": len(enriched) + len(manual_enriched),
            "passed": len(filtered),
            "manual_requested": len(manual_ids),
            "manual_added": len(manual_scored),
            "saved": len(top),
        },
    )
    path = save_payload(payload, output_dir=args.output, query=args.query)

    # stderr: summary table + footer (human-readable prose)
    if direct_only:
        print(f"\n🔗 manual URL — {len(top)} candidate\n", file=sys.stderr)
    else:
        extra = f" + {len(manual_scored)} manual" if manual_scored else ""
        print(f'\n🔍 "{args.query}" — {len(top)} candidates{extra} from {"+".join(regions)} '
              f'(last {args.days} days)\n', file=sys.stderr)
    print(format_summary_table(top), file=sys.stderr)
    print(f"\nSaved: {path}", file=sys.stderr)
    print(f"Quota used: {quota.used} units (remaining ≈ {quota.remaining})", file=sys.stderr)

    # stdout: machine-readable output_saved event
    emit_output_saved(output_id=0, output_type="scraper_candidates",
                      file_path=str(path))
    return 0


def main(argv: list[str] | None = None) -> int:
    load_project_env()
    args = parse_args(argv)

    run_id = getattr(args, "run_id", 0) or 0
    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))

    emit_started(stage="scraper", run_id=run_id, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args)
        emit_completed(stage_run_id=stage_run_id, status="completed",
                       total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except RuntimeError as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2
    except HttpError as e:
        rc = _handle_http_error(e)
        emit_completed(stage_run_id=stage_run_id, status="failed",
                       error=f"HttpError {getattr(e.resp, 'status', '?')}")
        return rc
    except QuotaExceededError as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


if __name__ == "__main__":
    sys.exit(main())
