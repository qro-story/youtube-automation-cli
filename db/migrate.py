"""Run all SQL migrations on a target SQLite db.

Usage:
    python -m db.migrate /path/to/app.db
    # or import: from db.migrate import migrate; migrate(Path('app.db'))
"""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

MIGRATIONS_DIR = Path(__file__).parent / "migrations"


def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return any(row[1] == column for row in rows)


def apply_all_migrations(db_path: Path) -> None:
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            sql = sql_file.read_text(encoding="utf-8")
            # 0002/0003 멱등성: ADD COLUMN 이 이미 적용된 DB 에서는 해당 ALTER 줄만 skip.
            if "ADD COLUMN project_id" in sql and _column_exists(conn, "runs", "project_id"):
                sql = "\n".join(
                    line for line in sql.splitlines()
                    if "ADD COLUMN project_id" not in line
                )
            if "ADD COLUMN channel_id" in sql and _column_exists(conn, "projects", "channel_id"):
                sql = "\n".join(
                    line for line in sql.splitlines()
                    if "ADD COLUMN channel_id" not in line
                )
            conn.executescript(sql)
        conn.commit()
    finally:
        conn.close()


def migrate(db_path: Path) -> None:
    """Apply all *.sql files in migrations/ in lexical order. Idempotent."""
    apply_all_migrations(db_path)


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: python -m db.migrate <path-to-app.db>", file=sys.stderr)
        return 2
    migrate(Path(sys.argv[1]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
