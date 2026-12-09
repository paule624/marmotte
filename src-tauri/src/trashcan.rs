//! Move folders to the Trash and remember where they landed, so a sleep can be undone by putting
//! them back. What we remember (the "ticket") depends on the system: on macOS the folder's path
//! inside the Trash, elsewhere the id of the Trash entry.

use std::path::Path;

/// Move `path` to the Trash. Returns the ticket to put it back, when the system tells us.
///
/// On macOS the item is first renamed to `label` ("my-app · apps › web › .next"): in the Trash,
/// a bare `node_modules` says nothing, and Finder hides names starting with a dot (`.next`,
/// `.venv`), so they would look gone. `restore` puts the original name back.
#[cfg(target_os = "macos")]
pub fn trash(path: &Path, label: Option<&str>) -> Result<Option<String>, String> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let labelled = label.and_then(|l| labelled(path, l));
    let target = match &labelled {
        Some(l) if std::fs::rename(path, l).is_ok() => l.as_path(),
        _ => path,
    };
    let url = NSURL::fileURLWithPath(&NSString::from_str(&target.to_string_lossy()));
    let mut landed = None;
    if let Err(e) = NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, Some(&mut landed))
    {
        if target != path {
            let _ = std::fs::rename(target, path);
        }
        return Err(e.localizedDescription().to_string());
    }
    Ok(landed.and_then(|u| u.path()).map(|p| p.to_string()))
}

/// `path` renamed to `label` in the same folder, or None if the label is unusable or taken.
#[cfg(target_os = "macos")]
fn labelled(path: &Path, label: &str) -> Option<std::path::PathBuf> {
    if label.is_empty() || label.contains('/') || label.starts_with('.') {
        return None;
    }
    let l = path.parent()?.join(label);
    (!l.exists()).then_some(l)
}

/// Put a folder back where it was. Refuses if something already sits there.
#[cfg(target_os = "macos")]
pub fn restore(ticket: &str, to: &Path) -> Result<(), String> {
    if to.exists() {
        return Err(format!("{} already exists", to.display()));
    }
    let from = Path::new(ticket);
    if !from.exists() {
        return Err("no longer in the Trash".into());
    }
    std::fs::rename(from, to).map_err(|e| e.to_string())
}

/// Delete for good what `trash` put in the Trash. Already gone (Trash emptied) is not an error.
#[cfg(target_os = "macos")]
pub fn purge(ticket: &str) -> Result<(), String> {
    let p = Path::new(ticket);
    // Only ever delete inside a Trash: a damaged ticket must not become `rm -rf` elsewhere.
    let in_trash = p
        .parent()
        .and_then(|d| d.file_name())
        .is_some_and(|n| n == ".Trash")
        || p.ancestors()
            .any(|a| a.file_name().is_some_and(|n| n == ".Trashes"));
    if !in_trash {
        return Err(format!("{ticket} is not in the Trash"));
    }
    match std::fs::symlink_metadata(p) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
        Ok(m) if m.is_dir() => std::fs::remove_dir_all(p).map_err(|e| e.to_string()),
        Ok(_) => std::fs::remove_file(p).map_err(|e| e.to_string()),
    }
}

#[cfg(any(target_os = "linux", target_os = "windows", target_os = "freebsd"))]
pub fn trash(path: &Path, _label: Option<&str>) -> Result<Option<String>, String> {
    trash::delete(path).map_err(|e| e.to_string())?;
    // The Trash entry for this path, the most recent one if it was trashed before.
    let item = trash::os_limited::list()
        .map_err(|e| e.to_string())?
        .into_iter()
        .filter(|i| i.original_path() == path)
        .max_by_key(|i| i.time_deleted);
    Ok(item.map(|i| i.id.to_string_lossy().into_owned()))
}

#[cfg(any(target_os = "linux", target_os = "windows", target_os = "freebsd"))]
pub fn restore(ticket: &str, to: &Path) -> Result<(), String> {
    if to.exists() {
        return Err(format!("{} already exists", to.display()));
    }
    let item = trash::os_limited::list()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|i| i.id.to_string_lossy() == ticket)
        .ok_or("no longer in the Trash")?;
    trash::os_limited::restore_all([item]).map_err(|e| e.to_string())
}

#[cfg(any(target_os = "linux", target_os = "windows", target_os = "freebsd"))]
pub fn purge(ticket: &str) -> Result<(), String> {
    let item = trash::os_limited::list()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|i| i.id.to_string_lossy() == ticket);
    match item {
        Some(i) => trash::os_limited::purge_all([i]).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[cfg(not(any(
    target_os = "macos",
    target_os = "linux",
    target_os = "windows",
    target_os = "freebsd"
)))]
pub fn trash(path: &Path, _label: Option<&str>) -> Result<Option<String>, String> {
    let _ = path;
    Err("no Trash on this system".into())
}

#[cfg(not(any(
    target_os = "macos",
    target_os = "linux",
    target_os = "windows",
    target_os = "freebsd"
)))]
pub fn restore(ticket: &str, to: &Path) -> Result<(), String> {
    let _ = (ticket, to);
    Err("no Trash on this system".into())
}

#[cfg(not(any(
    target_os = "macos",
    target_os = "linux",
    target_os = "windows",
    target_os = "freebsd"
)))]
pub fn purge(ticket: &str) -> Result<(), String> {
    let _ = ticket;
    Ok(())
}
