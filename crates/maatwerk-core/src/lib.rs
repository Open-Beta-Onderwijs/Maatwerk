// SPDX-License-Identifier: AGPL-3.0-or-later

//! Maatwerk core. Pure Rust; must never depend on `tauri`.
//!
//! Modules follow ADR-0002 section 1.

// `pub` is what another crate (the shell, the CLI, the integration tests) uses; the rest is
// `pub(crate)`, so `dead_code` sees an item nothing calls (review 1.0 m59).
#![warn(unreachable_pub)]
// The docs are read in the source, where a link to a private item works.
#![allow(rustdoc::private_intra_doc_links)]
// Tests read their own temp folders whole (clippy.toml, review 1.0 M13).
#![cfg_attr(test, allow(clippy::disallowed_methods))]

pub mod ai;
pub mod app_version;
pub mod assets;
pub mod assignment;
pub mod auth;
mod beoordeling;
pub mod berichten;
pub mod categories;
pub mod copy_to_sectie;
pub mod data_location;
pub mod devtools;
pub mod eindtermen;
mod error;
mod ids;
mod integrity;
mod jsonfmt;
pub mod locks;
pub mod machine;
pub mod migrate_13;
pub mod numbers;
pub mod opdracht_images;
pub mod outputs;
pub mod paths;
mod pdf_merge;
pub mod presence;
pub mod rapporten;
pub mod renumber;
pub mod rights;
pub mod rubrics;
pub mod snapshots;
pub mod storage;
mod total_exam;
pub mod typst_svc;
pub mod vakken;
pub mod validate;
pub mod vault;
pub mod versies;
pub mod watcher;

pub use error::{Error, Result};
pub use maatwerk_grades as grades;

/// Version of the core crate, shown in the UI for diagnostics.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
