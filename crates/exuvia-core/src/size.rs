use rayon::prelude::*;
use std::path::Path;
use walkdir::WalkDir;

/// Bytes a folder really takes on disk (allocated blocks on Unix), without following symlinks.
pub fn dir_size(path: &Path) -> u64 {
    let entries: Vec<_> = WalkDir::new(path)
        .follow_links(false)
        .into_iter()
        .flatten()
        .filter(|e| !e.file_type().is_dir())
        .collect();
    entries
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
