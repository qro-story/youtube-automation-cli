"""cwd-aware .env loader for stage CLIs.

Reason: GUI launched Tauri app inherits a different cwd than terminal
invocations. find_dotenv(usecwd=True) traverses parents of the *current
working directory* (not the importing module's path), so the same
project .env loads regardless of how the CLI was launched.
"""

from __future__ import annotations

from dotenv import find_dotenv, load_dotenv


def load_project_env() -> None:
    """Load .env by walking up from cwd. No-op when not found."""
    path = find_dotenv(usecwd=True)
    if path:
        load_dotenv(path)
