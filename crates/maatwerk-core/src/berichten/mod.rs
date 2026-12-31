// SPDX-License-Identifier: AGPL-3.0-or-later

//! Berichten (F-38, step 48; PLAN-2 decisions 100-102, 119-125; design
//! `docs/archive/phase-2/design/step-48-berichten.md`).
//!
//! One thread per exam attempt (the original and each resit have their own), per opdracht or
//! per rubric (step 51). Every message is its own file, `berichten/<thread-id>/<message-id>.json`, so two machines never
//! write the same file (decision 102). Who reads and writes a thread is decided here (decision
//! 100), not in the UI: the generic file commands refuse `berichten/` ([`is_berichten_path`]).
//! The read state is `{ gelezen: { <thread-id>: <time> } }` in `berichten-gelezen/<id>.json`
//! (0.47, decision 199; the normalise run moved it out of the user file).

mod access;
mod ids;
mod ops;
mod seen;

pub(crate) use access::attempt_letter;

#[cfg(test)]
mod tests;

// Used inside the module and its tests only (review 48 n3).
#[cfg(test)]
pub(crate) use access::target_of;
#[allow(unused_imports)]
pub(crate) use access::{ThreadTarget, may_read};
pub use ids::ThreadId;
#[cfg(test)]
pub(crate) use ids::exam_thread_id;
#[allow(unused_imports)]
pub(crate) use ids::new_message_id;
pub use ops::{
    MessageInput, ThreadSummary, ThreadView, delete_message, edit_message, list_threads, mark_read,
    post_message, read_thread,
};
pub use seen::Seen;

use serde::{Deserialize, Serialize};

use crate::paths::RelPath;

/// The folder of every thread.
pub(crate) const DIR: &str = "berichten";

/// The first message raises `school.json` `minAppVersion` to this (decision 125): an older app
/// would show no threads and could not keep the read state, so it opens read-only.
pub(crate) const BERICHTEN_MIN_APP_VERSION: &str = "0.41.0";

/// The first message in a rubric thread raises `minAppVersion` to this (step 51): a 0.41-0.43 app
/// does not know the thread kind (its message menu skips the folder, its Gegevenscontrole calls
/// it a stray).
pub(crate) const RUBRIC_BERICHTEN_MIN_APP_VERSION: &str = "0.44.0";

/// The read state of a gebruiker: `berichten-gelezen/<id>.json` (0.47, decision 199).
pub(crate) const READ_DIR: &str = "berichten-gelezen";

/// The field of the read-state file: `{ <thread-id>: <time> }`.
pub(crate) const READ_FIELD: &str = "gelezen";

/// The read-state file of `user_id` (an id `auth::user_path` accepts).
pub(crate) fn read_state_path(user_id: &str) -> crate::Result<crate::paths::RelPath> {
    crate::auth::user_path(user_id)?;
    crate::paths::RelPath::parse(&format!("{READ_DIR}/{user_id}.json"))
}

/// Where a tag sits in a message's text: one per tag, in the order of `tags` (U+FFFC, the
/// object replacement character; typed text never holds it, the input strips it).
pub(crate) const TAG_MARK: char = '\u{FFFC}';

/// The longest message text, in characters.
pub(crate) const MAX_TEXT_CHARS: usize = 10_000;

/// One message file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    /// The gebruiker id of the author.
    pub author: String,
    /// UTC, `2026-12-05T10:42:00.123Z`.
    pub created_at: String,
    /// Plain text; a [`TAG_MARK`] for every tag. Empty when deleted.
    pub text: String,
    #[serde(default)]
    pub tags: Vec<Tag>,
    /// The message this one replies to (Reageer).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote_of: Option<String>,
    /// Set by Bewerken: "(bewerkt <time>)". No history is kept (decision 101).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edited_at: Option<String>,
    /// Verwijderen empties text and tags and sets this ("Bericht verwijderd").
    #[serde(default, skip_serializing_if = "is_false")]
    pub deleted: bool,
}

fn is_false(b: &bool) -> bool {
    !*b
}

/// A tag in a message: what it points at and the label shown when it was written (decision 121:
/// a removed target keeps this label, struck through).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub kind: TagKind,
    pub id: String,
    pub label: String,
    /// A `vraag` tag: the question's max points when written (decision 124: "gewijzigd" when the
    /// question with this id no longer matches).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_points: Option<f64>,
    /// A `vraag` tag: the question's RTTI category when written (decision 124).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rtti: Option<String>,
    /// A `vraag` tag: the question's level in OBIT or Bloom when written (M6 decision 88).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub niveau: Option<String>,
}

/// The kinds of tag (`@`, `#`, `&`; decisions 101, 121).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TagKind {
    /// `@` a colleague (gebruiker id).
    Collega,
    /// `#` a question of the exam.
    Vraag,
    /// `#` an observatie.
    Observatie,
    /// `#` a rubric category of a PO.
    Categorie,
    /// `&` a student (exam and PO threads only).
    Leerling,
}

/// A path below `berichten/` or `berichten-gelezen/` (any ASCII case): the generic file
/// commands refuse it, only the berichten commands read and write there.
pub fn is_berichten_path(rel: &RelPath) -> bool {
    is_berichten_path_str(rel.as_str())
}

/// [`is_berichten_path`] of a logical path string.
pub(crate) fn is_berichten_path_str(rel: &str) -> bool {
    let first = rel.split('/').next().unwrap_or_default();
    first.eq_ignore_ascii_case(DIR) || first.eq_ignore_ascii_case(READ_DIR)
}
