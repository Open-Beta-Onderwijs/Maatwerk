// SPDX-License-Identifier: AGPL-3.0-or-later

//! Gegevenscontrole for `berichten/` (step 48): every message parses as one, its author and the
//! message it quotes exist, its tag marks match its tags, and a thread whose exam, opdracht or
//! rubric is gone is reported once (its files stay; the app does not show it).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::{ExamsById, Found, IssueKind};
use crate::berichten::{DIR, Message, TAG_MARK, ThreadId};

/// The thread folder name of a `berichten/<thread>/<file>` path.
fn thread_of(rel: &str) -> Option<&str> {
    let rest = rel.strip_prefix(DIR)?.strip_prefix('/')?;
    let (thread, file) = rest.split_once('/')?;
    (!file.contains('/')).then_some(thread)
}

pub(super) fn check(
    json: &BTreeMap<&str, Value>,
    users: &BTreeSet<String>,
    opdrachten: &BTreeSet<String>,
    rubrics: &BTreeSet<String>,
    exams: &ExamsById<'_>,
    out: &mut Found,
) {
    let mut threads: BTreeMap<&str, BTreeSet<String>> = BTreeMap::new();
    let mut messages = Vec::new();
    for (&rel, value) in json {
        let Some(thread) = thread_of(rel) else {
            continue;
        };
        match serde_json::from_value::<Message>(value.clone()) {
            Ok(m) => {
                threads.entry(thread).or_default().insert(m.id.clone());
                messages.push((rel, thread, m));
            }
            // The kind and place only: serde echoes the value, which can be a student's text
            // (review 48 n1).
            Err(e) => out.error(
                IssueKind::Shape,
                rel,
                format!(
                    "Geen geldig bericht ({:?} op regel {}, kolom {})",
                    e.classify(),
                    e.line(),
                    e.column()
                ),
            ),
        }
    }
    for (rel, thread, m) in &messages {
        if !users.contains(&m.author) {
            out.missing(rel, format!("Schrijver {} bestaat niet", m.author));
        }
        if let Some(q) = &m.quote_of
            && !threads.get(thread).is_some_and(|ids| ids.contains(q))
        {
            out.missing(
                rel,
                format!("Het bericht waarop gereageerd wordt ({q}) ontbreekt"),
            );
        }
        let marks = m.text.chars().filter(|&c| c == TAG_MARK).count();
        if marks != m.tags.len() {
            out.warn(
                IssueKind::Shape,
                rel,
                format!("{marks} tagplaatsen in de tekst, {} tags", m.tags.len()),
            );
        }
    }
    for thread in threads.keys() {
        let gone = match ThreadId::parse(thread) {
            Ok(ThreadId::Toets { year, exam }) => {
                !exams.contains_key(&(year.as_str(), exam.as_str()))
            }
            Ok(ThreadId::Opdracht { id }) => !opdrachten.contains(&id),
            Ok(ThreadId::Rubric { id }) => !rubrics.contains(&id),
            Err(_) => continue, // `place` already called the folder stray
        };
        if gone {
            out.warn(
                IssueKind::Reference,
                &format!("{DIR}/{thread}"),
                "De toets, opdracht of rubric van deze berichten bestaat niet meer; ze worden \
                 niet getoond"
                    .into(),
            );
        }
    }
}
