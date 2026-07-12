"""yt-thumbnailer CLI entry point."""

from __future__ import annotations

import argparse
import os
import sys
import time
import json
from pathlib import Path

from yt_common.dotenv_loader import load_project_env
from yt_common.channel_context import load_channel_context
from yt_common.protocol import (
    emit_completed,
    emit_cost,
    emit_output_saved,
    emit_progress,
    emit_started,
)
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine
from yt_scraper.cache import Cache
from yt_thumbnailer import config
from yt_thumbnailer.generate_images import generate_images
from yt_thumbnailer.generate_text import (
    TextGenerationError,
    generate_text_candidates,
)
from yt_thumbnailer.load import (
    BriefLoadError,
    ScriptLoadError,
    load_brief,
    load_script,
)
from yt_thumbnailer.output import (
    _safe_brief_id,
    save_inputs_snapshot,
    save_manifest,
    save_text_candidates,
    save_thumbnail,
)


def parse_variants(spec: str | None) -> int:
    """variants 인자 검증. None → 기본값."""
    if spec is None:
        return config.DEFAULT_VARIANTS
    try:
        v = int(spec)
    except ValueError as e:
        raise ValueError(f"--variants 가 정수가 아니다: {spec!r}") from e
    if v < config.MIN_VARIANTS:
        raise ValueError(f"--variants 가 min ({config.MIN_VARIANTS}) 미만: {v}")
    if v > config.MAX_VARIANTS:
        raise ValueError(f"--variants 가 max ({config.MAX_VARIANTS}) 초과: {v}")
    return v


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-thumbnailer",
        description="Stage 7: brief.json + script.md → 썸네일 어셋 패키지",
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument("brief_path", type=Path, nargs='?', default=None, help="Stage 1 brief.json 경로")
    p.add_argument("script_path", type=Path, nargs='?', default=None, help="Stage 2 script.md 경로")
    p.add_argument(
        "--output-dir",
        type=Path,
        default=config.DEFAULT_OUTPUT_DIR,
        help=f"결과 저장 위치 (default: {config.DEFAULT_OUTPUT_DIR})",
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
    p.add_argument("--variants", default=None, help="이미지 variant 수")
    p.add_argument(
        "--quality",
        choices=config.SUPPORTED_QUALITIES,
        default=config.DEFAULT_QUALITY,
    )
    p.add_argument("--engine", choices=config.SUPPORTED_ENGINES,
                   default=config.DEFAULT_ENGINE)
    p.add_argument("--no-cache", action="store_true")
    p.add_argument("--regenerate-images", action="store_true",
                   help="text 캐시는 유지, 이미지만 강제 재호출")
    p.add_argument("--cache-db", type=Path, default=config.CACHE_DB_PATH)
    return p


def _build_engine(name: str) -> GptImage2Engine:
    if name == "gpt-image-2":
        return GptImage2Engine()
    raise NotImplementedError(f"engine={name} 미구현")


def _image_cost_cents(quality: str) -> int:
    """quality 에 따른 이미지 1장 비용 (cents, 정수)."""
    usd = config.COST_USD_PER_IMAGE.get(quality, config.COST_USD_PER_IMAGE["medium"])
    return round(usd * 100)


def main(argv: list[str] | None = None) -> int:
    load_project_env()
    args = _build_parser().parse_args(argv)

    if args.run_id is not None:
        _build_parser().error(
            "--run-id is reserved for DB-backed input lookup; pass brief_path and script_path instead"
        )
    if args.brief_path is None or args.script_path is None:
        _build_parser().error("both brief_path and script_path are required")

    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))
    emit_started(stage="thumbnailer", run_id=getattr(args, "run_id", 0) or 0, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args, stage_run_id=stage_run_id)
        emit_completed(stage_run_id=stage_run_id, status="completed", total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except (BriefLoadError, ScriptLoadError, ValueError) as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 1
    except Exception as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(args: argparse.Namespace, stage_run_id: int = 0) -> int:
    # 1) 입력 파일 존재 확인
    if not args.brief_path.is_file():
        raise BriefLoadError(f"brief.json 가 존재하지 않음: {args.brief_path}")
    if not args.script_path.is_file():
        raise ScriptLoadError(f"script.md 가 존재하지 않음: {args.script_path}")

    # 2) variants 검증
    variants = parse_variants(args.variants)

    # 3) OPENAI_API_KEY 확인
    if args.engine == "gpt-image-2" and not os.environ.get("OPENAI_API_KEY"):
        raise ValueError(
            "OPENAI_API_KEY 환경변수가 필요합니다 (gpt-image-2 호출에 사용)."
        )

    # 4) 로드
    brief = load_brief(args.brief_path.read_text(encoding="utf-8"))
    script = load_script(args.script_path.read_text(encoding="utf-8"))
    channel_context = load_channel_context(args.channel_context)

    # 5) 캐시 + 출력 디렉토리 + banner
    cache = Cache(args.cache_db)
    output_root = args.output_dir / _safe_brief_id(brief.brief_id)

    emit_progress(
        stage="thumbnailer",
        message=(
            f"Stage 7 시작 — brief_id: {brief.brief_id} | "
            f"엔진: {args.engine} · quality: {args.quality} · "
            f"variants: {variants} | output: {output_root}"
        ),
    )
    print(f"🎨 Stage 7 yt-thumbnailer 시작", file=sys.stderr)
    print(f"   brief_id: {brief.brief_id}", file=sys.stderr)
    print(
        f"   엔진: {args.engine} · quality: {args.quality} · "
        f"variants: {variants}",
        file=sys.stderr,
    )
    print(f"   output: {output_root}", file=sys.stderr)

    use_text_cache = not args.no_cache and not args.regenerate_images
    use_image_cache = not args.no_cache and not args.regenerate_images

    t_start = time.monotonic()

    # 6) 텍스트 후보
    text_cache_hit = False
    text_elapsed = 0.0
    text_payload = None
    if use_text_cache:
        text_key = _text_cache_key(
            brief,
            script,
            variants,
            channel_context=channel_context,
        )
        cached_raw = cache.get(config.CACHE_NAMESPACE_TEXT, text_key)
        if cached_raw is not None:
            try:
                import json as _j
                text_payload = _j.loads(cached_raw)
                text_cache_hit = True
                print("   text 후보: ✓ cached", file=sys.stderr)
            except Exception:
                text_payload = None

    if text_payload is None:
        emit_progress(
            stage="thumbnailer",
            message="text 후보 생성 중 (Claude CLI)...",
        )
        print("   text 후보 생성 중 (Claude CLI)...", file=sys.stderr)
        t0 = time.monotonic()
        try:
            text_payload = generate_text_candidates(
                brief,
                script,
                variants=variants,
                channel_context=channel_context,
            )
        except TextGenerationError as e:
            raise TextGenerationError(f"텍스트 생성 실패: {e}") from e
        text_elapsed = round(time.monotonic() - t0, 2)
        if not args.no_cache:
            import json as _j
            cache.set(
                config.CACHE_NAMESPACE_TEXT,
                _text_cache_key(
                    brief,
                    script,
                    variants,
                    channel_context=channel_context,
                ),
                _j.dumps(text_payload, ensure_ascii=False),
                ttl=config.CACHE_TTL_TEXT,
            )

    # 7) 이미지 — 후보별 루프 (progress + cost + output_saved)
    emit_progress(
        stage="thumbnailer",
        message=f"이미지 {variants}장 생성 중 (gpt-image-2)...",
    )
    print(f"   이미지 {variants}장 생성 중 (gpt-image-2)...", file=sys.stderr)
    engine = _build_engine(args.engine)
    images = generate_images(
        prompts=text_payload["image_prompts"],
        engine=engine,
        cache=cache,
        images_dir=Path(str(config.IMAGES_CACHE_DIR)),
        quality=args.quality,
        use_cache=use_image_cache,
    )

    fail_count = sum(1 for img in images if img.png_bytes is None)
    success_count = len(images) - fail_count

    # 8) 디스크 저장 — 후보별 emit
    total_candidates = len(images)
    for i, img in enumerate(images, start=1):
        emit_progress(
            stage="thumbnailer",
            scene=i,
            total=total_candidates,
            message=f"썸네일 {i}/{total_candidates} 생성 중",
        )
        if img.png_bytes is not None:
            png_path = save_thumbnail(
                output_dir=output_root,
                variant_idx=img.variant_idx,
                png_bytes=img.png_bytes,
            )
            # 비용 emit — 캐시 미스일 때(= 실제 API 호출)만
            if not img.cache_hit:
                emit_cost(
                    provider="openai",
                    model=args.engine,
                    cents=_image_cost_cents(args.quality),
                    input_tokens=None,
                    output_tokens=None,
                )
            emit_output_saved(
                output_id=i - 1,
                output_type="thumbnail",
                file_path=str(png_path),
            )

    save_text_candidates(
        output_dir=output_root,
        brief_id=brief.brief_id,
        main_text=text_payload["main_text"],
        sub_label=text_payload["sub_label"],
    )

    save_inputs_snapshot(
        output_dir=output_root,
        brief_path=args.brief_path,
        script_path=args.script_path,
    )

    manifest_path = save_manifest(
        output_dir=output_root,
        brief_id=brief.brief_id,
        engine=args.engine,
        quality=args.quality,
        variant_count=variants,
        text_candidates_meta={
            "from_cache": text_cache_hit,
            "elapsed_s": text_elapsed,
            "prompt_template_version": config.PROMPT_TEMPLATE_VERSION,
        },
        images=images,
        total_elapsed_s=time.monotonic() - t_start,
    )
    emit_output_saved(
        output_id=variants,
        output_type="thumbnail_pack",
        file_path=str(manifest_path),
    )

    print(file=sys.stderr)
    print(f"📋 결과: 성공 {success_count}/{len(images)}, 실패 {fail_count}", file=sys.stderr)
    print(f"💾 Saved: {output_root}/", file=sys.stderr)

    emit_progress(
        stage="thumbnailer",
        message=(
            f"완료 — 성공 {success_count}/{len(images)}, 실패 {fail_count}"
        ),
    )

    return 0


def _text_cache_key(brief, script, variants: int, channel_context: dict | None = None) -> str:
    """sha256(script + brief + tpl_ver + variants) 의 raw key (sha256: prefix 없음)."""
    import hashlib
    context_raw = json.dumps(channel_context or {}, ensure_ascii=False, sort_keys=True)
    raw = (
        f"{script.raw}\x1f{brief.raw}\x1f"
        f"{context_raw}\x1f{config.PROMPT_TEMPLATE_VERSION}\x1f{variants}"
    )
    return hashlib.sha256(repr(raw).encode("utf-8")).hexdigest()


if __name__ == "__main__":
    sys.exit(main())
