//! Tauri shell: exposes exuvia-core to the web UI. No logic lives here.

use exuvia_core::{
    CleanMode, CleanOutcome, Rules, ScanOptions, ScanReport, clean, scan_caches, scan_projects,
};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

#[tauri::command]
fn default_root() -> Option<String> {
    #[cfg(target_os = "android")]
    let root = Some(PathBuf::from("/storage/emulated/0"));
    #[cfg(not(target_os = "android"))]
    let root = dirs::home_dir();
    root.map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn rules() -> Rules {
    Rules::builtin()
}

/// Scan `root` for project Dépouilles (and global caches when `include_caches`).
/// Emits `scan-progress` with the number of folders visited.
#[tauri::command]
async fn scan(app: AppHandle, root: String, include_caches: bool) -> Result<ScanReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let rules = Rules::builtin();
        let mut report = scan_projects(
            &rules,
            &PathBuf::from(&root),
            &ScanOptions::default(),
            |n| {
                let _ = app.emit("scan-progress", n);
            },
        );
        if include_caches {
            let caches = scan_caches(&rules);
            report.total_bytes += caches.total_bytes;
            report.findings.extend(caches.findings);
            report
                .findings
                .sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        }
        report
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn clean_paths(paths: Vec<String>, permanent: bool) -> Result<Vec<CleanOutcome>, String> {
    let mode = if permanent || cfg!(target_os = "android") {
        CleanMode::Delete
    } else {
        CleanMode::Trash
    };
    tauri::async_runtime::spawn_blocking(move || {
        let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
        clean(&Rules::builtin(), &paths, mode)
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            default_root,
            rules,
            scan,
            clean_paths
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
