//! Move folders to the Trash and remember where they landed, so a sleep can be undone by putting
//! them back. What we remember (the "ticket") depends on the system: on macOS the folder's path
//! inside the Trash, elsewhere the id of the Trash entry.

use std::path::Path;

/// Move `path` to the Trash. Returns the ticket to put it back, when the system tells us.
#[cfg(target_os = "macos")]
pub fn trash(path: &Path) -> Result<Option<String>, String> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let mut landed = None;
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, Some(&mut landed))
        .map_err(|e| e.localizedDescription().to_string())?;
    Ok(landed.and_then(|u| u.path()).map(|p| p.to_string()))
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

#[cfg(any(target_os = "linux", target_os = "windows", target_os = "freebsd"))]
pub fn trash(path: &Path) -> Result<Option<String>, String> {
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

#[cfg(not(any(
    target_os = "macos",
    target_os = "linux",
    target_os = "windows",
    target_os = "freebsd"
)))]
pub fn trash(path: &Path) -> Result<Option<String>, String> {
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
