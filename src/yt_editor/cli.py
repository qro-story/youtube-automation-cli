"""yt-editor CLI: argparse + 오케스트레이션."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import time
from pathlib import Path

from yt_common.dotenv_loader import load_project_env
from yt_common.protocol import (
    emit_completed,
    emit_output_saved,
    emit_progress,
    emit_started,
)
from yt_editor.config import (
    DEFAULT_ASPECT,
    DEFAULT_FPS,
    DEFAULT_OUTPUT_DIR,
    DEFAULT_QUALITY,
    DEFAULT_REMOTION_DIR,
    DEFAULT_STAGE3_OUTPUT_ROOT,
    REMOTION_COMPOSITION_ID,
    SUPPORTED_ASPECTS,
    SUPPORTED_QUALITIES,
    CRF_DRAFT,
    CRF_FINAL,
)
from yt_editor.inputs import (
    Stage6InputError,
    load_stage3,
    load_stage5,
    validate_consistency,
)
from yt_editor.output import safe_brief_id, save_outputs
from yt_editor.props import build_props
from yt_editor.render import (
    RemotionEnvironmentError,
    RemotionRenderError,
    check_environment,
    run_remotion_render,
)
from yt_editor.srt import parse_srt
from yt_editor.timing import compute_scene_frames, probe_audio_duration_s


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-editor",
        description="Stage 6: Stage 3 audio/SRT + Stage 5 PNG manifest → Remotion → final.mp4",
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument("stage5_dir", nargs='?', default=None, help="Stage 5 출력 디렉토리 (manifest.json + scenes/*.png)")
    p.add_argument("--stage3-dir", default=None,
                   help=f"Stage 3 출력 디렉토리. 기본은 {DEFAULT_STAGE3_OUTPUT_ROOT}/<safe_brief_id>")
    p.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIR), help="결과 저장 위치")
    p.add_argument("--aspect", choices=SUPPORTED_ASPECTS, default=DEFAULT_ASPECT)
    p.add_argument("--fps", type=int, default=DEFAULT_FPS)
    p.add_argument("--quality", choices=SUPPORTED_QUALITIES, default=DEFAULT_QUALITY)
    p.add_argument("--no-burn-in", action="store_true", help="자막 burn-in 끔. SRT 동봉만.")
    p.add_argument(
        "--export-stems", action="store_true",
        help=(
            "외부 편집기 (CapCut 등) 에서 자막을 직접 고칠 수 있도록 "
            "final.mp4 (자막 박힘) 외에 final_no_subs.mp4 (자막 없는 영상) 와 "
            "audio.mp3 (Stage 3 의 음성) 도 함께 출력. 두 번 render 하므로 "
            "기본 대비 약 2배 시간 소요."
        ),
    )
    p.add_argument("--remotion-dir", default=str(DEFAULT_REMOTION_DIR),
                   help="Remotion 프로젝트 루트")
    return p


def main(argv: list[str] | None = None) -> int:
    load_project_env()
    ns = build_parser().parse_args(argv)

    if ns.run_id is not None:
        build_parser().error(
            "--run-id is reserved for DB-backed input lookup; pass stage5_dir instead"
        )
    if ns.stage5_dir is None:
        build_parser().error("stage5_dir is required")

    run_id = getattr(ns, "run_id", 0) or 0
    stage_run_id = int(os.environ.get("YT_STAGE_RUN_ID", 0))

    emit_started(stage="editor", run_id=run_id, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(ns, stage_run_id=stage_run_id)
        emit_completed(stage_run_id=stage_run_id, status="completed")
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except Exception as e:
        print(f"[error] {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(ns: argparse.Namespace, stage_run_id: int = 0) -> int:
    try:
        check_environment()
    except RemotionEnvironmentError as e:
        print(f"[error] {e}", file=sys.stderr)
        raise

    stage5_dir = Path(ns.stage5_dir)
    try:
        stage5 = load_stage5(stage5_dir)
    except Stage6InputError as e:
        print(f"[error] Stage 5 입력: {e}", file=sys.stderr)
        raise

    stage3_dir = Path(ns.stage3_dir) if ns.stage3_dir else (
        DEFAULT_STAGE3_OUTPUT_ROOT / safe_brief_id(stage5.brief_id)
    )
    try:
        stage3 = load_stage3(stage3_dir)
        validate_consistency(stage5, stage3)
    except Stage6InputError as e:
        print(f"[error] Stage 3 입력 / 일관성: {e}", file=sys.stderr)
        raise

    audio_duration = probe_audio_duration_s(stage3.audio_path)
    print(f"[input] audio_duration={audio_duration:.2f}s scene_count={stage5.scene_count}",
          file=sys.stderr)

    emit_progress(
        stage="editor",
        message=(
            f"입력 로드 완료 — audio={audio_duration:.2f}s "
            f"scenes={stage5.scene_count}"
        ),
    )

    scene_frames = compute_scene_frames(audio_duration, stage3.scene_durations, ns.fps)
    subtitles = parse_srt(stage3.srt_text, ns.fps)
    print(f"[timing] scenes={len(scene_frames)} subtitles={len(subtitles)}", file=sys.stderr)

    props = build_props(
        stage5=stage5,
        stage3=stage3,
        scene_frames=scene_frames,
        subtitles=subtitles,
        aspect=ns.aspect,
        fps=ns.fps,
        quality=ns.quality,
    )
    props["burnInSubtitles"] = not ns.no_burn_in

    # tmp props 파일 + 렌더 산출물
    out_root = Path(ns.output_dir)
    work_dir = out_root / ".work" / safe_brief_id(stage5.brief_id)
    work_dir.mkdir(parents=True, exist_ok=True)

    # Chromium headless 는 file:// 페이지에서 file:// 리소스 로딩을 거부한다
    # (cross-origin). Remotion 의 staticFile() + --public-dir 패턴으로 우회한다:
    # public/ 아래에 scene PNG·audio mp3 를 스테이징하고 props 의 경로를
    # public_dir 기준 상대경로로 다시 쓴다.
    #
    # NOTE: Remotion 의 정적 파일 서버(serve-handler)는 보안상 symlink 를
    # 명시적으로 404 처리한다 (`isSymLink` → not_found). 따라서 여기서는
    # hardlink 를 우선 시도하고 (다른 FS/EXDEV 등) 실패 시 copy 로 fallback.
    public_dir = work_dir / "public"
    public_scenes = public_dir / "scenes"
    public_scenes.mkdir(parents=True, exist_ok=True)

    def _stage(src: Path, dest: Path) -> None:
        if dest.exists() or dest.is_symlink():
            dest.unlink()
        try:
            os.link(src, dest)
        except OSError:
            shutil.copy2(src, dest)

    for i, scene in enumerate(props["scenes"]):
        abs_src = Path(scene["imagePath"])
        rel_name = f"scene_{i + 1:02d}{abs_src.suffix}"
        _stage(abs_src, public_scenes / rel_name)
        scene["imagePath"] = f"scenes/{rel_name}"

    abs_audio = Path(props["audioPath"])
    _stage(abs_audio, public_dir / "audio.mp3")
    props["audioPath"] = "audio.mp3"

    props_path = work_dir / "props.json"
    props_path.write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding="utf-8")
    rendered_path = work_dir / "rendered.mp4"

    crf = CRF_FINAL if ns.quality == "final" else CRF_DRAFT

    emit_progress(stage="editor", message="Remotion 렌더 시작")
    t0 = time.time()
    try:
        run_remotion_render(
            remotion_dir=Path(ns.remotion_dir),
            props_path=props_path,
            output_path=rendered_path,
            composition_id=REMOTION_COMPOSITION_ID,
            crf=crf,
            public_dir=public_dir,
        )
    except RemotionRenderError as e:
        print(f"[error] {e}", file=sys.stderr)
        raise
    render_elapsed = time.time() - t0

    # --export-stems: 자막 없는 두번째 영상도 render (외부 편집용)
    rendered_no_subs_path: Path | None = None
    if ns.export_stems:
        emit_progress(
            stage="editor",
            message="Remotion 렌더 (자막 없는 변형) 시작",
        )
        props_no_subs = dict(props)
        props_no_subs["subtitles"] = []
        props_no_subs["burnInSubtitles"] = False
        props_no_subs_path = work_dir / "props_no_subs.json"
        props_no_subs_path.write_text(
            json.dumps(props_no_subs, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        rendered_no_subs_path = work_dir / "rendered_no_subs.mp4"
        t1 = time.time()
        try:
            run_remotion_render(
                remotion_dir=Path(ns.remotion_dir),
                props_path=props_no_subs_path,
                output_path=rendered_no_subs_path,
                composition_id=REMOTION_COMPOSITION_ID,
                crf=crf,
                public_dir=public_dir,
            )
        except RemotionRenderError as e:
            print(f"[error] no-subs render: {e}", file=sys.stderr)
            raise
        render_elapsed += time.time() - t1

    out_dir = save_outputs(
        output_root=out_root,
        brief_id=stage5.brief_id,
        rendered_mp4=rendered_path,
        srt_source=stage3.srt_path,
        manifest_snapshot=stage5.manifest,
        stage3_meta_snapshot=stage3.meta,
        props_snapshot=props,
        meta={
            "fps": ns.fps,
            "aspect": ns.aspect,
            "quality": ns.quality,
            "duration_s": audio_duration,
            "render_elapsed_s": round(render_elapsed, 2),
            "burn_in": not ns.no_burn_in,
            "export_stems": bool(ns.export_stems),
        },
        rendered_no_subs_mp4=rendered_no_subs_path,
        audio_source=stage3.audio_path if ns.export_stems else None,
    )

    final_mp4 = str(out_dir / "final.mp4")
    emit_output_saved(output_id=0, output_type="video", file_path=final_mp4)
    emit_progress(
        stage="editor",
        message=f"완료 — {final_mp4} ({render_elapsed:.1f}s)",
    )
    print(f"[done] {final_mp4} ({render_elapsed:.1f}s)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
