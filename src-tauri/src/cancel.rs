//! Cooperative cancel: SIGINT to the entire process group.

use anyhow::{bail, Result};
use nix::sys::signal::{kill, Signal};
use nix::unistd::Pid;

fn validate_signal_pid(pid: i32) -> Result<()> {
    if pid <= 1 {
        bail!("invalid process-group pid: {pid}");
    }
    Ok(())
}

fn process_group_target(pid: i32) -> Result<Pid> {
    validate_signal_pid(pid)?;
    Ok(Pid::from_raw(-pid))
}

/// Send SIGINT to the process group led by `pid`.
/// Stage CLI handles signal cleanly: cleanup + DB mark partial=true + exit 1.
pub fn send_sigint_group(pid: i32) -> Result<()> {
    // Negative pid -> the whole process group.
    kill(process_group_target(pid)?, Signal::SIGINT)?;
    Ok(())
}

/// Escalation after timeout: SIGKILL to the process group.
pub fn send_sigkill_group(pid: i32) -> Result<()> {
    kill(process_group_target(pid)?, Signal::SIGKILL)?;
    Ok(())
}

/// Liveness probe used by orphan reconciliation.
pub fn is_alive(pid: i32) -> bool {
    if pid <= 1 {
        return false;
    }
    // signal 0 doesn't deliver, just checks delivery permission + existence.
    kill(Pid::from_raw(pid), None).is_ok()
}

/// Process-group liveness probe used before signalling process groups.
pub fn is_process_group_alive(pid: i32) -> bool {
    let Ok(target) = process_group_target(pid) else {
        return false;
    };
    // signal 0 doesn't deliver, just checks delivery permission + existence.
    kill(target, None).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pid_guard_rejects_dangerous_process_group_values() {
        assert!(validate_signal_pid(-10).is_err());
        assert!(validate_signal_pid(0).is_err());
        assert!(validate_signal_pid(1).is_err());
        assert!(validate_signal_pid(2).is_ok());
    }

    #[test]
    fn is_alive_rejects_dangerous_values() {
        assert!(!is_alive(-10));
        assert!(!is_alive(0));
        assert!(!is_alive(1));
    }

    #[test]
    fn process_group_target_uses_negative_pid_after_validation() {
        assert_eq!(process_group_target(42).unwrap().as_raw(), -42);
        assert!(process_group_target(1).is_err());
    }
}
