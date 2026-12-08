//! Docker images that belong to a project, through Docker Compose.
//!
//! A project has a Docker footprint when it has a compose file at its root and Docker knows
//! images built for that compose project. Putting the project to sleep runs
//! `docker compose down` (containers and networks; volumes are always kept) and removes those
//! images; waking it runs `docker compose build`.

use crate::shell;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub const COMPOSE_FILES: &[&str] = &[
    "compose.yaml",
    "compose.yml",
    "docker-compose.yml",
    "docker-compose.yaml",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerImage {
    pub id: String,
    pub name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerFootprint {
    /// The compose project name (`name:` in the file, or the folder name, normalised).
    pub compose_project: String,
    /// Where the compose file is: commands run there.
    pub dir: PathBuf,
    pub images: Vec<DockerImage>,
    pub total_bytes: u64,
}

/// The compose file at the root of `dir`, if any.
pub fn compose_file(dir: &Path) -> Option<PathBuf> {
    COMPOSE_FILES
        .iter()
        .map(|f| dir.join(f))
        .find(|p| p.is_file())
}

/// The compose project name for `dir`: a top-level `name:` in the compose file wins, else the
/// folder name, lowercased, keeping only `a-z 0-9 _ -` (what Docker Compose does).
pub fn compose_project_name(dir: &Path) -> Option<String> {
    let file = compose_file(dir)?;
    let text = std::fs::read_to_string(file).unwrap_or_default();
    let declared = text.lines().find_map(|l| {
        let v = l.strip_prefix("name:")?.trim().trim_matches(['"', '\'']);
        (!v.is_empty() && !v.contains("${")).then(|| v.to_string())
    });
    let raw = declared.unwrap_or_else(|| {
        dir.file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default()
    });
    let name: String = raw
        .to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let name = name.trim_start_matches(['_', '-']).to_string();
    (!name.is_empty()).then_some(name)
}

/// An image as Docker lists it, with the compose label read through `docker image inspect`
/// (the `.Label` template of `docker image ls` is gone in Docker 29).
#[derive(Debug, PartialEq)]
pub struct ListedImage {
    pub id: String,
    pub compose_label: String,
    pub name: String,
}

/// Lines of `docker image ls --format '{{.ID}}\t{{.Repository}}:{{.Tag}}'` → (short id, name).
pub fn parse_image_list(out: &str) -> Vec<(String, String)> {
    out.lines()
        .filter_map(|l| {
            let (id, name) = l.split_once('\t')?;
            let id = short(id.trim());
            (!id.is_empty()).then(|| (id, name.trim().to_string()))
        })
        .collect()
}

/// Lines of `docker image inspect --format '{{.Id}}\t{{index .Config.Labels "com.docker.compose.project"}}\t{{.Size}}'`
/// → short id → (compose label, size).
pub fn parse_inspect(out: &str) -> HashMap<String, (String, u64)> {
    out.lines()
        .filter_map(|l| {
            let mut p = l.split('\t');
            let id = short(p.next()?.trim());
            let label = p.next()?.trim().to_string();
            let size = p.next()?.trim().parse().ok()?;
            Some((id, (label, size)))
        })
        .collect()
}

fn short(id: &str) -> String {
    id.trim_start_matches("sha256:").chars().take(12).collect()
}

/// Does `image` belong to the compose project `project`? By label first (Compose v2 labels the
/// images it builds), else by name (`<project>-<service>`, or `<project>_<service>` for v1).
pub fn belongs(image: &ListedImage, project: &str) -> bool {
    if !image.compose_label.is_empty() && image.compose_label != "<no value>" {
        return image.compose_label == project;
    }
    let repo = image.name.split(':').next().unwrap_or("");
    repo.strip_prefix(project)
        .is_some_and(|rest| rest.starts_with('-') || rest.starts_with('_'))
}

/// Docker footprints of the given project roots. Two `docker` calls in all; returns nothing if
/// Docker is not installed or not running.
pub fn footprints(roots: &[PathBuf]) -> HashMap<PathBuf, DockerFootprint> {
    let named: Vec<(PathBuf, String)> = roots
        .iter()
        .filter_map(|r| compose_project_name(r).map(|n| (r.clone(), n)))
        .collect();
    if named.is_empty() {
        return HashMap::new();
    }
    let Some(list) = shell::output(
        "docker image ls --format '{{.ID}}\t{{.Repository}}:{{.Tag}}'",
        None,
    ) else {
        return HashMap::new();
    };
    let listed = parse_image_list(&list);
    if listed.is_empty() {
        return HashMap::new();
    }
    let mut ids: Vec<&str> = listed.iter().map(|(id, _)| id.as_str()).collect();
    ids.sort();
    ids.dedup();
    let inspected = shell::output(
        &format!(
            "docker image inspect --format '{{{{.Id}}}}\t{{{{index .Config.Labels \"com.docker.compose.project\"}}}}\t{{{{.Size}}}}' {}",
            ids.join(" ")
        ),
        None,
    )
    .map(|o| parse_inspect(&o))
    .unwrap_or_default();
    let images: Vec<ListedImage> = listed
        .into_iter()
        .map(|(id, name)| ListedImage {
            compose_label: inspected
                .get(&id)
                .map(|(l, _)| l.clone())
                .unwrap_or_default(),
            id,
            name,
        })
        .collect();
    let sizes: HashMap<String, u64> = inspected
        .into_iter()
        .map(|(id, (_, size))| (id, size))
        .collect();
    group(&named, &images, &sizes)
}

pub fn group(
    named: &[(PathBuf, String)],
    images: &[ListedImage],
    sizes: &HashMap<String, u64>,
) -> HashMap<PathBuf, DockerFootprint> {
    named
        .iter()
        .filter_map(|(root, project)| {
            let mut mine: Vec<DockerImage> = images
                .iter()
                .filter(|i| belongs(i, project))
                .map(|i| DockerImage {
                    id: i.id.clone(),
                    name: i.name.clone(),
                    size_bytes: sizes.get(&i.id).copied().unwrap_or(0),
                })
                .collect();
            mine.sort_by(|a, b| a.id.cmp(&b.id));
            mine.dedup_by(|a, b| a.id == b.id);
            (!mine.is_empty()).then(|| {
                let total_bytes = mine.iter().map(|i| i.size_bytes).sum();
                let footprint = DockerFootprint {
                    compose_project: project.clone(),
                    dir: root.clone(),
                    images: mine,
                    total_bytes,
                };
                (root.clone(), footprint)
            })
        })
        .collect()
}

/// Stop the project's containers (volumes are kept) and remove its images.
pub fn put_to_sleep(f: &DockerFootprint) -> Result<(), String> {
    shell::output("docker compose down --remove-orphans", Some(&f.dir))
        .ok_or("`docker compose down` failed")?;
    let ids: Vec<&str> = f.images.iter().map(|i| i.id.as_str()).collect();
    shell::output(&format!("docker image rm {}", ids.join(" ")), None).ok_or_else(|| {
        "`docker image rm` failed (an image may be used by another container)".to_string()
    })?;
    Ok(())
}

/// Something Docker can free on its own, shown in the Pantry.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerPantryItem {
    /// `build-cache` or `unused-images`.
    pub id: String,
    pub reclaimable_bytes: u64,
}

/// Reclaimable build cache and unused images, from `docker system df`.
pub fn pantry() -> Vec<DockerPantryItem> {
    let Some(out) = shell::output(
        "docker system df --format '{{.Type}}\t{{.Reclaimable}}'",
        None,
    ) else {
        return Vec::new();
    };
    parse_system_df(&out)
}

pub fn parse_system_df(out: &str) -> Vec<DockerPantryItem> {
    out.lines()
        .filter_map(|l| {
            let (kind, reclaimable) = l.split_once('\t')?;
            let id = match kind.trim() {
                "Build Cache" => "build-cache",
                "Images" => "unused-images",
                _ => return None,
            };
            let bytes = parse_human_size(reclaimable.split_whitespace().next()?)?;
            (bytes > 0).then(|| DockerPantryItem {
                id: id.into(),
                reclaimable_bytes: bytes,
            })
        })
        .collect()
}

/// "8.5GB", "568MB", "0B" (Docker uses powers of 1000).
pub fn parse_human_size(s: &str) -> Option<u64> {
    let i = s.find(|c: char| c.is_ascii_alphabetic())?;
    let (n, unit) = s.split_at(i);
    let n: f64 = n.parse().ok()?;
    let mult = match unit.to_ascii_uppercase().as_str() {
        "B" => 1.0,
        "KB" => 1e3,
        "MB" => 1e6,
        "GB" => 1e9,
        "TB" => 1e12,
        _ => return None,
    };
    Some((n * mult) as u64)
}

/// Empty a Pantry item. Images that a container still uses are never removed by Docker.
pub fn empty_pantry(id: &str) -> Result<(), String> {
    let cmd = match id {
        "build-cache" => "docker builder prune -f",
        "unused-images" => "docker image prune -a -f",
        _ => return Err(format!("unknown Docker item {id}")),
    };
    shell::output(cmd, None)
        .map(|_| ())
        .ok_or_else(|| format!("`{cmd}` failed"))
}
