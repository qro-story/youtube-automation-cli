//! SQLite connection management with WAL pragma + auto-migrate on init.

use anyhow::{Context, Result};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 마이그레이션 SQL 은 빌드 시 binary 에 embed (SSOT 는 db/migrations/*.sql).
const MIGRATION_0001: &str = include_str!("../../db/migrations/0001_init.sql");
const MIGRATION_0002: &str = include_str!("../../db/migrations/0002_projects.sql");
const MIGRATION_0003: &str = include_str!("../../db/migrations/0003_channels.sql");

pub struct Db {
    conn: Mutex<Connection>,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("cannot create db parent {:?}", parent))?;
        }
        let conn =
            Connection::open(path).with_context(|| format!("opening sqlite at {:?}", path))?;

        // WAL on connection (not inside transaction)
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;

        apply_migration(&conn, MIGRATION_0001, "0001_init.sql")?;
        apply_migration_0002(&conn)?;
        apply_migration_0003(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn with<F, R>(&self, f: F) -> Result<R>
    where
        F: FnOnce(&Connection) -> Result<R>,
    {
        let conn = self.conn.lock().expect("db mutex poisoned");
        f(&conn)
    }

    pub fn with_mut<F, R>(&self, f: F) -> Result<R>
    where
        F: FnOnce(&mut Connection) -> Result<R>,
    {
        let mut conn = self.conn.lock().expect("db mutex poisoned");
        f(&mut conn)
    }
}

/// `~/Library/Application Support/youtube-automation/db/app.db`
pub fn default_db_path() -> PathBuf {
    let mut p = dirs::data_dir().expect("no data dir");
    p.push("youtube-automation");
    p.push("db");
    p.push("app.db");
    p
}

fn apply_migration(conn: &Connection, sql: &str, name: &str) -> Result<()> {
    conn.execute_batch(sql)
        .with_context(|| format!("applying {}", name))?;
    Ok(())
}

fn apply_migration_0002(conn: &Connection) -> Result<()> {
    // 멱등성: project_id 컬럼이 이미 있으면 ALTER 줄을 빼고 적용.
    let sql: String = if column_exists(conn, "runs", "project_id")? {
        MIGRATION_0002
            .lines()
            .filter(|l| !l.contains("ADD COLUMN project_id"))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        MIGRATION_0002.to_string()
    };
    conn.execute_batch(&sql)
        .context("applying 0002_projects.sql")?;
    Ok(())
}

fn apply_migration_0003(conn: &Connection) -> Result<()> {
    // 멱등성: channel_id 컬럼이 이미 있으면 ALTER 줄을 빼고 적용.
    let sql: String = if column_exists(conn, "projects", "channel_id")? {
        MIGRATION_0003
            .lines()
            .filter(|l| !l.contains("ADD COLUMN channel_id"))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        MIGRATION_0003.to_string()
    };
    conn.execute_batch(&sql)
        .context("applying 0003_channels.sql")?;
    Ok(())
}

fn column_exists(conn: &Connection, table: &str, column: &str) -> Result<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
    Ok(rows.iter().any(|c| c == column))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static TEMP_DB_COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_db_path() -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = TEMP_DB_COUNTER.fetch_add(1, Ordering::Relaxed);
        let mut p = std::env::temp_dir();
        p.push(format!(
            "yt_db_test_{}_{}_{}.db",
            std::process::id(),
            nanos,
            seq
        ));
        p
    }

    #[test]
    fn migration_idempotent_on_repeated_open() {
        let path = temp_db_path();
        let _db1 = Db::open(&path).unwrap();
        let _db2 = Db::open(&path).unwrap(); // re-opening should not error.
    }

    #[test]
    fn projects_table_exists_after_open() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let count: i64 = db
            .with(|c| {
                Ok(c.query_row(
                    "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='projects'",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn channel_tables_exist_after_open() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let names: Vec<String> = db
            .with(|c| {
                let mut stmt = c.prepare(
                    "SELECT name FROM sqlite_master
                     WHERE type='table'
                       AND name IN ('channels', 'channel_profiles', 'channel_learning_states')
                     ORDER BY name",
                )?;
                let rows = stmt
                    .query_map([], |r| r.get::<_, String>(0))?
                    .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
                Ok(rows)
            })
            .unwrap();
        assert_eq!(
            names,
            vec![
                "channel_learning_states".to_string(),
                "channel_profiles".to_string(),
                "channels".to_string(),
            ]
        );
    }

    #[test]
    fn runs_has_project_id_after_open() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let cols: Vec<String> = db
            .with(|c| {
                let mut stmt = c.prepare("PRAGMA table_info(runs)")?;
                let rows = stmt
                    .query_map([], |r| r.get::<_, String>(1))?
                    .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
                Ok(rows)
            })
            .unwrap();
        assert!(cols.iter().any(|c| c == "project_id"));
    }

    #[test]
    fn projects_has_channel_id_after_open() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let cols: Vec<String> = db
            .with(|c| {
                let mut stmt = c.prepare("PRAGMA table_info(projects)")?;
                let rows = stmt
                    .query_map([], |r| r.get::<_, String>(1))?
                    .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
                Ok(rows)
            })
            .unwrap();
        assert!(cols.iter().any(|c| c == "channel_id"));
    }

    #[test]
    fn default_channel_is_seeded() {
        let path = temp_db_path();
        let db = Db::open(&path).unwrap();
        let display_name: String = db
            .with(|c| {
                Ok(c.query_row(
                    "SELECT display_name FROM channels WHERE slug='maeumchapter'",
                    [],
                    |r| r.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(display_name, "마음챕터");
    }
}
