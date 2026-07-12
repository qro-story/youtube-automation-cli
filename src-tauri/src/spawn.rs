//! Spawn stage CLI as its own process group via setsid.
//!
//! tauri-plugin-shell does not expose pre_exec, so we drop down to
//! tokio::process::Command. The child's pid == pgid after setsid, so a
//! single column tracks both.

use anyhow::{Context, Result};
use std::path::PathBuf;
use std::process::Stdio;
use tokio::process::{Child, ChildStderr, ChildStdout, Command};

pub struct SpawnResult {
    pub child: Child,
    pub pid: i32,
    pub stdout: ChildStdout,
    pub stderr: ChildStderr,
}

pub fn spawn_stage(
    program: &str,
    args: &[&str],
    env: Vec<(String, String)>,
) -> Result<SpawnResult> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    cmd.current_dir(repo_root_from_current()?);
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    cmd.kill_on_drop(false);

    for (k, v) in env {
        cmd.env(k, v);
    }

    // Make this child the leader of a new session/process group.
    // pid_t == pgid afterward, so kill(-pid, SIGINT) reaches the whole group
    // including ffmpeg/npx descendants spawned by Stage 6.
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() == -1 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }

    let mut child = cmd.spawn().context("failed to spawn stage subprocess")?;
    let pid = child.id().context("child has no pid")? as i32;
    let stdout = child.stdout.take().context("stdout pipe missing")?;
    let stderr = child.stderr.take().context("stderr pipe missing")?;

    Ok(SpawnResult {
        child,
        pid,
        stdout,
        stderr,
    })
}

fn repo_root_from_current() -> Result<PathBuf> {
    let current = std::env::current_dir()?;
    for dir in current.ancestors() {
        if dir.join("pyproject.toml").exists() && dir.join("src-tauri").exists() {
            return Ok(dir.to_path_buf());
        }
    }
    Ok(current)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::AsyncReadExt;

    #[tokio::test]
    async fn spawn_stage_uses_repo_root_as_cwd() {
        let expected = repo_root_from_current().unwrap();
        let SpawnResult {
            mut child,
            stdout,
            stderr: _,
            pid: _,
        } = spawn_stage("pwd", &[], Vec::new()).unwrap();

        let mut stdout = stdout;
        let mut actual = String::new();
        stdout.read_to_string(&mut actual).await.unwrap();
        let status = child.wait().await.unwrap();

        assert!(status.success());
        assert_eq!(PathBuf::from(actual.trim()), expected);
    }
}
