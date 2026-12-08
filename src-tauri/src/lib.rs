//! The few things the TypeScript engine (src/core) cannot do from a web view: list and size
//! folders fast, move them to the Trash, and run commands in a login shell.
//! No Marmotte logic lives here: every rule and every safety check is in src/core.

use rayon::prelude::*;
use serde::Serialize;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::UNIX_EPOCH;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Info {
    os: &'static str,
    home: PathBuf,
    data_dir: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Dir,
    File,
    Symlink,
}

#[derive(Serialize)]
struct Entry {
    name: String,
    kind: Kind,
}

#[derive(Serialize)]
struct Stat {
    kind: Kind,
    mtime: u64,
}

#[derive(Serialize)]
struct RunResult {
    ok: bool,
    output: String,
}

fn kind(t: std::fs::FileType) -> Kind {
    if t.is_symlink() {
        Kind::Symlink
    } else if t.is_dir() {
        Kind::Dir
    } else {
        Kind::File
    }
}

#[tauri::command]
fn sys_info(app: AppHandle) -> Result<Info, String> {
    #[cfg(target_os = "android")]
    let home = PathBuf::from("/storage/emulated/0");
    #[cfg(not(target_os = "android"))]
    let home = dirs::home_dir().ok_or("no home folder")?;
    Ok(Info {
        os: std::env::consts::OS,
        home,
        data_dir: app.path().app_data_dir().map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
async fn sys_list(dirs: Vec<PathBuf>) -> Vec<Option<Vec<Entry>>> {
    blocking(move || {
        dirs.par_iter()
            .map(|d| {
                let rd = std::fs::read_dir(d).ok()?;
                Some(
                    rd.flatten()
                        .filter_map(|e| {
                            Some(Entry {
                                kind: kind(e.file_type().ok()?),
                                name: e.file_name().to_string_lossy().into_owned(),
                            })
                        })
                        .collect(),
                )
            })
            .collect()
    })
    .await
}

#[tauri::command]
async fn sys_stat(paths: Vec<PathBuf>) -> Vec<Option<Stat>> {
    blocking(move || {
        paths
            .par_iter()
            .map(|p| {
                let m = std::fs::symlink_metadata(p).ok()?;
                let mtime = m
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                Some(Stat {
                    kind: kind(m.file_type()),
                    mtime,
                })
            })
            .collect()
    })
    .await
}

#[tauri::command]
fn sys_read_text(path: PathBuf) -> Option<String> {
    std::fs::read_to_string(path).ok()
}

#[tauri::command]
fn sys_write_text(path: PathBuf, text: String) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(path, text).map_err(|e| e.to_string())
}

#[tauri::command]
fn sys_rename(from: PathBuf, to: PathBuf) -> Result<(), String> {
    std::fs::rename(from, to).map_err(|e| e.to_string())
}

/// Bytes a folder really takes on disk (allocated blocks on Unix), without following symlinks.
fn dir_size(path: &Path) -> u64 {
    let files: Vec<_> = WalkDir::new(path)
        .follow_links(false)
        .into_iter()
        .flatten()
        .filter(|e| !e.file_type().is_dir())
        .collect();
    files
        .par_iter()
        .filter_map(|e| e.metadata().ok())
        .map(|m| on_disk(&m))
        .sum()
}

#[cfg(unix)]
fn on_disk(m: &std::fs::Metadata) -> u64 {
    use std::os::unix::fs::MetadataExt;
    m.blocks() * 512
}

#[cfg(not(unix))]
fn on_disk(m: &std::fs::Metadata) -> u64 {
    m.len()
}

#[tauri::command]
async fn sys_dir_size(dirs: Vec<PathBuf>) -> Vec<u64> {
    blocking(move || dirs.par_iter().map(|d| dir_size(d)).collect()).await
}

#[tauri::command]
async fn sys_remove(path: PathBuf, permanent: bool) -> Result<(), String> {
    blocking(move || {
        if permanent || cfg!(target_os = "android") {
            return std::fs::remove_dir_all(&path).map_err(|e| e.to_string());
        }
        #[cfg(not(target_os = "android"))]
        return trash::delete(&path).map_err(|e| e.to_string());
        #[cfg(target_os = "android")]
        unreachable!()
    })
    .await
}

/// Run `cmd` in a login shell, so a GUI app finds the same PATH as a terminal (nvm, Homebrew,
/// Docker Desktop…). With `stream`, stdout and stderr go line by line to `on_line`.
#[tauri::command]
async fn sys_run(
    cmd: String,
    cwd: Option<PathBuf>,
    stream: bool,
    on_line: Channel<String>,
) -> Result<RunResult, String> {
    blocking(move || {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
        let full = if stream { format!("{cmd} 2>&1") } else { cmd };
        let mut c = Command::new(shell);
        c.arg("-lc")
            .arg(full)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        if let Some(dir) = cwd {
            c.current_dir(dir);
        }
        let mut child = c
            .spawn()
            .map_err(|e| format!("could not start the shell: {e}"))?;
        let mut output = String::new();
        if let Some(out) = child.stdout.take() {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                if stream {
                    let _ = on_line.send(line.clone());
                }
                output.push_str(&line);
                output.push('\n');
            }
        }
        let ok = child.wait().map_err(|e| e.to_string())?.success();
        Ok(RunResult { ok, output })
    })
    .await
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> T {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .expect("a blocking task panicked")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            sys_info,
            sys_list,
            sys_stat,
            sys_read_text,
            sys_write_text,
            sys_rename,
            sys_dir_size,
            sys_remove,
            sys_run
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
