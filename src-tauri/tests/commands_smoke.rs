//! Smoke test: read-only commands roundtrip through Db without Tauri runtime.
//! Tauri commands take State<'_, Arc<Db>>, but at unit-test level we bypass and
//! call the underlying SQL queries directly via Db helpers.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use youtube_automation_lib::db::Db;

static TEMP_DB_COUNTER: AtomicU64 = AtomicU64::new(0);

fn temp_db() -> Arc<Db> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let seq = TEMP_DB_COUNTER.fetch_add(1, Ordering::Relaxed);
    let mut p = std::env::temp_dir();
    p.push(format!(
        "yt_smoke_{}_{}_{}.db",
        std::process::id(),
        nanos,
        seq
    ));
    Arc::new(Db::open(&p).unwrap())
}

#[test]
fn list_projects_returns_empty_on_fresh_db() {
    let db = temp_db();
    let count: i64 = db
        .with(|c| Ok(c.query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(count, 0);
}

#[test]
fn pin_archive_round_trip() {
    let db = temp_db();
    db.with(|c| {
        c.execute(
            "INSERT INTO projects (slug, title, query, created_at, updated_at)
             VALUES ('p1', 'T', 'q', 1, 1)",
            [],
        )?;
        Ok(())
    })
    .unwrap();
    db.with(|c| {
        c.execute("UPDATE projects SET pinned=1 WHERE slug='p1'", [])?;
        Ok(())
    })
    .unwrap();
    let pinned: i64 = db
        .with(|c| {
            Ok(
                c.query_row("SELECT pinned FROM projects WHERE slug='p1'", [], |r| {
                    r.get(0)
                })?,
            )
        })
        .unwrap();
    assert_eq!(pinned, 1);
}

#[test]
fn today_burn_sums_today_only() {
    let db = temp_db();
    db.with(|c| {
        c.execute(
            "INSERT INTO runs (id, keyword, status, started_at) VALUES (1, 'k', 'running', 1)",
            [],
        )?;
        c.execute(
            "INSERT INTO stage_runs (id, run_id, stage, stage_order, status, partial, started_at, cost_cents)
             VALUES (10, 1, 'scraper', 1, 'completed', 0, 1, 0)",
            [],
        )?;
        let today = c.query_row("SELECT CAST(strftime('%s','now') AS INTEGER)", [], |r| r.get::<_, i64>(0))?;
        let yesterday = today - 86400;
        c.execute(
            "INSERT INTO cost_events (stage_run_id, provider, model, cents, ts) VALUES (10, 'openai', 'gpt', 5, ?)",
            [yesterday],
        )?;
        c.execute(
            "INSERT INTO cost_events (stage_run_id, provider, model, cents, ts) VALUES (10, 'openai', 'gpt', 7, ?)",
            [today],
        )?;
        Ok(())
    })
    .unwrap();
    let today_total: i64 = db
        .with(|c| {
            Ok(c.query_row(
                "SELECT COALESCE(SUM(cents),0) FROM cost_events WHERE ts >= strftime('%s','now','start of day')",
                [],
                |r| r.get(0),
            )?)
        })
        .unwrap();
    assert_eq!(today_total, 7);
}
