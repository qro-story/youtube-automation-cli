"""npx remotion render subprocess wrapper + 환경 검사."""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
from pathlib import Path

from yt_common.protocol import emit_progress
from yt_editor.config import REQUIRED_BINARIES

_PROGRESS_RE = re.compile(r"(\d+)\s*%")


class RemotionEnvironmentError(RuntimeError):
    """node/npx/ffprobe 등 외부 바이너리 누락."""


class RemotionRenderError(RuntimeError):
    """`npx remotion render` 가 비제로 종료."""


def check_environment() -> None:
    missing = [b for b in REQUIRED_BINARIES if shutil.which(b) is None]
    if missing:
        raise RemotionEnvironmentError(
            f"필수 바이너리가 PATH 에 없습니다: {missing}. "
            "Node 20+ + npm + ffmpeg 를 설치하세요."
        )


def _ensure_node_modules(remotion_dir: Path) -> None:
    if (remotion_dir / "node_modules").is_dir():
        return
    print(
        f"[render] {remotion_dir}/node_modules 없음 — npm install 실행 (5-10분 소요 가능)",
        file=sys.stderr,
    )
    res = subprocess.run(
        ["npm", "install"], cwd=str(remotion_dir), capture_output=True, text=True
    )
    if res.returncode != 0:
        raise RemotionRenderError(
            f"npm install 실패 (exit {res.returncode}):\n{res.stderr[-2000:]}"
        )


def _stream_remotion(cmd: list[str], cwd: str) -> int:
    """Run a Remotion render command with live stdout streaming.

    stdout + stderr are merged into one channel (STDOUT) so we capture all
    Remotion progress lines. Each line is echoed to stderr so the terminal
    user still sees full Remotion output. Percentage values are parsed and
    forwarded as emit_progress events (deduplicated — only emitted when the
    percentage advances).

    Returns the process exit code.
    """
    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,  # merge to one channel for parsing
        text=True,
        bufsize=1,  # line-buffered
    )
    assert proc.stdout is not None
    last_pct = -1
    for line in proc.stdout:
        sys.stderr.write(line)  # pass through to terminal
        m = _PROGRESS_RE.search(line)
        if m:
            pct = int(m.group(1))
            if pct != last_pct:
                emit_progress(
                    stage="editor",
                    scene=pct,
                    total=100,
                    message="Remotion rendering",
                )
                last_pct = pct
    return proc.wait()


def run_remotion_render(
    *,
    remotion_dir: Path,
    props_path: Path,
    output_path: Path,
    composition_id: str,
    crf: int,
    public_dir: Path | None = None,
) -> None:
    """`npx remotion render` 호출 → output_path 에 mp4 생성.

    stdout 을 라인 단위로 스트리밍하며 진행률(%)을 emit_progress 로 전달한다.
    public_dir 가 주어지면 `--public-dir=<abs>` 로 전달해 staticFile() 의
    리소스 루트를 그쪽으로 가리킨다 (Chromium file:// cross-origin 우회).

    실패(비제로 종료)는 RemotionRenderError. 환경 누락은 RemotionEnvironmentError.
    """
    _ensure_node_modules(remotion_dir)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "npx", "remotion", "render",
        "src/index.ts",
        composition_id,
        str(output_path.resolve()),
        f"--props={props_path.resolve()}",
        f"--crf={crf}",
        "--codec=h264",
    ]
    if public_dir is not None:
        cmd.append(f"--public-dir={public_dir.resolve()}")
    print(f"[render] CWD={remotion_dir} CMD={' '.join(cmd)}", file=sys.stderr)
    rc = _stream_remotion(cmd, cwd=str(remotion_dir))
    if rc != 0:
        raise RemotionRenderError(
            f"remotion render 실패 (exit {rc}). "
            "위 stderr 출력을 확인하세요."
        )
