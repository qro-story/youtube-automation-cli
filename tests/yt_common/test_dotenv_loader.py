"""Test cwd-aware .env loader."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from yt_common.dotenv_loader import load_project_env


def test_loads_env_from_project_root_regardless_of_cwd(tmp_path, monkeypatch):
    """find_dotenv(usecwd=True) 가 cwd 부모 경로 까지 거슬러서 .env 를 찾음."""
    project_root = tmp_path / "proj"
    project_root.mkdir()
    (project_root / ".env").write_text("YT_TEST_KEY=hello\n", encoding="utf-8")

    sub = project_root / "deep" / "nested"
    sub.mkdir(parents=True)
    monkeypatch.chdir(sub)
    monkeypatch.delenv("YT_TEST_KEY", raising=False)

    load_project_env()

    assert os.environ.get("YT_TEST_KEY") == "hello"


def test_returns_silently_when_no_env_file(tmp_path, monkeypatch):
    """프로젝트 .env 가 없어도 raise 안 함 — 환경변수가 직접 set 된 경우 지원."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("YT_TEST_KEY", raising=False)

    load_project_env()  # should not raise

    assert os.environ.get("YT_TEST_KEY") is None
