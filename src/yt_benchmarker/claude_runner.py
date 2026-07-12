"""Claude CLI subprocess wrapper with JSON output extraction."""

from __future__ import annotations

import json
import re
import subprocess

from yt_benchmarker.config import CLAUDE_CMD, CLAUDE_TIMEOUT_S, CLAUDE_RETRY


class ClaudeCliError(RuntimeError):
    """Raised when the claude CLI fails to run or returns non-zero."""


class ClaudeOutputParseError(RuntimeError):
    """Raised when the response cannot be parsed as expected JSON."""


_OUTPUT_RE = re.compile(r"<output>\s*(.+?)\s*</output>", re.DOTALL)


def call_claude(prompt: str, timeout_s: int = CLAUDE_TIMEOUT_S) -> str:
    """Run `claude -p <prompt>` and return stdout."""
    try:
        result = subprocess.run(
            [CLAUDE_CMD, "-p", prompt],
            capture_output=True,
            text=True,
            timeout=timeout_s,
        )
    except FileNotFoundError as e:
        raise ClaudeCliError(
            f"'{CLAUDE_CMD}' command not found. Install Claude Code CLI: "
            "https://docs.anthropic.com/claude/docs/claude-code"
        ) from e
    except subprocess.TimeoutExpired as e:
        raise ClaudeCliError(f"claude timed out after {timeout_s}s") from e

    if result.returncode != 0:
        stderr_excerpt = (result.stderr or "")[:500]
        raise ClaudeCliError(
            f"claude exited with code {result.returncode}: {stderr_excerpt}"
        )
    return result.stdout


def extract_json(response: str) -> dict:
    """Extract a JSON object between <output>...</output> markers."""
    match = _OUTPUT_RE.search(response)
    if not match:
        raise ClaudeOutputParseError(
            f"No <output>...</output> markers found. "
            f"Response excerpt: {response[:300]!r}"
        )
    payload = match.group(1)
    try:
        return json.loads(payload)
    except json.JSONDecodeError as e:
        raise ClaudeOutputParseError(
            f"Invalid JSON between <output> markers: {e}. "
            f"Payload excerpt: {payload[:300]!r}"
        ) from e


def call_claude_json(
    prompt: str,
    timeout_s: int = CLAUDE_TIMEOUT_S,
    retries: int = CLAUDE_RETRY,
) -> dict:
    """Call claude, expect JSON between <output> tags. Retry on parse error."""
    last_err: Exception | None = None
    last_response: str | None = None
    current_prompt = prompt

    for attempt in range(retries + 1):
        try:
            response = call_claude(current_prompt, timeout_s)
            last_response = response
            return extract_json(response)
        except ClaudeOutputParseError as e:
            last_err = e
            current_prompt = (
                "Your previous response did not contain valid JSON between "
                "<output> and </output> tags. Please respond again, this time "
                "putting ONLY a single JSON object between <output> and "
                "</output> tags. No prose outside the tags.\n\n"
                + prompt
            )

    raise ClaudeOutputParseError(
        f"{last_err} | last_response excerpt: "
        f"{(last_response or '')[:500]!r}"
    )
