"""SQLite-backed TTL cache for YouTube API responses."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


class Cache:
    """Namespaced TTL cache. Each entry has its own expiry."""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self.db_path))
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS cache (
                namespace TEXT NOT NULL,
                key TEXT NOT NULL,
                value TEXT NOT NULL,
                expires_at TIMESTAMP NOT NULL,
                PRIMARY KEY (namespace, key)
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_cache_expires ON cache(expires_at)"
        )
        self._conn.commit()

    def get(self, namespace: str, key: str) -> Any | None:
        cur = self._conn.execute(
            "SELECT value, expires_at FROM cache WHERE namespace = ? AND key = ?",
            (namespace, key),
        )
        row = cur.fetchone()
        if row is None:
            return None
        value_json, expires_at_str = row
        expires_at = datetime.fromisoformat(expires_at_str)
        if datetime.now(timezone.utc) >= expires_at:
            return None
        return json.loads(value_json)

    def set(self, namespace: str, key: str, value: Any, ttl: timedelta) -> None:
        expires_at = datetime.now(timezone.utc) + ttl
        self._conn.execute(
            """
            INSERT INTO cache (namespace, key, value, expires_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(namespace, key) DO UPDATE SET
                value = excluded.value,
                expires_at = excluded.expires_at
            """,
            (namespace, key, json.dumps(value), expires_at.isoformat()),
        )
        self._conn.commit()

    def purge_expired(self) -> int:
        now = datetime.now(timezone.utc).isoformat()
        cur = self._conn.execute("DELETE FROM cache WHERE expires_at <= ?", (now,))
        self._conn.commit()
        return cur.rowcount

    def close(self) -> None:
        self._conn.close()
