import subprocess
import sys


def test_help_runs_without_error():
    result = subprocess.run(
        [sys.executable, "-m", "yt_benchmarker.cli", "--help"],
        capture_output=True, text=True,
    )
    assert result.returncode == 0
    assert "yt-benchmarker" in result.stdout.lower() or "usage" in result.stdout.lower()


def test_help_lists_key_options():
    result = subprocess.run(
        [sys.executable, "-m", "yt_benchmarker.cli", "--help"],
        capture_output=True, text=True,
    )
    out = result.stdout
    for opt in [
        "--with-comments", "--top", "--output-dir", "--skip-pass1",
        "--no-cache", "--target-length-s", "--channel", "--channel-context",
    ]:
        assert opt in out, f"missing option: {opt}"


def test_parse_args_accepts_channel_flags():
    from pathlib import Path

    from yt_benchmarker.cli import parse_args

    args = parse_args([
        "output/stage0.json",
        "--channel",
        "maeumchapter",
        "--channel-context",
        "output/channel_contexts/run_1_benchmarker.json",
    ])

    assert args.channel == "maeumchapter"
    assert args.channel_context == Path("output/channel_contexts/run_1_benchmarker.json")


def test_parse_args_defaults_target_length_to_180_seconds():
    from yt_benchmarker.cli import parse_args

    args = parse_args(["output/stage0.json"])

    assert args.target_length_s == 180
