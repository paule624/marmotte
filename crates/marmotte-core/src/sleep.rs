use crate::clean::{CleanMode, clean};
use crate::projects::Project;
use crate::rules::Rules;
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

/// A command that brings part of a project back, and where to run it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WakeCommand {
    pub cwd: PathBuf,
    pub run: String,
}

/// What Marmotte remembers about a sleeping project.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SleepRecord {
    pub project: PathBuf,
    pub name: String,
    pub ecosystems: Vec<String>,
    /// Seconds since the epoch.
    pub slept_at: u64,
    pub freed_bytes: u64,
    pub removed: Vec<PathBuf>,
    pub wake: Vec<WakeCommand>,
}

/// The list of sleeping projects, kept in one TOML file in the app's data folder (never inside
/// the projects, so nothing ends up in their git history).
#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Burrow {
    #[serde(skip)]
    path: PathBuf,
    #[serde(default, rename = "sleeping")]
    pub records: Vec<SleepRecord>,
}

impl Burrow {
    pub fn load(path: &Path) -> Self {
        let mut d: Burrow = std::fs::read_to_string(path)
            .ok()
            .and_then(|s| toml::from_str(&s).ok())
            .unwrap_or_default();
        d.path = path.to_path_buf();
        d
    }

    pub fn save(&self) -> Result<(), String> {
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let s = toml::to_string_pretty(self).map_err(|e| e.to_string())?;
        std::fs::write(&self.path, s).map_err(|e| e.to_string())
    }

    pub fn get(&self, project: &Path) -> Option<&SleepRecord> {
        self.records.iter().find(|r| r.project == project)
    }

    pub fn forget(&mut self, project: &Path) {
        self.records.retain(|r| r.project != project);
    }
}

/// The commands that will bring `project` back, deduplicated (a pnpm monorepo gets one
/// `pnpm install` at its root, not one per package).
pub fn wake_plan(rules: &Rules, project: &Project) -> Vec<WakeCommand> {
    let mut plan: Vec<WakeCommand> = Vec::new();
    for f in &project.findings {
        let Some(rule) = rules.projects.iter().find(|r| r.id == f.rule_id) else {
            continue;
        };
        let step = rule.wake.iter().find_map(|step| match &step.if_file {
            None => Some(WakeCommand {
                cwd: f.project.clone(),
                run: step.run.clone(),
            }),
            Some(file) => find_up(&f.project, &project.root, file).map(|cwd| WakeCommand {
                cwd,
                run: step.run.clone(),
            }),
        });
        if let Some(cmd) = step
            && !plan.contains(&cmd)
        {
            plan.push(cmd);
        }
    }
    plan
}

/// Put a project to sleep: remove its Leftovers and remember how to bring them back.
pub fn sleep(
    rules: &Rules,
    burrow: &mut Burrow,
    project: &Project,
    mode: CleanMode,
) -> Result<SleepRecord, String> {
    let plan = wake_plan(rules, project);
    let paths: Vec<PathBuf> = project.findings.iter().map(|f| f.path.clone()).collect();
    let outcomes = clean(rules, &paths, mode);
    let removed: Vec<PathBuf> = outcomes
        .iter()
        .filter(|o| o.ok)
        .map(|o| o.path.clone())
        .collect();
    if removed.is_empty() {
        let why: Vec<String> = outcomes.into_iter().filter_map(|o| o.error).collect();
        return Err(why.join("\n"));
    }
    let freed_bytes: u64 = project
        .findings
        .iter()
        .filter(|f| removed.contains(&f.path))
        .map(|f| f.size_bytes)
        .sum();

    // A project slept twice keeps the commands of both naps.
    let mut wake = burrow
        .get(&project.root)
        .map(|r| r.wake.clone())
        .unwrap_or_default();
    for c in plan {
        if !wake.contains(&c) {
            wake.push(c);
        }
    }
    let previous = burrow
        .get(&project.root)
        .map(|r| r.freed_bytes)
        .unwrap_or(0);
    let record = SleepRecord {
        project: project.root.clone(),
        name: project.name.clone(),
        ecosystems: project.ecosystems.clone(),
        slept_at: now(),
        freed_bytes: previous + freed_bytes,
        removed,
        wake,
    };
    burrow.forget(&project.root);
    burrow.records.push(record.clone());
    burrow.save()?;
    Ok(record)
}

/// Wake a project up: run its commands one by one, streaming their output to `on_line`.
/// Stops at the first failing command. The project leaves the Burrow only if all succeed.
pub fn wake(
    burrow: &mut Burrow,
    project: &Path,
    mut on_line: impl FnMut(&str),
) -> Result<(), String> {
    let record = burrow
        .get(project)
        .cloned()
        .ok_or("this project is not asleep")?;
    for cmd in &record.wake {
        on_line(&format!("$ {}  ({})", cmd.run, cmd.cwd.display()));
        run(cmd, &mut on_line)?;
    }
    if record.wake.is_empty() {
        on_line("Nothing to run: everything rebuilds on the next build.");
    }
    burrow.forget(project);
    burrow.save()
}

fn run(cmd: &WakeCommand, on_line: &mut impl FnMut(&str)) -> Result<(), String> {
    // A login shell, so that a GUI app finds the same PATH as your terminal (nvm, Homebrew…).
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
    let mut child = Command::new(&shell)
        .arg("-lc")
        .arg(format!("{} 2>&1", cmd.run))
        .current_dir(&cmd.cwd)
        .stdout(Stdio::piped())
        .stdin(Stdio::null())
        .spawn()
        .map_err(|e| format!("could not start {shell}: {e}"))?;
    if let Some(out) = child.stdout.take() {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            on_line(&line);
        }
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("`{}` failed ({status})", cmd.run))
    }
}

/// The first folder from `start` up to `stop` (included) that contains `file`.
fn find_up(start: &Path, stop: &Path, file: &str) -> Option<PathBuf> {
    let mut cur = Some(start);
    while let Some(d) = cur {
        if d.join(file).exists() {
            return Some(d.to_path_buf());
        }
        if d == stop {
            break;
        }
        cur = d.parent();
    }
    None
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
