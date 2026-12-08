use crate::rules::{Rules, Safety};
use crate::size::dir_size;
use rayon::prelude::*;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use walkdir::WalkDir;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FindingKind {
    Project,
    Cache,
}

/// One Dépouille: a folder that can be removed and regenerated.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub path: PathBuf,
    pub kind: FindingKind,
    pub rule_id: String,
    pub rule_name: String,
    pub ecosystem: String,
    pub safety: Safety,
    /// What brings it back, in words: a command, or "rebuilt on the next build".
    pub hint: String,
    /// The folder that holds it (for caches, the cache folder itself).
    pub project: PathBuf,
    pub size_bytes: u64,
    /// Last time the project was touched, in seconds since the epoch.
    pub last_modified: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanReport {
    pub root: PathBuf,
    pub findings: Vec<Finding>,
    pub total_bytes: u64,
    pub dirs_visited: u64,
}

#[derive(Debug, Clone)]
pub struct ScanOptions {
    /// Folder names never entered (besides matched Dépouilles).
    pub skip_dirs: Vec<String>,
    pub max_depth: usize,
}

impl Default for ScanOptions {
    fn default() -> Self {
        Self {
            skip_dirs: [
                ".git", ".hg", ".svn", ".Trash", "Library", ".cache", ".local",
            ]
            .map(String::from)
            .to_vec(),
            max_depth: 12,
        }
    }
}

/// Walk `root` and return every project Dépouille under it. `progress` is called with the
/// number of folders visited so far, every 500 folders.
pub fn scan_projects(
    rules: &Rules,
    root: &Path,
    opts: &ScanOptions,
    mut progress: impl FnMut(u64),
) -> ScanReport {
    let mut matched: Vec<(PathBuf, &crate::rules::ProjectRule)> = Vec::new();
    let mut visited = 0u64;

    let mut it = WalkDir::new(root)
        .follow_links(false)
        .max_depth(opts.max_depth)
        .into_iter();
    while let Some(entry) = it.next() {
        let Ok(entry) = entry else { continue };
        if !entry.file_type().is_dir() {
            continue;
        }
        visited += 1;
        if visited.is_multiple_of(500) {
            progress(visited);
        }
        if entry.depth() > 0 {
            let name = entry.file_name().to_string_lossy();
            if opts.skip_dirs.iter().any(|s| s == name.as_ref()) {
                it.skip_current_dir();
                continue;
            }
        }
        if let Some(rule) = rules.match_project_dir(entry.path()) {
            matched.push((entry.path().to_path_buf(), rule));
            it.skip_current_dir();
        }
    }
    progress(visited);

    let findings: Vec<Finding> = matched
        .par_iter()
        .map(|(path, rule)| {
            let project = path.parent().unwrap_or(path).to_path_buf();
            Finding {
                size_bytes: dir_size(path),
                last_modified: mtime(&project),
                path: path.clone(),
                kind: FindingKind::Project,
                rule_id: rule.id.clone(),
                rule_name: rule.name.clone(),
                ecosystem: rule.ecosystem.clone(),
                safety: rule.safety,
                hint: rule
                    .wake
                    .last()
                    .map(|w| w.run.clone())
                    .unwrap_or_else(|| "Se reconstruit au prochain build".into()),
                project,
            }
        })
        .filter(|f| f.size_bytes > 0)
        .collect();

    report(root.to_path_buf(), findings, visited)
}

/// Size every known global cache that exists on this machine.
pub fn scan_caches(rules: &Rules) -> ScanReport {
    let candidates: Vec<_> = rules
        .caches_for_this_os()
        .into_iter()
        .flat_map(|(rule, paths)| paths.into_iter().map(move |p| (rule, p)))
        .filter(|(_, p)| p.is_dir())
        .collect();

    let findings: Vec<Finding> = candidates
        .par_iter()
        .map(|(rule, path)| Finding {
            size_bytes: dir_size(path),
            last_modified: mtime(path),
            path: path.clone(),
            kind: FindingKind::Cache,
            rule_id: rule.id.clone(),
            rule_name: rule.name.clone(),
            ecosystem: rule.ecosystem.clone(),
            safety: rule.safety,
            hint: rule.regenerate.clone(),
            project: path.clone(),
        })
        .filter(|f| f.size_bytes > 0)
        .collect();

    report(dirs::home_dir().unwrap_or_default(), findings, 0)
}

fn report(root: PathBuf, mut findings: Vec<Finding>, dirs_visited: u64) -> ScanReport {
    findings.sort_by_key(|f| std::cmp::Reverse(f.size_bytes));
    ScanReport {
        root,
        total_bytes: findings.iter().map(|f| f.size_bytes).sum(),
        findings,
        dirs_visited,
    }
}

pub(crate) fn mtime(p: &Path) -> Option<u64> {
    let t = std::fs::metadata(p).ok()?.modified().ok()?;
    Some(t.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs())
}

/// Days since `secs` (seconds since the epoch).
pub fn days_since(secs: u64) -> u64 {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    now.saturating_sub(secs) / 86_400
}
