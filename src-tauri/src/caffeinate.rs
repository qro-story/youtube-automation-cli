//! Hold `caffeinate -i -s` while at least one active stage exists.
//!
//! Limitation: lid-close on battery still sleeps regardless (Reviewer
//! Concerns #4). AC + lid-open is the supported scenario.

use anyhow::Result;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

pub struct Caffeinate {
    holder: Mutex<Option<Child>>,
    active_count: Mutex<usize>,
}

impl Caffeinate {
    pub fn new() -> Self {
        Self {
            holder: Mutex::new(None),
            active_count: Mutex::new(0),
        }
    }

    /// Call when a stage starts.
    pub fn acquire(&self) -> Result<()> {
        let mut count = self.active_count.lock().unwrap();
        *count += 1;
        if *count == 1 {
            let mut h = self.holder.lock().unwrap();
            if h.is_none() {
                let child = Command::new("caffeinate")
                    .args(["-i", "-s"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()?;
                *h = Some(child);
            }
        }
        Ok(())
    }

    /// Call when a stage finishes (any status).
    pub fn release(&self) -> Result<()> {
        let mut count = self.active_count.lock().unwrap();
        if *count > 0 {
            *count -= 1;
        }
        if *count == 0 {
            let mut h = self.holder.lock().unwrap();
            if let Some(mut child) = h.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        Ok(())
    }
}

impl Default for Caffeinate {
    fn default() -> Self {
        Self::new()
    }
}
