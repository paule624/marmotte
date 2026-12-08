//! Marmotte core: put the dev projects you are not working on to sleep, and wake them up later.
//!
//! - [`rules`] loads the Recettes (data files in `/rules`).
//! - [`scan`] walks a folder and reports every Dépouille it finds.
//! - [`projects`] groups Dépouilles by project, with the project's last activity.
//! - [`sleep`] puts a project to sleep (removes its Dépouilles, remembers how to bring them
//!   back) and wakes it up (runs those commands).
//! - [`clean`] removes folders, after checking them again against the Recettes.

pub mod clean;
pub mod projects;
pub mod rules;
pub mod scan;
pub mod size;
pub mod sleep;

pub use clean::{CleanMode, CleanOutcome, clean};
pub use projects::{Project, group_projects};
pub use rules::{CacheRule, ProjectRule, Rules, Safety, WakeStep};
pub use scan::{Finding, FindingKind, ScanOptions, ScanReport, scan_caches, scan_projects};
pub use sleep::{Dormitory, SleepRecord, WakeCommand, sleep, wake, wake_plan};
