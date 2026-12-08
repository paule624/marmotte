//! Exuvia core: find the disk space your dev tools leave behind, and reclaim it safely.
//!
//! - [`rules`] loads the Recettes (data files in `/rules`).
//! - [`scan`] walks a folder and reports every Dépouille it finds.
//! - [`clean`] sends Dépouilles to the trash, after checking them again.

pub mod clean;
pub mod rules;
pub mod scan;
pub mod size;

pub use clean::{CleanMode, CleanOutcome, clean};
pub use rules::{CacheRule, ProjectRule, Rules, Safety};
pub use scan::{Finding, FindingKind, ScanOptions, ScanReport, scan_caches, scan_projects};
