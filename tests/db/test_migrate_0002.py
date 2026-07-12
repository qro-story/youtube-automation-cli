"""Test 0002 projects migration."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from db.migrate import apply_all_migrations


def test_projects_table_created(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        cols = {row[1] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
    finally:
        conn.close()
    assert {"id", "slug", "title", "query", "created_at", "updated_at",
            "pinned", "archived"}.issubset(cols)


def test_runs_has_project_id(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        cols = {row[1] for row in conn.execute("PRAGMA table_info(runs)").fetchall()}
    finally:
        conn.close()
    assert "project_id" in cols


def test_idempotent(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)
    apply_all_migrations(db_path)  # second time should not raise

    conn = sqlite3.connect(db_path)
    try:
        rows = conn.execute("SELECT COUNT(*) FROM projects").fetchone()
    finally:
        conn.close()
    assert rows[0] == 0


def test_project_slug_unique(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at) "
            "VALUES ('ai-news-001', 'AI News', 'AI 뉴스', 1, 1)"
        )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO projects (slug, title, query, created_at, updated_at) "
                "VALUES ('ai-news-001', 'dup', 'dup', 2, 2)"
            )
    finally:
        conn.close()
