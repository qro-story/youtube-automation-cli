"""yt-tts CLI — argparse + 오케스트레이션."""

from __future__ import annotations

import argparse
import hashlib
import io
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from yt_common.dotenv_loader import load_project_env
from yt_common.protocol import (
    emit_completed,
    emit_cost,
    emit_output_saved,
    emit_progress,
    emit_started,
)
from yt_scraper.cache import Cache
from yt_tts import align, config, extract, output
from yt_tts.engines.base import TTSEngine
from yt_tts.engines.openai import OpenAITTSEngine

# OpenAI tts-1: $15 / 1M characters → 0.0015 cents/char
# tts-1-hd: $30 / 1M characters → 0.003 cents/char
_TTS_CENTS_PER_CHAR = {
    "tts-1":    0.0015,
    "tts-1-hd": 0.003,
}


class ScriptLoadError(RuntimeError):
    """script.md 로드 실패."""


class EnvError(RuntimeError):
    """필수 환경변수 누락."""


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="yt-tts",
        description="Stage 3: script.md → audio.mp3 + subtitles.srt",
    )
    p.add_argument(
        "--run-id",
        type=int,
        default=None,
        help="app.db run id (reserved; DB-backed input lookup is not implemented)",
    )
    p.add_argument("script_path", type=Path, nargs='?', default=None, help="Stage 2 script.md 경로")
    p.add_argument(
        "--output-dir", type=Path, default=config.DEFAULT_OUTPUT_DIR,
        help=f"결과 저장 위치 (기본 {config.DEFAULT_OUTPUT_DIR})",
    )
    p.add_argument(
        "--engine", default="openai",
        choices=["openai", "elevenlabs", "google", "azure"],
        help="TTS 엔진 (POC 는 openai 만 구현)",
    )
    p.add_argument(
        "--voice", default=config.DEFAULT_VOICE,
        help=f"voice 이름 (기본 {config.DEFAULT_VOICE})",
    )
    p.add_argument(
        "--model", default=config.DEFAULT_MODEL,
        help=f"TTS model (기본 {config.DEFAULT_MODEL})",
    )
    p.add_argument(
        "--speed", type=float, default=config.DEFAULT_SPEED,
        help=f"발화 속도 (기본 {config.DEFAULT_SPEED})",
    )
    p.add_argument(
        "--language", default=config.DEFAULT_LANGUAGE,
        help=f"Whisper alignment 언어 힌트 (기본 {config.DEFAULT_LANGUAGE})",
    )
    p.add_argument("--no-tts-cache", action="store_true", help="TTS 캐시 무시")
    p.add_argument("--no-align-cache", action="store_true", help="alignment 캐시 무시")
    p.add_argument("--no-cache", action="store_true", help="둘 다 무시")
    p.add_argument(
        "--cache-db", type=Path, default=config.CACHE_DB_PATH,
        help=f"캐시 DB 경로 (기본 {config.CACHE_DB_PATH})",
    )
    return p


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    return _build_parser().parse_args(argv)


def load_script(path: Path) -> str:
    if not path.exists():
        raise ScriptLoadError(f"script.md 파일이 없다: {path}")
    return path.read_text(encoding="utf-8")


def _build_engine(engine_name: str) -> TTSEngine:
    if engine_name == "openai":
        return OpenAITTSEngine()
    raise NotImplementedError(f"engine={engine_name} 아직 미구현")


def _script_text_hash(plain_text: str, voice: str, model: str, speed: float) -> str:
    """TTS 캐시 키용 hash — text + voice/model/speed 조합."""
    canonical = f"{voice}|{model}|{speed}|{plain_text}"
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _save_audio_to_cache(audio_bytes: bytes) -> Path:
    """audio bytes → data/stage3_cache/audio/<sha256>.mp3 저장 후 경로 반환."""
    config.AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha256(audio_bytes).hexdigest()
    path = config.AUDIO_CACHE_DIR / f"{h}.mp3"
    if not path.exists():
        path.write_bytes(audio_bytes)
    return path


def _tts_cost_cents(char_count: int, model: str) -> int:
    """문자 수 × 단가(cents/char) → 정수 cents (소수 반올림)."""
    rate = _TTS_CENTS_PER_CHAR.get(model, _TTS_CENTS_PER_CHAR["tts-1"])
    return round(char_count * rate)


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

    emit_started(stage="tts", run_id=run_id, stage_run_id=stage_run_id)

    try:
        rc = _run_pipeline(args, stage_run_id=stage_run_id)
        emit_completed(stage_run_id=stage_run_id, status="completed", total_cost_cents=0)
        return rc
    except KeyboardInterrupt:
        emit_completed(stage_run_id=stage_run_id, status="cancelled", partial=True)
        return 130
    except (ScriptLoadError, EnvError) as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 1
    except Exception as e:
        print(f"❌ {e}", file=sys.stderr)
        emit_completed(stage_run_id=stage_run_id, status="failed", error=str(e))
        return 2


def _run_pipeline(args: argparse.Namespace, stage_run_id: int = 0) -> int:
    # OPENAI_API_KEY 체크
    if args.engine == "openai" and not os.environ.get("OPENAI_API_KEY"):
        raise EnvError("OPENAI_API_KEY 환경변수가 없다. .env 또는 export 로 설정하세요.")

    # script 로드
    script_md = load_script(args.script_path)

    # 본문 추출 (전체 plain_text — alignment 용)
    try:
        plain_text, script_meta = extract.extract_plain_text(script_md)
    except extract.EmptyScriptError as e:
        print(f"❌ {e}", file=sys.stderr)
        raise

    # 씬 단위 분할
    scenes = extract.extract_scenes(script_md)
    scene_count = len(scenes)

    brief_id = script_meta["brief_id"] or args.script_path.stem

    # engine dispatch
    try:
        engine = _build_engine(args.engine)
    except NotImplementedError as e:
        print(f"❌ {e}", file=sys.stderr)
        raise

    emit_progress(
        stage="tts",
        message=(
            f"Stage 3 시작 — input: {args.script_path} | "
            f"엔진: {args.engine} · voice={args.voice} · "
            f"model={args.model} · speed={args.speed} | "
            f"목표: {script_meta['target_length_s']}s"
        ),
    )
    print(
        f"🎙️ Stage 3 시작 — input: {args.script_path}\n"
        f"   엔진:  {args.engine} · voice={args.voice} · "
        f"model={args.model} · speed={args.speed}\n"
        f"   목표:  {script_meta['target_length_s']}s",
        file=sys.stderr,
    )

    # 캐시
    args.cache_db.parent.mkdir(parents=True, exist_ok=True)
    cache = Cache(args.cache_db)
    skip_tts_cache = args.no_cache or args.no_tts_cache
    skip_align_cache = args.no_cache or args.no_align_cache

    tts_cache_ns = "tts_openai"

    # ── TTS 합성 — 씬 단위 ──
    scene_audio_chunks: list[bytes] = []
    scene_cache_hits: list[bool] = []
    total_char_count = 0

    # 씬별 mp3 임시 저장 위치 (output_dir/<brief_id>/scenes/)
    out_dir_base = args.output_dir / _safe_dirname(brief_id)
    scenes_dir = out_dir_base / "scenes"
    scenes_dir.mkdir(parents=True, exist_ok=True)

    for scene in scenes:
        i = scene["scene_index"]
        scene_text = scene["text"]
        scene_chars = scene["char_count"]
        total_char_count += scene_chars

        emit_progress(
            stage="tts",
            scene=i,
            total=scene_count,
            message=f"TTS 합성 중 — Scene {i}/{scene_count} ({scene_chars}자)",
        )
        print(
            f"🎤 TTS 합성 중 — Scene {i}/{scene_count} ({scene_chars}자)... ",
            end="",
            flush=False,
            file=sys.stderr,
        )

        tts_cache_key = _script_text_hash(scene_text, args.voice, args.model, args.speed)
        audio_bytes: bytes
        tts_cache_hit = False

        if not skip_tts_cache:
            cached = cache.get(tts_cache_ns, tts_cache_key)
            if cached is not None:
                audio_path = config.AUDIO_CACHE_DIR / Path(cached["audio_relpath"]).name
                audio_bytes = audio_path.read_bytes()
                tts_cache_hit = True

        if not tts_cache_hit:
            try:
                audio_bytes = engine.synthesize(
                    text=scene_text, voice=args.voice,
                    model=args.model, speed=args.speed,
                )
            except ValueError as e:
                print("실패", file=sys.stderr)
                print(f"❌ TTS 인자 검증 실패: {e}", file=sys.stderr)
                raise
            except Exception as e:
                print("실패", file=sys.stderr)
                print(f"❌ OpenAI TTS API 호출 실패: {e}", file=sys.stderr)
                raise

            if not skip_tts_cache:
                audio_path = _save_audio_to_cache(audio_bytes)
                cache.set(
                    tts_cache_ns, tts_cache_key,
                    {
                        "audio_relpath": audio_path.name,
                        "char_count": scene_chars,
                    },
                    config.CACHE_TTL["tts_openai"],
                )

            # 씬별 비용 emit (캐시 미스일 때만 실제 API 호출 비용)
            cost_cents = _tts_cost_cents(scene_chars, args.model)
            emit_cost(
                provider="openai",
                model=args.model,
                cents=cost_cents,
                input_tokens=None,
                output_tokens=None,
            )

        print(f"✓ (cache_hit={tts_cache_hit})", file=sys.stderr)

        scene_cache_hits.append(tts_cache_hit)

        # 씬별 mp3 저장
        scene_mp3_path = scenes_dir / f"scene_{i:02d}.mp3"
        scene_mp3_path.write_bytes(audio_bytes)

        emit_output_saved(
            output_id=i - 1,
            output_type="audio",
            file_path=str(scene_mp3_path),
        )

        scene_audio_chunks.append(audio_bytes)

    # ── 씬 오디오 연결 ──
    audio_bytes_all = b"".join(scene_audio_chunks)

    # ── audio bytes 를 임시 파일로 (Whisper 입력) ──
    import tempfile
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
        tf.write(audio_bytes_all)
        tmp_audio_path = Path(tf.name)

    # ── alignment ──
    emit_progress(stage="tts", message="자막 alignment (Whisper)...")
    print(f"🎯 자막 alignment (Whisper)... ", end="", flush=False, file=sys.stderr)
    try:
        from openai import OpenAI
        whisper_client = OpenAI(
            timeout=config.OPENAI_TIMEOUT_S,
            max_retries=config.OPENAI_RETRIES,
        )
        srt_text, align_meta = align.align_to_srt(
            audio_path=tmp_audio_path, language=args.language,
            cache=cache, client=whisper_client, skip_cache=skip_align_cache,
            script_text=plain_text,
        )
    except Exception as e:
        print("실패", file=sys.stderr)
        print(f"❌ Whisper alignment 실패: {e}", file=sys.stderr)
        tmp_audio_path.unlink(missing_ok=True)
        raise
    finally:
        tmp_audio_path.unlink(missing_ok=True)

    print(
        f"✓ ({align_meta['subtitle_count']} cues, "
        f"method={align_meta.get('alignment_method', 'segment')}, "
        f"cache_hit={align_meta['cache_hit']})",
        file=sys.stderr,
    )

    # ── 길이 검증 ──
    from mutagen.mp3 import MP3
    mp3 = MP3(io.BytesIO(audio_bytes_all))
    actual_duration_s = round(mp3.info.length, 1)
    target_length = script_meta["target_length_s"] or 0
    length_delta_pct = (
        round((actual_duration_s - target_length) / target_length * 100, 1)
        if target_length else None
    )

    # ── meta 종합 ──
    tts_cache_key_full = _script_text_hash(plain_text, args.voice, args.model, args.speed)
    meta = {
        "brief_id": brief_id,
        "generated_at": datetime.now(timezone.utc).isoformat().replace(
            "+00:00", "Z"
        ),
        "yt_tts_version": config.VERSION,
        "engine": args.engine,
        "voice": args.voice,
        "model": args.model,
        "speed": args.speed,
        "language": args.language,
        "target_length_s": target_length,
        "actual_duration_s": actual_duration_s,
        "length_delta_pct": length_delta_pct,
        "script_hash": tts_cache_key_full,
        "audio_hash": align_meta["audio_hash"],
        "tts_cache_hit": bool(scene_cache_hits) and all(scene_cache_hits),
        "tts_scene_cache_hits": scene_cache_hits,
        "alignment_cache_hit": align_meta["cache_hit"],
        "alignment_method": align_meta.get("alignment_method"),
        "alignment_confidence": align_meta.get("alignment_confidence"),
        "fallback_cues": align_meta.get("fallback_cues", 0),
        "char_count": script_meta["char_count"],
        "subtitle_count": align_meta["subtitle_count"],
        "scene_count": script_meta["scene_count"],
        "scene_durations": script_meta["scene_durations"],
    }

    # ── 결과 저장 ──
    out_dir = output.save_result(
        output_root=args.output_dir, brief_id=brief_id,
        audio_bytes=audio_bytes_all, srt_text=srt_text,
        script_snapshot=script_md, meta=meta,
    )
    emit_output_saved(
        output_id=script_meta["scene_count"],
        output_type="audio_pack",
        file_path=str(out_dir / "meta.json"),
    )

    # ── 최종 요약 ──
    delta_str = (
        f"{length_delta_pct:+.1f}%" if length_delta_pct is not None else "n/a"
    )
    print(file=sys.stderr)
    print("📋 결과 요약:", file=sys.stderr)
    print(f"   길이:  {actual_duration_s}s (target {target_length}s, {delta_str})", file=sys.stderr)
    print(f"   글자:  {script_meta['char_count']}자", file=sys.stderr)
    print(f"   자막:  {align_meta['subtitle_count']} cues", file=sys.stderr)
    print(file=sys.stderr)
    print(f"💾 Saved: {out_dir}/", file=sys.stderr)
    print("   ├── audio.mp3          ← 들어보고 OK 면 Stage 6 로", file=sys.stderr)
    print("   ├── subtitles.srt", file=sys.stderr)
    print("   ├── meta.json", file=sys.stderr)
    print("   ├── inputs/script_snapshot.md", file=sys.stderr)
    print(f"   └── scenes/            ← {scene_count}개 씬별 mp3", file=sys.stderr)

    emit_progress(
        stage="tts",
        message=(
            f"완료 — {actual_duration_s}s / target {target_length}s ({delta_str}), "
            f"{align_meta['subtitle_count']} cues"
        ),
    )

    if length_delta_pct is not None and abs(length_delta_pct) > config.LENGTH_DELTA_WARN_PCT:
        print(
            f"\n⚠️ length_delta_pct = {length_delta_pct:+.1f}% "
            f"(±{config.LENGTH_DELTA_WARN_PCT}% 초과). "
            f"speed 또는 script.md 길이 조정 검토.",
            file=sys.stderr,
        )

    return 0


def _safe_dirname(brief_id: str) -> str:
    import re
    return re.sub(r"[^\w\d._-]+", "_", brief_id) or "unknown"


if __name__ == "__main__":
    sys.exit(main())
