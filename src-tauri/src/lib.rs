//! Tauri shell: exposes marmotte-core to the web UI. No logic lives here.

use marmotte_core::docker::{self, DockerPantryItem};
use marmotte_core::{
    Burrow, CleanMode, CleanOutcome, Finding, Project, Rules, ScanOptions, SleepRecord,
    WakeCommand, attach_docker, clean, group_projects, scan_caches, scan_projects, sleep, wake,
    wake_plan,
};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProjectView {
    #[serde(flatten)]
    project: Project,
    wake: Vec<WakeCommand>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Overview {
    root: PathBuf,
    awake: Vec<ProjectView>,
    sleeping: Vec<SleepRecord>,
    caches: Vec<Finding>,
    docker_pantry: Vec<DockerPantryItem>,
    dirs_visited: u64,
}

fn open_burrow(app: &AppHandle) -> Result<Burrow, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = dir.join("burrow.toml");
    // Before v0.2 the file was called dortoir.toml.
    let old = dir.join("dortoir.toml");
    if !path.exists() && old.exists() {
        std::fs::rename(&old, &path).map_err(|e| e.to_string())?;
    }
    Ok(Burrow::load(&path))
}

fn mode(permanent: bool) -> CleanMode {
    if permanent || cfg!(target_os = "android") {
        CleanMode::Delete
    } else {
        CleanMode::Trash
    }
}

#[tauri::command]
fn default_root() -> Option<String> {
    #[cfg(target_os = "android")]
    let root = Some(PathBuf::from("/storage/emulated/0"));
    #[cfg(not(target_os = "android"))]
    let root = dirs::home_dir();
    root.map(|p| p.to_string_lossy().into_owned())
}

/// Scan `root`: projects that could sleep, projects asleep, and shared caches.
/// Emits `scan-progress` with the number of folders visited.
#[tauri::command]
async fn scan(app: AppHandle, root: String) -> Result<Overview, String> {
    let mut burrow = open_burrow(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let rules = Rules::builtin();
        let root = PathBuf::from(root);
        let report = scan_projects(&rules, &root, &ScanOptions::default(), |n| {
            let _ = app.emit("scan-progress", n);
        });
        let mut projects = group_projects(&report.findings, &root);
        attach_docker(&mut projects);

        // A sleeping project that has its folders back was woken by hand: forget it.
        let before = burrow.records.len();
        burrow
            .records
            .retain(|r| !projects.iter().any(|p| p.root == r.project) && r.project.exists());
        if burrow.records.len() != before {
            burrow.save()?;
        }

        Ok(Overview {
            awake: projects
                .into_iter()
                .map(|p| ProjectView {
                    wake: wake_plan(&rules, &p),
                    project: p,
                })
                .collect(),
            sleeping: burrow.records,
            caches: scan_caches(&rules).findings,
            docker_pantry: docker::pantry(),
            dirs_visited: report.dirs_visited,
            root,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Scan `root` again (never trust the UI with paths to delete), then put that project to sleep.
#[tauri::command]
async fn sleep_project(
    app: AppHandle,
    root: String,
    permanent: bool,
) -> Result<SleepRecord, String> {
    let mut burrow = open_burrow(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let rules = Rules::builtin();
        let root = PathBuf::from(root);
        let report = scan_projects(&rules, &root, &ScanOptions::default(), |_| {});
        let parent = root.parent().unwrap_or(Path::new("/"));
        let mut projects = group_projects(&report.findings, parent);
        attach_docker(&mut projects);
        let project = projects
            .into_iter()
            .find(|p| p.root == root)
            .ok_or("nothing left to put to sleep in this project")?;
        sleep(&rules, &mut burrow, &project, mode(permanent))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Run the project's wake commands. Emits `wake-log` with each output line.
#[tauri::command]
async fn wake_project(app: AppHandle, root: String) -> Result<(), String> {
    let mut burrow = open_burrow(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        wake(&mut burrow, Path::new(&root), |line| {
            let _ = app.emit("wake-log", line.to_string());
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn clean_caches(paths: Vec<String>, permanent: bool) -> Result<Vec<CleanOutcome>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
        clean(&Rules::builtin(), &paths, mode(permanent))
    })
    .await
    .map_err(|e| e.to_string())
}

/// Empty a Docker Pantry item: `build-cache` or `unused-images`.
#[tauri::command]
async fn empty_docker(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || docker::empty_pantry(&id))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            default_root,
            scan,
            sleep_project,
            wake_project,
            clean_caches,
            empty_docker
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
