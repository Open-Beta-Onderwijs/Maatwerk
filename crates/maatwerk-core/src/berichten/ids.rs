// SPDX-License-Identifier: AGPL-3.0-or-later

//! Thread and message ids (decision 125): `toets_<year>_<exam id>` (one per attempt: a resit has
//! its own thread; user, 2026-12-05, review 48 M1),
//! `opdracht_<opdracht id>`, `rubric_<rubric id>` (step 51); a message id is its UTC time plus a random suffix, so the files of a
//! thread sort by time.

use std::collections::HashMap;
use std::fmt;
use std::time::SystemTime;

use serde_json::Value;

use crate::error::{Error, Result};
use crate::paths::{RelPath, is_year_name as is_year};
use crate::storage::{Storage, iso_utc};

const TOETS: &str = "toets_";
const OPDRACHT: &str = "opdracht_";
const RUBRIC: &str = "rubric_";
/// Resit chains deeper than this are treated as broken (a `parent_id` loop).
const MAX_CHAIN: usize = 16;

/// What a thread belongs to.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ThreadId {
    /// One attempt of an exam (or PO) in a school year: the original or a resit.
    Toets { year: String, exam: String },
    /// An opdracht.
    Opdracht { id: String },
    /// A rubric (step 51, decision 129).
    Rubric { id: String },
}

fn invalid(message: impl Into<String>) -> Error {
    Error::InvalidArgument {
        message: message.into(),
    }
}

/// An id that is safe as one path segment: ASCII letters, digits, `-` and `_`.
fn is_segment(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 160
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

impl ThreadId {
    /// Parses a thread id as the UI and the folder names carry it.
    pub fn parse(raw: &str) -> Result<ThreadId> {
        let bad = || invalid(format!("Onbekende berichtenreeks: {raw}"));
        if let Some(rest) = raw.strip_prefix(TOETS) {
            let (year, exam) = rest.split_once('_').ok_or_else(bad)?;
            if !is_year(year) || !is_segment(exam) {
                return Err(bad());
            }
            return Ok(ThreadId::Toets {
                year: year.to_owned(),
                exam: exam.to_owned(),
            });
        }
        if let Some(id) = raw.strip_prefix(OPDRACHT)
            && is_segment(id)
        {
            return Ok(ThreadId::Opdracht { id: id.to_owned() });
        }
        if let Some(id) = raw.strip_prefix(RUBRIC)
            && is_segment(id)
        {
            return Ok(ThreadId::Rubric { id: id.to_owned() });
        }
        Err(bad())
    }

    /// The thread's folder, `berichten/<id>`.
    pub fn dir(&self) -> Result<RelPath> {
        RelPath::parse(&format!("{}/{self}", super::DIR))
    }

    /// The file of message `message_id` in this thread.
    pub(crate) fn message_path(&self, message_id: &str) -> Result<RelPath> {
        if !is_segment(message_id) {
            return Err(invalid(format!("Onbekend bericht: {message_id}")));
        }
        RelPath::parse(&format!("{}/{self}/{message_id}.json", super::DIR))
    }
}

impl fmt::Display for ThreadId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ThreadId::Toets { year, exam } => write!(f, "{TOETS}{year}_{exam}"),
            ThreadId::Opdracht { id } => write!(f, "{OPDRACHT}{id}"),
            ThreadId::Rubric { id } => write!(f, "{RUBRIC}{id}"),
        }
    }
}

pub(super) fn parent_of(exam: &Value) -> Option<&str> {
    exam.get("parent_id")
        .and_then(Value::as_str)
        .filter(|p| !p.is_empty())
}

/// The original of `exam_id` in `exams` (itself when it is no resit). `None` when the chain is
/// broken (a missing parent or a loop).
pub(super) fn root_of<'a>(exams: &'a HashMap<String, Value>, exam_id: &'a str) -> Option<&'a str> {
    let mut id = exam_id;
    for _ in 0..MAX_CHAIN {
        match parent_of(exams.get(id)?) {
            None => return Some(id),
            Some(parent) => id = parent,
        }
    }
    None
}

/// Every exam of `year` by id.
pub(super) fn year_exams(storage: &Storage, year: &str) -> Result<HashMap<String, Value>> {
    let dir = RelPath::parse(&format!("{year}/exams"))?;
    Ok(storage
        .read_all_json(&dir)?
        .into_iter()
        .filter_map(|exam| {
            let id = exam.get("id")?.as_str()?.to_owned();
            Some((id, exam))
        })
        .collect())
}

/// The thread of exam `exam_id` of `year`: its own (every attempt has one; a resit does not share
/// the original's, so a `#vraag` tag always means a question of that attempt). Tests only.
#[cfg(test)]
pub(crate) fn exam_thread_id(storage: &Storage, year: &str, exam_id: &str) -> Result<ThreadId> {
    if !is_year(year) || !is_segment(exam_id) {
        return Err(invalid(format!("Onbekende toets: {exam_id}")));
    }
    if !year_exams(storage, year)?.contains_key(exam_id) {
        return Err(invalid(format!("Onbekende toets: {exam_id}")));
    }
    Ok(ThreadId::Toets {
        year: year.to_owned(),
        exam: exam_id.to_owned(),
    })
}

/// `20261205T104200123Z-1a2b3c4d`: the time `now` (UTC, milliseconds) and 8 random hex digits.
pub(crate) fn new_message_id(now: SystemTime) -> Result<String> {
    let stamp: String = iso_utc(now)
        .chars()
        .filter(|c| !matches!(c, '-' | ':' | '.'))
        .collect();
    let mut bytes = [0u8; 4];
    getrandom::fill(&mut bytes).map_err(|_| invalid("Geen willekeurige getallen beschikbaar."))?;
    let suffix: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    Ok(format!("{stamp}-{suffix}"))
}
