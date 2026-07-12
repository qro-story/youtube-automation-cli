"""Test app.db migration runner."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from db.migrate import migrate


def test_migrate_creates_expected_tables(tmp_path):
    db = tmp_path / "app.db"
    migrate(db)

    conn = sqlite3.connect(db)
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' "
        "AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall()
    names = {r[0] for r in rows}
    conn.close()

    assert names == {
        "runs",
        "stage_runs",
        "stage_outputs",
        "cost_events",
        "app_meta",
        "projects",
        "channels",
        "channel_profiles",
        "channel_learning_states",
    }


def test_migrate_sets_wal_mode(tmp_path):
    db = tmp_path / "app.db"
    migrate(db)

    conn = sqlite3.connect(db)
    mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    conn.close()
    assert mode.lower() == "wal"


def test_migrate_is_idempotent(tmp_path):
    db = tmp_path / "app.db"
    migrate(db)
    migrate(db)  # 두 번째 호출은 raise 안 함
    migrate(db)

    conn = sqlite3.connect(db)
    rows = conn.execute("SELECT value FROM app_meta WHERE key='schema_version'").fetchone()
    conn.close()
    assert rows[0] == "3"


def test_migrate_creates_parent_dir(tmp_path):
    db = tmp_path / "deep" / "nested" / "app.db"
    migrate(db)
    assert db.exists()
