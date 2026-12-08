use crate::rules::Rules;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CleanMode {
    /// Move to the system trash (default; not available on Android).
    Trash,
    /// Delete for good.
    Delete,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanOutcome {
    pub path: PathBuf,
    pub ok: bool,
    pub error: Option<String>,
}

/// Remove the given folders. Each one is checked again first: it must still be a folder that a
/// Recette recognises (project Dépouille or known cache). Anything else is refused, so a bug in
/// the UI can never turn Marmotte into `rm -rf` on an arbitrary path.
pub fn clean(rules: &Rules, paths: &[PathBuf], mode: CleanMode) -> Vec<CleanOutcome> {
    paths
        .iter()
        .map(|p| match check(rules, p).and_then(|_| remove(p, mode)) {
            Ok(()) => CleanOutcome {
                path: p.clone(),
                ok: true,
                error: None,
            },
            Err(e) => CleanOutcome {
                path: p.clone(),
                ok: false,
                error: Some(e),
            },
        })
        .collect()
}

fn check(rules: &Rules, p: &Path) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(p).map_err(|e| e.to_string())?;
    if !meta.is_dir() {
        return Err("n'est pas un dossier (ou est un lien symbolique)".into());
    }
    let known_cache = rules
        .caches_for_this_os()
        .iter()
        .any(|(_, paths)| paths.iter().any(|c| c == p));
    if known_cache || rules.match_project_dir(p).is_some() {
        Ok(())
    } else {
        Err("aucune recette ne reconnaît ce dossier".into())
    }
}

fn remove(p: &Path, mode: CleanMode) -> Result<(), String> {
    match mode {
        #[cfg(not(target_os = "android"))]
        CleanMode::Trash => trash::delete(p).map_err(|e| e.to_string()),
        #[cfg(target_os = "android")]
        CleanMode::Trash => {
            Err("pas de corbeille sur Android : choisir la suppression définitive".into())
        }
        CleanMode::Delete => std::fs::remove_dir_all(p).map_err(|e| e.to_string()),
    }
}
