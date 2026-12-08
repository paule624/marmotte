use crate::docker::{self, DockerFootprint};
use crate::scan::{Finding, FindingKind, mtime};
use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// A project that holds Leftovers: a git repository, or else the folder right above them.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub root: PathBuf,
    pub name: String,
    pub is_git: bool,
    /// For a git worktree (`.git` is a file), the name of the repository it belongs to.
    pub worktree_of: Option<String>,
    /// Last commit or checkout if it is a git repository, else the folder's own date.
    /// Seconds since the epoch.
    pub last_activity: Option<u64>,
    pub ecosystems: Vec<String>,
    pub findings: Vec<Finding>,
    /// Docker images built for this project, if it has a compose file.
    pub docker: Option<DockerFootprint>,
    /// Leftovers plus Docker images.
    pub total_bytes: u64,
}

/// Group project Leftovers by project, biggest sleeper first (inactive the longest × heaviest is
/// left to the UI; here: most bytes first). Cache findings are left out.
pub fn group_projects(findings: &[Finding], scan_root: &Path) -> Vec<Project> {
    let mut by_root: BTreeMap<PathBuf, Vec<Finding>> = BTreeMap::new();
    for f in findings.iter().filter(|f| f.kind == FindingKind::Project) {
        by_root
            .entry(project_root(&f.project, scan_root))
            .or_default()
            .push(f.clone());
    }
    let mut projects: Vec<Project> = by_root
        .into_iter()
        .map(|(root, findings)| {
            let is_git = root.join(".git").exists();
            let mut ecosystems: Vec<String> =
                findings.iter().map(|f| f.ecosystem.clone()).collect();
            ecosystems.sort();
            ecosystems.dedup();
            Project {
                name: root
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| root.to_string_lossy().into_owned()),
                worktree_of: worktree_of(&root),
                last_activity: last_activity(&root, is_git),
                total_bytes: findings.iter().map(|f| f.size_bytes).sum(),
                is_git,
                docker: None,
                ecosystems,
                findings,
                root,
            }
        })
        .collect();
    projects.sort_by_key(|p| std::cmp::Reverse(p.total_bytes));
    projects
}

/// Ask Docker which images belong to these projects (two `docker` calls in all; nothing happens
/// if Docker is missing or stopped).
pub fn attach_docker(projects: &mut [Project]) {
    let roots: Vec<PathBuf> = projects.iter().map(|p| p.root.clone()).collect();
    let mut found = docker::footprints(&roots);
    for p in projects.iter_mut() {
        if let Some(f) = found.remove(&p.root) {
            p.total_bytes += f.total_bytes;
            if !p.ecosystems.iter().any(|e| e == "Docker") {
                p.ecosystems.push("Docker".into());
            }
            p.docker = Some(f);
        }
    }
    projects.sort_by_key(|p| std::cmp::Reverse(p.total_bytes));
}

/// The nearest folder at or above `dir` (and not above `scan_root`) that is a git repository,
/// or `dir` itself if there is none.
pub fn project_root(dir: &Path, scan_root: &Path) -> PathBuf {
    let mut cur = Some(dir);
    while let Some(d) = cur {
        if d.join(".git").exists() {
            return d.to_path_buf();
        }
        if d == scan_root {
            break;
        }
        cur = d.parent();
    }
    dir.to_path_buf()
}

fn last_activity(root: &Path, is_git: bool) -> Option<u64> {
    if is_git {
        // Moves on every commit, checkout, pull or rebase.
        if let Some(t) = mtime(&root.join(".git/logs/HEAD")) {
            return Some(t);
        }
    }
    mtime(root)
}

/// A worktree's `.git` is a file: `gitdir: /path/to/repo/.git/worktrees/<name>`.
fn worktree_of(root: &Path) -> Option<String> {
    let dotgit = root.join(".git");
    if !dotgit.is_file() {
        return None;
    }
    let text = std::fs::read_to_string(dotgit).ok()?;
    let gitdir = PathBuf::from(text.trim().strip_prefix("gitdir:")?.trim());
    // .../repo/.git/worktrees/<name> -> repo
    let repo = gitdir
        .ancestors()
        .find(|a| a.file_name().is_some_and(|n| n == ".git"))?
        .parent()?;
    Some(repo.file_name()?.to_string_lossy().into_owned())
}
