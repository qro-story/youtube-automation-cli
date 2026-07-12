//! Crash recovery: stale 'running' rows -> 'failed (orphaned)'.
//!
//! Called once at app startup. Until this finishes, "+ New Run" UI is
//! disabled (Reviewer Concerns #14).

use crate::cancel::{is_process_group_alive, send_sigint_group, send_sigkill_group};
use crate::db::Db;
use anyhow::Result;
use std::thread;
use std::time::Duration;

const ORPHANED_ERROR: &str = "orphaned (app restarted before stdout could be reattached)";
const SIGINT_GRACE_PERIOD: Duration = Duration::from_millis(250);

trait ProcessControl {
    fn is_process_group_alive(&self, pid: i32) -> bool;
    fn send_sigint_group(&self, pid: i32) -> Result<()>;
    fn wait_after_sigint(&self);
    fn send_sigkill_group(&self, pid: i32) -> Result<()>;
}

struct RealProcessControl;

impl ProcessControl for RealProcessControl {
    fn is_process_group_alive(&self, pid: i32) -> bool {
        is_process_group_alive(pid)
    }

    fn send_sigint_group(&self, pid: i32) -> Result<()> {
        send_sigint_group(pid)
    }

    fn wait_after_sigint(&self) {
        thread::sleep(SIGINT_GRACE_PERIOD);
    }

    fn send_sigkill_group(&self, pid: i32) -> Result<()> {
        send_sigkill_group(pid)
    }
}

pub fn reconcile_on_startup(db: &Db) -> Result<usize> {
    reconcile_on_startup_with_control(db, &RealProcessControl)
}

fn reconcile_on_startup_with_control<C: ProcessControl>(db: &Db, control: &C) -> Result<usize> {
    let rows = db.with(|conn| {
        let mut stmt = conn.prepare("SELECT id, pid FROM stage_runs WHERE status = 'running'")?;
        let rows: Vec<(i64, Option<i64>)> = stmt
            .query_map([], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, Option<i64>>(1)?))
            })?
            .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
        Ok(rows)
    })?;

    let mut orphaned = 0;
    for (id, pid) in rows {
        if let Some(pid) = valid_recovery_pid(pid) {
            shutdown_process_group(control, pid);
        }

        let changed = db.with(|conn| {
            Ok(conn.execute(
                "UPDATE stage_runs
                    SET status = 'failed',
                        ended_at = strftime('%s','now'),
                        partial = 1,
                        error_message = ?1
                  WHERE id = ?2
                    AND status = 'running'",
                rusqlite::params![ORPHANED_ERROR, id],
            )?)
        })?;
        orphaned += changed;
    }

    Ok(orphaned)
}

fn valid_recovery_pid(pid: Option<i64>) -> Option<i32> {
    let pid = i32::try_from(pid?).ok()?;
    (pid > 1).then_some(pid)
}

fn shutdown_process_group<C: ProcessControl>(control: &C, pid: i32) {
    if !control.is_process_group_alive(pid) {
        return;
    }

    if let Err(e) = control.send_sigint_group(pid) {
        eprintln!("[recovery] SIGINT failed for pid {}: {:?}", pid, e);
    }
    control.wait_after_sigint();

    if control.is_process_group_alive(pid) {
        if let Err(e) = control.send_sigkill_group(pid) {
            eprintln!("[recovery] SIGKILL failed for pid {}: {:?}", pid, e);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use anyhow::Result;
    use std::cell::RefCell;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_db(test_name: &str) -> Db {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let mut path = std::env::temp_dir();
        path.push(format!(
            "youtube_automation_{}_{}_{}.db",
            test_name,
            std::process::id(),
            nanos
        ));
        Db::open(&path).unwrap()
    }

    struct FakeProcessControl {
        alive_checks: RefCell<Vec<i32>>,
        alive_results: RefCell<Vec<bool>>,
        sigints: RefCell<Vec<i32>>,
        sigkills: RefCell<Vec<i32>>,
        waits: RefCell<usize>,
    }

    impl FakeProcessControl {
        fn new(alive_results: impl IntoIterator<Item = bool>) -> Self {
            Self {
                alive_checks: RefCell::new(Vec::new()),
                alive_results: RefCell::new(alive_results.into_iter().collect()),
                sigints: RefCell::new(Vec::new()),
                sigkills: RefCell::new(Vec::new()),
                waits: RefCell::new(0),
            }
        }
    }

    impl ProcessControl for FakeProcessControl {
        fn is_process_group_alive(&self, pid: i32) -> bool {
            self.alive_checks.borrow_mut().push(pid);
            self.alive_results.borrow_mut().remove(0)
        }

        fn send_sigint_group(&self, pid: i32) -> Result<()> {
            self.sigints.borrow_mut().push(pid);
            Ok(())
        }

        fn wait_after_sigint(&self) {
            *self.waits.borrow_mut() += 1;
        }

        fn send_sigkill_group(&self, pid: i32) -> Result<()> {
            self.sigkills.borrow_mut().push(pid);
            Ok(())
        }
    }

    #[test]
    fn startup_orphans_all_running_rows_and_shutdowns_alive_process_groups() {
        let db = temp_db("recovery_orphans");
        db.with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, keyword, status, started_at)
                 VALUES (1, 'keyword', 'running', 100)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, pid, started_at)
                 VALUES (10, 1, 'scraper', 1, 'running', 0, 4242, 101)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, pid, started_at)
                 VALUES (11, 1, 'scriptwriter', 2, 'running', 0, NULL, 102)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, pid, started_at)
                 VALUES (12, 1, 'imager', 3, 'completed', 0, 5151, 103)",
                [],
            )?;
            conn.execute(
                "INSERT INTO stage_runs
                    (id, run_id, stage, stage_order, status, partial, pid, started_at)
                 VALUES (13, 1, 'thumbnailer', 4, 'running', 0, 0, 104)",
                [],
            )?;
            Ok(())
        })
        .unwrap();
        let control = FakeProcessControl::new([true, true]);

        let orphaned = reconcile_on_startup_with_control(&db, &control).unwrap();

        assert_eq!(orphaned, 3);
        assert_eq!(control.alive_checks.borrow().as_slice(), &[4242, 4242]);
        assert_eq!(control.sigints.borrow().as_slice(), &[4242]);
        assert_eq!(*control.waits.borrow(), 1);
        assert_eq!(control.sigkills.borrow().as_slice(), &[4242]);

        let rows: Vec<(i64, String, i64, Option<String>)> = db
            .with(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT id, status, partial, error_message
                       FROM stage_runs ORDER BY id",
                )?;
                let rows = stmt
                    .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
                    .collect::<std::result::Result<Vec<_>, rusqlite::Error>>()?;
                Ok(rows)
            })
            .unwrap();

        assert_eq!(
            rows,
            vec![
                (
                    10,
                    "failed".to_string(),
                    1,
                    Some("orphaned (app restarted before stdout could be reattached)".to_string())
                ),
                (
                    11,
                    "failed".to_string(),
                    1,
                    Some("orphaned (app restarted before stdout could be reattached)".to_string())
                ),
                (12, "completed".to_string(), 0, None),
                (
                    13,
                    "failed".to_string(),
                    1,
                    Some("orphaned (app restarted before stdout could be reattached)".to_string())
                ),
            ]
        );
    }

    #[test]
    fn shutdown_skips_sigkill_when_group_exits_after_sigint_delay() {
        let control = FakeProcessControl::new([true, false]);

        shutdown_process_group(&control, 4242);

        assert_eq!(control.alive_checks.borrow().as_slice(), &[4242, 4242]);
        assert_eq!(control.sigints.borrow().as_slice(), &[4242]);
        assert_eq!(*control.waits.borrow(), 1);
        assert!(control.sigkills.borrow().is_empty());
    }
}
