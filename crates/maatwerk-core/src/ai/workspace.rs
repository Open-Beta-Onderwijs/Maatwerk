// SPDX-License-Identifier: AGPL-3.0-or-later

//! The workspace a CLI works in (ADR-0009 decision step 1, decisions 50-53, 64): a folder in
//! local app data, never in the shared data folder, with
//!
//! - `opdracht.typ`, `main.typ`, `lib.typ`: the editor's current text (or the saved files),
//! - `images/`: the opdracht's images when the teacher switched "Afbeeldingen" on, otherwise grey
//!   placeholders of the same size and type, so the opdracht still compiles and lays out alike,
//! - `.maatwerk/request.md`: the instructions, the context list and the teacher's message,
//! - `.maatwerk/context/`: what the chips switched on (guide and examples, opdracht data, current
//!   diagnostics, the rendered PDF, the syllabus, other opdrachten),
//! - `.maatwerk/attachments/`: the teacher's own attachments,
//! - `.maatwerk/check` (and `check.cmd`): the bundled check ([`super::check`]),
//! - the provider's own config (Vibe: `.vibe/config.toml`).
//!
//! The folder keeps its path for the whole conversation (Gemini keys sessions by it, ADR-0009
//! finding 3); its content is rebuilt before every turn. Per turn there is also a run folder
//! next to it (`{run}`), for files the CLI must not edit (Gemini's policy, Vibe's export).

use std::collections::BTreeMap;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::guard::Guard;
use super::provider::{Builtin, CHECK_COMMAND, REQUEST_FILE, Resolved};
use crate::assignment::{self, Assignment, RenderOptions};
use crate::error::{Error, Result};
use crate::opdracht_images::{IMAGE_EXTS, clean_image_name, extension_of, stem_of};
use crate::typst_svc::{FontStore, local_now};

/// The files of an opdracht a CLI may see. Only `opdracht.typ` (and `images/`) may change.
pub(crate) const OPDRACHT_FILES: [&str; 3] = ["opdracht.typ", "main.typ", "lib.typ"];
pub(crate) const WRITABLE_FILE: &str = "opdracht.typ";
pub(crate) const IMAGES_DIR: &str = "images";

/// Limits on the teacher's own attachments (decision 53).
pub(crate) const MAX_ATTACHMENT_BYTES: u64 = 25 * 1024 * 1024;
pub(crate) const MAX_ATTACHMENTS: usize = 10;

/// How long the context's check and PDF render may take.
const CONTEXT_COMPILE_LIMIT: Duration = Duration::from_secs(30);

const GUIDE: &str = include_str!("../../../../docs/ai-context/assignment-authoring.md");
const EXAMPLES: [(&str, &str); 6] = [
    (
        "01-basis.typ",
        include_str!("../../../../docs/assignment-examples/01-basis.typ"),
    ),
    (
        "02-figuur.typ",
        include_str!("../../../../docs/assignment-examples/02-figuur.typ"),
    ),
    (
        "03-tabel.typ",
        include_str!("../../../../docs/assignment-examples/03-tabel.typ"),
    ),
    (
        "04-context-en-grid.typ",
        include_str!("../../../../docs/assignment-examples/04-context-en-grid.typ"),
    ),
    (
        "05-wiskunde.typ",
        include_str!("../../../../docs/assignment-examples/05-wiskunde.typ"),
    ),
    (
        "images/stroomkring.svg",
        include_str!("../../../../docs/assignment-examples/images/stroomkring.svg"),
    ),
];

fn invalid(message: impl Into<String>) -> Error {
    Error::InvalidArgument {
        message: message.into(),
    }
}

fn io(path: &Path) -> impl Fn(std::io::Error) -> Error + '_ {
    move |e| Error::io(path.to_string_lossy(), e)
}

/// `[A-Za-z0-9_-]+`: a safe single path segment (gebruiker and opdracht ids).
fn check_segment(s: &str, what: &str) -> Result<()> {
    if !s.is_empty()
        && s.len() <= 100
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        Ok(())
    } else {
        Err(invalid(format!("Ongeldige {what}.")))
    }
}

/// Where one teacher's AI files live: `<local app data>/ai/<gebruiker>/`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Layout {
    root: PathBuf,
}

impl Layout {
    pub fn new(ai_dir: &Path, gebruiker: &str) -> Result<Layout> {
        check_segment(gebruiker, "gebruiker")?;
        Ok(Layout {
            root: ai_dir.join(gebruiker),
        })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn settings_file(&self) -> PathBuf {
        self.root.join("settings.json")
    }

    fn opdracht_dir(&self, opdracht: &str) -> Result<PathBuf> {
        check_segment(opdracht, "opdracht")?;
        Ok(self.root.join("opdrachten").join(opdracht))
    }

    /// The conversation of one provider about one opdracht ([`super::history`]).
    pub fn history_file(&self, opdracht: &str, key: &super::ProviderKey) -> Result<PathBuf> {
        Ok(self.opdracht_dir(opdracht)?.join(format!("{key}.json")))
    }

    /// The chips remembered for one opdracht (decision 51).
    pub fn context_file(&self, opdracht: &str) -> Result<PathBuf> {
        Ok(self.opdracht_dir(opdracht)?.join("context.json"))
    }

    /// Saves the chips of one opdracht ([`Layout::context_file`]), atomically: a crash leaves
    /// the old file, not a truncated one (review 1.0 n31).
    pub fn save_context(&self, opdracht: &str, context: &serde_json::Value) -> Result<()> {
        let path = self.context_file(opdracht)?;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(io(parent))?;
        }
        let json = serde_json::to_vec_pretty(context).map_err(|e| invalid(e.to_string()))?;
        crate::storage::atomic::write_atomic(&path, &json).map_err(io(&path))
    }

    /// The workspace of one conversation; its path stays the same.
    pub fn workdir(&self, opdracht: &str, key: &super::ProviderKey) -> Result<PathBuf> {
        check_segment(opdracht, "opdracht")?;
        Ok(self.root.join("work").join(opdracht).join(key.as_str()))
    }

    /// The per-turn folder next to the workspace (`{run}`).
    pub(crate) fn run_dir(&self, opdracht: &str, key: &super::ProviderKey) -> Result<PathBuf> {
        check_segment(opdracht, "opdracht")?;
        Ok(self
            .root
            .join("work")
            .join(opdracht)
            .join(format!("{key}.run")))
    }

    /// The backups of the last applied change for Ongedaan maken ([`super::apply`]). Outside
    /// the per-turn folders: they stay until the next change is applied, not until the next
    /// message (decision 229, review 1.0 m22).
    pub fn undo_dir(&self, opdracht: &str, key: &super::ProviderKey) -> Result<PathBuf> {
        check_segment(opdracht, "opdracht")?;
        Ok(self
            .root
            .join("work")
            .join(opdracht)
            .join(format!("{key}.undo")))
    }

    /// "Nieuw gesprek": the conversation's history, workspace, run and undo folders go.
    pub fn forget(&self, opdracht: &str, key: &super::ProviderKey) -> Result<()> {
        for dir in [
            self.workdir(opdracht, key)?,
            self.run_dir(opdracht, key)?,
            self.undo_dir(opdracht, key)?,
        ] {
            remove_dir(&dir)?;
        }
        let history = self.history_file(opdracht, key)?;
        match fs::remove_file(&history) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(io(&history)(e)),
            _ => Ok(()),
        }
    }
}

/// A symlink or junction: never followed out of the opdracht folder (review 1.0 m27).
fn is_link(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink())
}

fn remove_dir(dir: &Path) -> Result<()> {
    match fs::remove_dir_all(dir) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(io(dir)(e)),
        _ => Ok(()),
    }
}

/// A starter button (decision 57); `None` for a free message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Starter {
    FixErrors,
    CompleteAnswers,
    Rewrite,
    NewOpgave,
}

/// Another opdracht the teacher picked as an example (decision 51).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OtherOpdracht {
    pub id: String,
    pub title: String,
    pub text: String,
}

/// The context chips of one message (decision 51, 64).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextChoice {
    /// Opdrachtinstructies AI: the authoring guide and the examples.
    pub guide: bool,
    /// Opdrachtgegevens: title, vak, schoolsoort, jaarlagen, linked observaties (as the UI has
    /// them). Never student, toets or score data (decision 54).
    pub metadata: Option<serde_json::Value>,
    /// Fouten & waarschuwingen: the current check report.
    pub diagnostics: bool,
    /// PDF-output: the rendered opdracht (with placeholder images unless `images`).
    pub pdf: bool,
    /// Syllabus: a PDF from the syllabus folder.
    pub syllabus: Option<PathBuf>,
    /// Andere opdrachten (at most 3).
    #[serde(default)]
    pub others: Vec<OtherOpdracht>,
    /// Afbeeldingen: the real images (never remembered, decision 64).
    pub images: bool,
}

/// One of the teacher's attachments: a file on disk or pasted content.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bytes: Option<Vec<u8>>,
}

/// One earlier message, for CLIs without resume.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PastMessage {
    pub from_teacher: bool,
    pub text: String,
}

/// Everything one turn needs.
#[derive(Debug, Clone)]
pub struct TurnInput {
    /// The opdracht folder in the data folder (read only), resolved by `DataDir::resolve` so
    /// it is not a link out of the data folder (review 1.0 m27).
    pub opdracht_dir: PathBuf,
    /// Editor text by file name (`opdracht.typ`, ...), newer than the saved files.
    pub buffers: BTreeMap<String, String>,
    pub message: String,
    pub starter: Option<Starter>,
    pub context: ContextChoice,
    pub attachments: Vec<Attachment>,
    /// The conversation so far, written into the request when the CLI does not resume.
    pub past: Vec<PastMessage>,
    /// The Maatwerk program, for the check script.
    pub check_program: PathBuf,
}

/// What the workspace held when the CLI started: the diff's base ([`super::diff`]).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Baseline {
    /// File name -> text of `opdracht.typ`, `main.typ`, `lib.typ`.
    pub files: BTreeMap<String, String>,
    /// `images/<file>` -> SHA-256 of what was put there.
    pub images: BTreeMap<String, String>,
    /// The images that are placeholders (not the real ones).
    pub placeholders: Vec<String>,
}

/// A prepared turn.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prepared {
    pub workdir: PathBuf,
    pub run_dir: PathBuf,
    pub baseline: Baseline,
    /// Attached images, inside the workspace, for `{images}`.
    pub image_args: Vec<PathBuf>,
    /// The request as written to [`REQUEST_FILE`] (a fix round of a CLI without resume repeats
    /// it, review 1.0 m23).
    pub request: String,
}

/// Rebuilds the workspace for one turn and writes the request.
pub(crate) fn prepare(
    workdir: &Path,
    run_dir: &Path,
    provider: &Resolved,
    resumes: bool,
    input: &TurnInput,
    guard: &Guard,
) -> Result<Prepared> {
    check_attachments(&input.attachments)?;
    if input.context.others.len() > 3 {
        return Err(invalid("Kies hoogstens drie andere opdrachten."));
    }
    remove_dir(workdir)?;
    remove_dir(run_dir)?;
    for dir in [workdir, run_dir] {
        fs::create_dir_all(dir).map_err(io(dir))?;
    }
    let mut baseline = Baseline::default();
    for name in OPDRACHT_FILES {
        let text = match input.buffers.get(name) {
            Some(t) => t.clone(),
            None => {
                let path = input.opdracht_dir.join(name);
                if is_link(&path) {
                    return Err(invalid(format!("{name} is een koppeling.")));
                }
                crate::storage::atomic::read_text_retrying(&path).map_err(io(&path))?
            }
        };
        let path = workdir.join(name);
        fs::write(&path, &text).map_err(io(&path))?;
        baseline.files.insert(name.to_owned(), text);
    }
    copy_images(input, workdir, &mut baseline)?;
    let meta = workdir.join(".maatwerk");
    let mut listed = Vec::new();
    write_context(input, workdir, &meta, &mut listed, guard)?;
    let image_args = write_attachments(&input.attachments, &meta, &mut listed)?;
    // Only for CLIs that run the check themselves and cannot edit `.maatwerk/` (review 32 M1).
    if provider.runs_check {
        write_check_scripts(workdir, &meta, &input.check_program)?;
    } else {
        fs::create_dir_all(&meta).map_err(io(&meta))?;
    }
    write_provider_files(provider, workdir, run_dir)?;
    let request = request_text(provider, resumes, input, &listed, &baseline);
    let path = workdir.join(REQUEST_FILE);
    fs::write(&path, &request).map_err(io(&path))?;
    Ok(Prepared {
        workdir: workdir.to_path_buf(),
        run_dir: run_dir.to_path_buf(),
        baseline,
        image_args,
        request,
    })
}

/// Decision 53 counts 10 per chat, which the composer enforces; this guard counts per message
/// (review 32 n7).
fn check_attachments(attachments: &[Attachment]) -> Result<()> {
    if attachments.len() > MAX_ATTACHMENTS {
        return Err(invalid(format!(
            "Hoogstens {MAX_ATTACHMENTS} bijlagen per gesprek."
        )));
    }
    for a in attachments {
        let size = match (&a.path, &a.text, &a.bytes) {
            (Some(p), _, _) => fs::metadata(p).map_err(io(p))?.len(),
            (_, Some(t), _) => t.len() as u64,
            (_, _, Some(b)) => b.len() as u64,
            _ => return Err(invalid(format!("Bijlage {} is leeg.", a.name))),
        };
        if size > MAX_ATTACHMENT_BYTES {
            return Err(invalid(format!("{} is groter dan 25 MB.", a.name)));
        }
    }
    Ok(())
}

pub(crate) fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// The syllabus `name` in `dir` (decision 52): a plain PDF name only. No separators and no
/// drive (`C:x.pdf` would make `join` leave the folder on Windows), no hidden file (review 32
/// m1).
pub fn syllabus_file(dir: &Path, name: &str) -> Result<PathBuf> {
    if name.contains(['/', '\\', ':'])
        || name.starts_with('.')
        || !name.to_ascii_lowercase().ends_with(".pdf")
    {
        return Err(invalid("Ongeldige syllabus."));
    }
    Ok(dir.join(name))
}

mod context;
mod images;
mod provider_files;
mod request;

use context::{Listed, write_attachments, write_context};
use images::copy_images;
pub use images::placeholder;
use provider_files::{write_check_scripts, write_provider_files};
use request::request_text;

#[cfg(test)]
mod tests;
