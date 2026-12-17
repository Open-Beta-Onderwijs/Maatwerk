// SPDX-License-Identifier: AGPL-3.0-or-later

//! The Typst service (ADR-0002 section 5): a sandboxed `World` per compile, embedded templates,
//! packages and fonts, structured diagnostics.
//! Rapport (5a); opdracht projects, SVG pages, batch and merge (5b); live editor session (8a);
//! editor help from `typst-ide` (8b).

mod batch;
mod compile;
mod diagnostics;
mod editor;
mod fonts;
mod ide;
mod opdracht;
mod project;
mod rapport;
mod vragen;
pub(crate) mod world;

pub use batch::{
    BatchError, BatchJob, BatchOptions, BatchOutput, BatchProgress, JobFailure, JobFailureKind,
    JobWarning, render_assignment_batch,
};
pub(crate) use compile::run_limited;
pub use compile::{CompileError, Compiled, compile_document, compile_pdf, local_now};
pub use diagnostics::{Diagnostic, Location, Severity, TraceFrame, to_text};
pub use editor::{
    DEFAULT_COMPILE_TIMEOUT, EditorSession, EditorSettings, EditorUpdate, LiveEditor, LiveOptions,
    PageUpdate, SessionFactory,
};
pub use fonts::FontStore;
pub use ide::{
    ClickTarget, CompletionItem, Completions, HoverText, JumpAnswer, PreviewPoint, SourceRange,
};
pub(crate) use opdracht::INPUTS_KEY;
pub use opdracht::{
    Mode, Observatie, OpdrachtHeader, OpdrachtInputs, opdracht_world, render_assignment_svg_pages,
};
pub use project::{
    ProjectFileState, ProjectFileStatus, TypstProject, bundled_project_file,
    create_opdracht_folder, project_files, restore_project_file,
};
pub use rapport::{
    PoRapportData, RapportData, RubricPrintData, po_rapport_world, rapport_world,
    render_po_rapport_pdf, render_rapport_pdf, render_rubric_pdf, render_rubric_svg_pages,
    rubric_print_world,
};
pub use vragen::{Vraag, Vragen, vragen};
pub use world::MaatwerkWorld;
