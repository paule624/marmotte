//! Marmotte core: put the dev projects you are not working on to sleep, and wake them up later.
//!
//! - [`rules`] loads the Recipes (data files in `/rules`).
//! - [`scan`] walks a folder and reports every Leftover it finds.
//! - [`projects`] groups Leftovers by project, with the project's last activity.
//! - [`sleep`] puts a project to sleep (removes its Leftovers, remembers how to bring them
//!   back) and wakes it up (runs those commands).
//! - [`clean`] removes folders, after checking them again against the Recipes.

pub mod clean;
pub mod docker;
pub mod projects;
pub mod rules;
pub mod scan;
pub mod shell;
pub mod size;
pub mod sleep;

pub use clean::{CleanMode, CleanOutcome, clean};
pub use docker::{DockerFootprint, DockerImage};
pub use projects::{Project, attach_docker, group_projects};
pub use rules::{CacheRule, ProjectRule, Rules, Safety, WakeStep};
pub use scan::{Finding, FindingKind, ScanOptions, ScanReport, scan_caches, scan_projects};
pub use sleep::{Burrow, SleepRecord, SleptItem, WakeCommand, sleep, wake, wake_plan};
