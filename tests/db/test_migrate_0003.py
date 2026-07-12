"""Test 0003 channels migration."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from db.migrate import apply_all_migrations


def test_channel_tables_created(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        names = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
    finally:
        conn.close()

    assert {"channels", "channel_profiles", "channel_learning_states"}.issubset(names)


def test_default_channel_profile_and_learning_state_seeded(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        row = conn.execute(
            """
            SELECT c.slug, c.display_name, p.target_audience_json, s.top_topics_json
              FROM channels c
              JOIN channel_profiles p ON p.channel_id = c.id AND p.active = 1
              JOIN channel_learning_states s ON s.channel_id = c.id
             WHERE c.slug = 'maeumchapter'
            """
        ).fetchone()
    finally:
        conn.close()

    assert row is not None
    assert row[0] == "maeumchapter"
    assert row[1] == "마음챕터"
    assert "한국어 시청자" in row[2]
    assert "회피형" in row[3]


def test_projects_has_nullable_channel_id_and_preserves_rows(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        conn.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at) "
            "VALUES ('legacy', 'Legacy', 'legacy query', 1, 1)"
        )
        conn.commit()
    finally:
        conn.close()

    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        cols = {row[1] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
        row = conn.execute(
            "SELECT slug, channel_id FROM projects WHERE slug='legacy'"
        ).fetchone()
        version = conn.execute(
            "SELECT value FROM app_meta WHERE key='schema_version'"
        ).fetchone()[0]
    finally:
        conn.close()

    assert "channel_id" in cols
    assert row == ("legacy", None)
    assert version == "3"


def test_migration_is_idempotent(tmp_path: Path):
    db_path = tmp_path / "test.db"
    apply_all_migrations(db_path)
    apply_all_migrations(db_path)

    conn = sqlite3.connect(db_path)
    try:
        channel_count = conn.execute(
            "SELECT COUNT(*) FROM channels WHERE slug='maeumchapter'"
        ).fetchone()[0]
        profile_count = conn.execute(
            """
            SELECT COUNT(*)
              FROM channel_profiles p
              JOIN channels c ON c.id = p.channel_id
             WHERE c.slug = 'maeumchapter'
               AND p.active = 1
            """
        ).fetchone()[0]
    finally:
        conn.close()

    assert channel_count == 1
    assert profile_count == 1
