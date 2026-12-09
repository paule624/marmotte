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
    home: String,
    data_dir: String,
}

/// The engine's paths use `/` on every platform; Windows accepts them too.
fn posix(p: PathBuf) -> String {
    let s = p.to_string_lossy().into_owned();
    if cfg!(windows) {
        s.replace('\\', "/")
    } else {
        s
    }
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
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    mtime: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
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
        home: posix(home),
        data_dir: posix(app.path().app_data_dir().map_err(|e| e.to_string())?),
    })
}

/// The entries of each folder. With `details`, also their size, mtime and identity (one more
/// stat per entry, so only the duplicate finder asks for it).
#[tauri::command]
async fn sys_list(dirs: Vec<PathBuf>, details: Option<bool>) -> Vec<Option<Vec<Entry>>> {
    let details = details.unwrap_or(false);
    blocking(move || {
        dirs.par_iter()
            .map(|d| {
                let rd = std::fs::read_dir(d).ok()?;
                Some(
                    rd.flatten()
                        .filter_map(|e| {
                            let mut entry = Entry {
                                kind: kind(e.file_type().ok()?),
                                name: e.file_name().to_string_lossy().into_owned(),
                                size: None,
                                mtime: None,
                                id: None,
                            };
                            if details && let Ok(m) = e.metadata() {
                                entry.size = Some(m.len());
                                entry.mtime = Some(secs(&m));
                                entry.id = identity(&m);
                            }
                            Some(entry)
                        })
                        .collect(),
                )
            })
            .collect()
    })
    .await
}

fn secs(m: &std::fs::Metadata) -> u64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Two paths with the same identity are the same file (hard links): no space to gain.
#[cfg(unix)]
fn identity(m: &std::fs::Metadata) -> Option<String> {
    use std::os::unix::fs::MetadataExt;
    Some(format!("{}:{}", m.dev(), m.ino()))
}

#[cfg(not(unix))]
fn identity(_: &std::fs::Metadata) -> Option<String> {
    None
}

/// BLAKE3 of each file, or of its first `first_bytes` bytes.
#[tauri::command]
async fn sys_hash(files: Vec<PathBuf>, first_bytes: Option<u64>) -> Vec<Option<String>> {
    blocking(move || {
        files
            .par_iter()
            .map(|f| {
                let file = std::fs::File::open(f).ok()?;
                let mut hasher = blake3::Hasher::new();
                match first_bytes {
                    Some(n) => {
                        let mut buf = Vec::new();
                        std::io::Read::read_to_end(&mut std::io::Read::take(file, n), &mut buf)
                            .ok()?;
                        hasher.update(&buf);
                    }
                    None => {
                        std::io::copy(&mut std::io::BufReader::new(file), &mut hasher).ok()?;
                    }
                }
                Some(hasher.finalize().to_hex().to_string())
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
                Some(Stat {
                    kind: kind(m.file_type()),
                    mtime: secs(&m),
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

/// Delete for good, or move to the Trash and return the ticket to put it back (see `trashcan`).
#[tauri::command]
async fn sys_remove(
    path: PathBuf,
    permanent: bool,
    label: Option<String>,
) -> Result<Option<String>, String> {
    blocking(move || {
        if permanent || cfg!(target_os = "android") {
            let is_dir = std::fs::symlink_metadata(&path)
                .map_err(|e| e.to_string())?
                .is_dir();
            return if is_dir {
                std::fs::remove_dir_all(&path)
            } else {
                std::fs::remove_file(&path)
            }
            .map(|_| None)
            .map_err(|e| e.to_string());
        }
        trashcan::trash(&path, label.as_deref())
    })
    .await
}

/// Delete for good, from the Trash, a folder `sys_remove` moved there.
#[tauri::command]
async fn sys_purge(ticket: String) -> Result<(), String> {
    blocking(move || trashcan::purge(&ticket)).await
}

/// Put back a folder `sys_remove` moved to the Trash.
#[tauri::command]
async fn sys_restore(ticket: String, to: PathBuf) -> Result<(), String> {
    blocking(move || trashcan::restore(&ticket, &to)).await
}

/// The command that runs `cmd`. On Unix, a login shell, so a GUI app finds the same PATH as a
/// terminal (nvm, Homebrew, Docker Desktop…). With `merge`, stderr joins stdout.
#[cfg(not(windows))]
fn shell(cmd: String, merge: bool) -> Command {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
    let mut c = Command::new(shell);
    c.arg("-lc")
        .arg(if merge { format!("{cmd} 2>&1") } else { cmd });
    c
}

/// On Windows, PowerShell: it quotes like a Unix shell ('…'), unlike cmd. A GUI app already
/// gets the user's PATH there. No console window pops up, scripts like pnpm.ps1 are allowed,
/// and the output is UTF-8.
#[cfg(windows)]
fn shell(cmd: String, merge: bool) -> Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut c = Command::new("powershell.exe");
    let body = if merge {
        format!("& {{ {cmd} }} 2>&1 | ForEach-Object {{ \"$_\" }}")
    } else {
        cmd
    };
    c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command"])
        .arg(format!(
            "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; {body}; if ($LASTEXITCODE) {{ exit $LASTEXITCODE }} elseif (-not $?) {{ exit 1 }}"
        ))
        .creation_flags(CREATE_NO_WINDOW);
    c
}

/// Run `cmd` (see `shell`) in `cwd`. With `stream`, stdout and stderr go line by line to
/// `on_line`.
#[tauri::command]
async fn sys_run(
    cmd: String,
    cwd: Option<PathBuf>,
    stream: bool,
    on_line: Channel<String>,
) -> Result<RunResult, String> {
    blocking(move || {
        let mut c = shell(cmd, stream);
        c.stdin(Stdio::null())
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

#[cfg(desktop)]
mod trashcan;
mod tray;

/// The tray menu, built by the frontend (it knows the projects and the app's language).
/// Does nothing where there is no tray (Android).
#[cfg(desktop)]
#[tauri::command]
fn set_tray_menu(
    app: tauri::AppHandle,
    entries: Vec<tray::Entry>,
    tooltip: String,
) -> Result<(), String> {
    tray::set_menu(&app, &entries, &tooltip).map_err(|e| e.to_string())
}

#[cfg(not(desktop))]
#[tauri::command]
fn set_tray_menu() {}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init());
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            tray::create(app.handle())?;
            Ok(())
        })
        .on_window_event(tray::on_window_event);
    builder
        .invoke_handler(tauri::generate_handler![
            sys_info,
            sys_list,
            sys_stat,
            sys_read_text,
            sys_write_text,
            sys_rename,
            sys_dir_size,
            sys_hash,
            sys_remove,
            sys_restore,
            sys_purge,
            sys_run,
            set_tray_menu
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // macOS: clicking the Dock icon brings the hidden window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                tray::show(app);
            }
            let _ = (app, event);
        });
}
