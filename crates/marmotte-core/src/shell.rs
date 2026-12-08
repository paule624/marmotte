use std::path::Path;
use std::process::{Command, Stdio};

/// Run `cmd` in a login shell, so that a GUI app finds the same PATH as your terminal
/// (nvm, Homebrew, Docker Desktop…). Returns stdout if the command succeeded.
pub fn output(cmd: &str, cwd: Option<&Path>) -> Option<String> {
    let mut c = login_shell(cmd);
    if let Some(dir) = cwd {
        c.current_dir(dir);
    }
    let out = c.stdin(Stdio::null()).stderr(Stdio::null()).output().ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn login_shell(cmd: &str) -> Command {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
    let mut c = Command::new(shell);
    c.arg("-lc").arg(cmd);
    c
}
