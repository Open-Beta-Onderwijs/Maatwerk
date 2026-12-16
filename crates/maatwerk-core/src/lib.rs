// SPDX-License-Identifier: AGPL-3.0-or-later

//! Maatwerk core. Pure Rust; must never depend on `tauri`.
//!
//! Modules follow ADR-0002 section 1.

// Tests read their own temp folders whole (clippy.toml, review 1.0 M13).
#![cfg_attr(test, allow(clippy::disallowed_methods))]

pub mod ai;
pub mod app_version;
pub mod assets;
pub mod assignment;
pub mod auth;
pub mod berichten;
pub mod copy_to_sectie;
pub mod data_location;
pub mod devtools;
pub mod error;
mod ids;
pub mod integrity;
pub mod jsonfmt;
pub mod locks;
pub mod machine;
pub mod numbers;
pub mod opdracht_images;
pub mod outputs;
pub mod paths;
pub mod pdf_merge;
pub mod presence;
pub mod rapporten;
pub mod rights;
pub mod rubrics;
pub mod snapshots;
pub mod storage;
pub mod total_exam;
pub mod typst_svc;
pub mod validate;
pub mod vault;
pub mod versies;
pub mod watcher;

pub use error::{Error, Result};
pub use maatwerk_grades as grades;

/// Version of the core crate, shown in the UI for diagnostics.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
