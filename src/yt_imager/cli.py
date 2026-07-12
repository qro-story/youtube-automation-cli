"""yt-imager CLI entry point."""

from __future__ import annotations

import argparse
from dataclasses import replace
import hashlib
import os
import re
import sys
from pathlib import Path

from yt_common.dotenv_loader import load_project_env
from yt_common.protocol import (
    emit_completed,
    emit_cost,
    emit_output_saved,
    emit_progress,
    emit_started,
)
from yt_imager.config import (
    CACHE_DB_PATH,
    COST_USD_PER_IMAGE,
    DEFAULT_ENGINE,
    DEFAULT_OUTPUT_DIR,
    DEFAULT_QUALITY,
    IMAGES_CACHE_DIR,
    SUPPORTED_ENGINES,
    SUPPORTED_QUALITIES,
)
from yt_imager.engines.base import ImageGenerationError
from yt_imager.engines.openai_gpt_image_2 import GptImage2Engine
from yt_imager.generate import generate_scene
from yt_imager.load import StoryboardLoadError, load_storyboard
from yt_imager.output import save_manifest, save_partial_result
from yt_scraper.cache import Cache

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def parse_scenes_spec(spec: str | None, *, available: set[int]) -> set[int]:
    """spec=None → 빈 set (= "전 씬"). 숫자/콤마/하이픈/공백 외 거부.

    형식: "3" / "3,4" / "3-5" / "1,3-5" (공백 허용).
    available 에 없는 idx → ValueError(어느 idx).
    역순 range (5-3) → ValueError.
    """
    if spec is None:
        return set()

    cleaned = spec.replace(" ", "")
    if not cleaned:
        raise ValueError(f"--scenes 형식이 빈 문자열이다: {spec!r}")
    if not re.fullmatch(r"[\d,\-]+", cleaned):
        raise ValueError(f"--scenes 형식 위반: {spec!r}")

    out: set[int] = set()
    for token in cleaned.split(","):
        if not token:
            raise ValueError(f"--scenes 형식 위반 (빈 토큰): {spec!r}")
        if "-" in token:
            parts = token.split("-")
            if len(parts) != 2 or not parts[0] or not parts[1]:
                raise ValueError(f"--scenes 형식 위반 (range): {spec!r}")
            a, b = int(parts[0]), int(parts[1])
            if a > b:
                raise ValueError(f"--scenes 범위 역순: {token}")
            out.update(range(a, b + 1))
        else:
            out.add(int(token))

    unknown = out - available
    if unknown:
        raise ValueError(
            f"--scenes 에 storyboard 에 없는 idx: "
            f"{sorted(unknown)} (가능: {sorted(available)})"
        )
    return out


def parse_import_image_specs(
    specs: list[str] | None,
    *,
    selected_scene_idxs: list[int],
) -> dict[int, Path]:
    """--import-image 값들을 scene_idx → Path 로 변환.

    지원 형식:
    - ``/path/to/image.png``: selected_scene_idxs 순서대로 자동 배정
    - ``3=/path/to/image.png``: 특정 scene_idx 에 명시 배정
    """
    if not specs:
        return {}
    if not selected_scene_idxs:
        raise ValueError("import 대상 scene 이 없다")

    assigned: dict[int, Path] = {}
    auto_cursor = 0
    allowed = set(selected_scene_idxs)

    for raw in specs:
        spec = raw.strip()
        if not spec:
            continue
        m = re.fullmatch(r"(\d+)=(.+)", spec)
        if m:
            scene_idx = int(m.group(1))
            path = Path(m.group(2).strip()).expanduser()
            if scene_idx not in allowed:
                raise ValueError(
                    f"--import-image scene {scene_idx} 는 선택된 씬이 아니다 "
                    f"(선택: {selected_scene_idxs})"
                )
        else:
            if auto_cursor >= len(selected_scene_idxs):
                raise ValueError(
                    f"--import-image 가 선택된 씬보다 많다 "
                    f"({len(specs)} > {len(selected_scene_idxs)})"
                )
            scene_idx = selected_scene_idxs[auto_cursor]
            auto_cursor += 1
            path = Path(spec).expanduser()

        if scene_idx in assigned:
            raise ValueError(f"--import-image scene {scene_idx} 가 중복 지정됐다")
        assigned[scene_idx] = path

    missing = [idx for idx in selected_scene_idxs if idx not in assigned]
    if missing:
        raise ValueError(f"--import-image 누락 scene: {missing}")

    return assigned


def _read_import_png(path: Path) -> bytes:
    if not path.is_file():
        raise ValueError(f"import image 가 존재하지 않음: {path}")
    png = path.read_bytes()
    if not png.startswith(PNG_SIGNATURE):
        raise ValueError(
            f"import image 는 PNG 파일이어야 한다: {path} "
            "(ChatGPT 이미지 다운로드본 .png 를 사용)"
        )
    return png


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-imager",
        description=(
            "Stage 5: storyboard.json → 씬별 PNG (OpenAI gpt-image-2)"
        ),
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument(
        "storyboard_path", type=Path, nargs='?', default=None,
        help="Stage 4 storyboard.json 경로",
    )
    p.add_argument(
        "--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR,
        help="결과 저장 위치 (default: output/stage5)",
    )
    p.add_argument(
        "--scenes", type=str, default=None,
        help='지정 씬만 (재)생성. 형식: "3" / "3,4" / "3-5" / "1,3-5"',
    )
    p.add_argument(
        "--quality", type=str, default=DEFAULT_QUALITY,
        choices=list(SUPPORTED_QUALITIES),
        help=f"이미지 quality (default: {DEFAULT_QUALITY})",
    )
    p.add_argument(
        "--aspect",
        type=str,
        default=None,
        choices=["9:16", "16:9"],
        help="storyboard.json 의 aspect_ratio 를 이 실행에서만 override",
    )
    p.add_argument(
        "--engine", type=str, default=DEFAULT_ENGINE,
        choices=list(SUPPORTED_ENGINES),
        help=f"이미지 엔진 (default: {DEFAULT_ENGINE})",
    )
    p.add_argument(
        "--no-cache", action="store_true",
        help="캐시 read·write 모두 skip",
    )
    p.add_argument(
        "--import-image",
        action="append",
        default=None,
        metavar="PATH|SCENE=PATH",
        help=(
            "API 생성 대신 로컬 PNG 를 Stage 5 scene 으로 가져오기. "
            "여러 번 지정 가능. PATH 만 쓰면 선택 씬 순서대로 배정, "
            "SCENE=PATH 로 특정 씬 지정."
        ),
    )
    p.add_argument(
        "--cache-db", type=Path, default=CACHE_DB_PATH,
        help="캐시 DB 경로 (default: data/stage5_cache.db)",
    )
    return p


def _build_engine(name: str) -> GptImage2Engine:
    if name == "gpt-image-2":
        return GptImage2Engine()
    raise NotImplementedError(f"engine={name} 미구현")


def _image_cost_cents(quality: str) -> int:
    """quality 에 따른 이미지 1장 비용 (cents, 정수)."""
    usd = COST_USD_PER_IMAGE.get(quality, COST_USD_PER_IMAGE["medium"])
    return round(usd * 100)


def main(argv: list[str] | None = None) -> int:
    # cwd 기반으로 .env 검색 (yt_common 의 load_project_env 로 위임)
    load_project_env()
    args = _build_parser().parse_args(argv)

    if args.run_id is not None:
        _build_parser().error(
            "--run-id is reserved for DB-backed input lookup; pass storyboard_path instead"
        )
    if args.storyboard_path is None:
        _build_parser().error("storyboard_path is required")

    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))
    emit_started(stage="imager", run_id=getattr(args, "run_id", 0) or 0, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args, stage_run_id=stage_run_id)
        emit_completed(stage_run_id=stage_run_id, status="completed", total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except (StoryboardLoadError, ValueError) as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 1
    except Exception as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(args: argparse.Namespace, stage_run_id: int = 0) -> int:
    # 1) storyboard 로드
    if not args.storyboard_path.is_file():
        raise StoryboardLoadError(
            f"storyboard.json 가 존재하지 않음: {args.storyboard_path}"
        )
    storyboard_text = args.storyboard_path.read_text(encoding="utf-8")
    doc = load_storyboard(storyboard_text)
    if args.aspect is not None:
        doc = replace(doc, aspect_ratio=args.aspect)

    # 2) --scenes 파싱
    available = {s.scene_idx for s in doc.scenes}
    target_idxs = parse_scenes_spec(args.scenes, available=available)
    selected = (
        doc.scenes
        if not target_idxs
        else [s for s in doc.scenes if s.scene_idx in target_idxs]
    )
    selected_scene_idxs = [s.scene_idx for s in selected]
    import_images = parse_import_image_specs(
        args.import_image,
        selected_scene_idxs=selected_scene_idxs,
    )
    import_mode = bool(import_images)

    # 3) OPENAI_API_KEY 검증 (gpt-image-2 인 경우)
    if (
        not import_mode
        and args.engine == "gpt-image-2"
        and not os.environ.get("OPENAI_API_KEY")
    ):
        raise ValueError(
            "OPENAI_API_KEY 환경변수가 필요합니다 (gpt-image-2 호출에 사용)."
        )

    # 4) 엔진 + 캐시 준비
    engine = None if import_mode else _build_engine(args.engine)
    cache = None if import_mode else Cache(args.cache_db)
    images_cache_dir = IMAGES_CACHE_DIR

    # 5) 시작 banner
    selected_count = len(target_idxs) if target_idxs else len(doc.scenes)
    engine_label = "manual-import" if import_mode else args.engine
    quality_label = "manual" if import_mode else args.quality
    emit_progress(
        stage="imager",
        message=(
            f"Stage 5 시작 — input: {args.storyboard_path} | "
            f"brief_id: {doc.brief_id} | "
            f"엔진: {engine_label} · quality: {quality_label} "
            f"· aspect_ratio: {doc.aspect_ratio} | "
            f"씬: {selected_count}/{len(doc.scenes)}"
        ),
    )
    print(f"🎨 Stage 5 시작 — input: {args.storyboard_path}", file=sys.stderr)
    print(f"   brief_id: {doc.brief_id}", file=sys.stderr)
    print(
        f"   엔진: {engine_label} · quality: {quality_label} "
        f"· aspect_ratio: {doc.aspect_ratio}",
        file=sys.stderr,
    )
    if target_idxs:
        spec_repr = ",".join(str(i) for i in sorted(target_idxs))
        print(
            f"   씬: {selected_count}/{len(doc.scenes)} (--scenes {spec_repr})",
            file=sys.stderr,
        )
    else:
        print(f"   씬: {len(doc.scenes)}개", file=sys.stderr)
    print(file=sys.stderr)

    # 6) 씬별 생성 + 저장 루프
    total_scenes = len(selected)
    results: dict[int, dict] = {}

    for i, scene in enumerate(selected, start=1):
        action = "가져오는 중" if import_mode else "생성 중"
        emit_progress(
            stage="imager",
            scene=i,
            total=total_scenes,
            message=f"이미지 {i}/{total_scenes} {action}",
        )
        print(
            f"🎨 [{i}/{total_scenes}] {scene.label}... ",
            end="",
            flush=False,
            file=sys.stderr,
        )

        if import_mode:
            source_path = import_images[scene.scene_idx]
            png = _read_import_png(source_path)
            prompt_hash = hashlib.sha256(
                b"manual-import\x1f" + png
            ).hexdigest()
            extras = {
                "cache_hit": True,
                "retry_count": 0,
                "elapsed_s": 0.0,
                "prompt_hash": prompt_hash,
                "bytes": len(png),
                "source_path": str(source_path),
            }
        else:
            assert engine is not None and cache is not None
            png, extras = generate_scene(
                scene=scene,
                engine=engine,
                aspect_ratio=doc.aspect_ratio,
                quality=args.quality,
                cache=cache,
                images_cache_dir=images_cache_dir,
                skip_cache=args.no_cache,
            )
        results[scene.scene_idx] = {"png": png, "extras": extras, "label": scene.label}

        # 비용 emit — 캐시 미스일 때(= 실제 API 호출)만
        if not import_mode and not extras["cache_hit"]:
            emit_cost(
                provider="openai",
                model=args.engine,
                cents=_image_cost_cents(args.quality),
                input_tokens=None,
                output_tokens=None,
            )

        # PNG 디스크 저장
        png_path = save_partial_result(
            output_dir=args.output_dir,
            brief_id=doc.brief_id,
            scene_idx=scene.scene_idx,
            png_bytes=png,
        )

        emit_output_saved(
            output_id=i - 1,
            output_type="image",
            file_path=str(png_path),
        )

        status = "cached" if extras["cache_hit"] else f"generated (retry={extras['retry_count']})"
        if import_mode:
            status = f"imported ← {import_images[scene.scene_idx]}"
        print(f"✓ {status}", file=sys.stderr)

    # 7) manifest + snapshot 저장
    actual_target_idxs = target_idxs if target_idxs else available
    try:
        out_dir = save_manifest(
            output_dir=args.output_dir,
            doc=doc,
            engine_name=engine_label,
            quality=quality_label,
            scene_results=results,
            target_idxs=actual_target_idxs,
            storyboard_text=storyboard_text,
        )
    except OSError as e:
        raise OSError(f"manifest 저장 실패: {e}") from e
    emit_output_saved(
        output_id=len(doc.scenes),
        output_type="image_pack",
        file_path=str(out_dir / "manifest.json"),
    )

    # 8) 완료 요약
    cache_hits = sum(1 for r in results.values() if r["extras"]["cache_hit"])
    retries = sum(r["extras"]["retry_count"] for r in results.values())
    total_elapsed = sum(r["extras"]["elapsed_s"] for r in results.values())

    print(file=sys.stderr)
    print("📋 결과 요약:", file=sys.stderr)
    print(
        f"   {'가져옴' if import_mode else '생성'}:    {len(results)}/{len(doc.scenes)} "
        f"(캐시 hit {cache_hits})",
        file=sys.stderr,
    )
    print(f"   재시도:  {retries}", file=sys.stderr)
    print(f"   시간:    {total_elapsed:.1f}s", file=sys.stderr)
    print(file=sys.stderr)
    print(f"💾 Saved: {out_dir}/", file=sys.stderr)
    print("   ├── scenes/scene_NN.png", file=sys.stderr)
    print("   ├── manifest.json", file=sys.stderr)
    print("   └── inputs/storyboard_snapshot.json", file=sys.stderr)

    emit_progress(
        stage="imager",
        message=(
            f"완료 — {len(results)}/{len(doc.scenes)}씬 "
            f"{'가져오기' if import_mode else '생성'} "
            f"(캐시 hit {cache_hits}, retry {retries}, {total_elapsed:.1f}s)"
        ),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
