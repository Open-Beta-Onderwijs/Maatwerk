// SPDX-License-Identifier: AGPL-3.0-or-later

//! Who reads and writes a thread (decision 100). An exam or PO thread: the teachers of a linked
//! group (a group of the year with the exam's vak and jaarlaag and a shared schoolsoort, as the
//! score modal lists them, for every exam of the family), the sectievoorzitter and -secretaris of
//! the vak, and the admin. An opdracht thread: the active teachers of the opdracht's vak and the
//! admin (user, 2026-12-05). In both, a colleague tagged in a message that is not deleted reads
//! and replies too. A Gast never.

use std::collections::{BTreeSet, HashMap};

use serde_json::Value;

use super::ids::{ThreadId, root_of, year_exams};
use super::{Message, TagKind};
use crate::error::Result;
use crate::paths::RelPath;
use crate::rights::{self, Role, Session};
use crate::storage::Storage;

/// What a thread's target says about its audience. `None` from [`target_of`]: the exam or
/// opdracht is gone (the thread stays on disk but is not shown).
#[derive(Debug, Clone, PartialEq)]
pub struct ThreadTarget {
    /// The vak (exam `subject`; an opdracht's first vak).
    pub vak: String,
    /// Every vak of an opdracht; the exam's vak for an exam.
    pub vakken: Vec<String>,
    /// A PO family (`#` tags are categorieën).
    pub po: bool,
    /// The exam's title or the opdracht's name, for the menu.
    pub title: String,
    /// The teachers linked to the target (group docenten, or the teachers of the vak).
    pub linked: BTreeSet<String>,
    /// The original exam's badge (design 4, README 2.5): `volgnummer`, `type`, `diagnostic`.
    /// `None` for an opdracht.
    pub badge: Option<ExamBadge>,
}

/// What an exam's badge shows: its code and its test type.
#[derive(Debug, Clone, PartialEq)]
pub struct ExamBadge {
    pub code: String,
    /// The exam's `type` (`pta` is an SE test).
    pub exam_type: String,
    pub diagnostic: bool,
}

fn str_list(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

fn text(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// The target of `thread` and who is linked to it.
pub fn target_of(storage: &Storage, thread: &ThreadId) -> Result<Option<ThreadTarget>> {
    Lookup::new(storage).target(thread)
}

/// Reads each year's exams and groups and the gebruikers once, for a list of threads.
pub(super) struct Lookup<'a> {
    storage: &'a Storage,
    years: HashMap<String, (HashMap<String, Value>, Vec<Value>)>,
    users: Option<Vec<Value>>,
}

impl<'a> Lookup<'a> {
    pub(super) fn new(storage: &'a Storage) -> Lookup<'a> {
        Lookup {
            storage,
            years: HashMap::new(),
            users: None,
        }
    }

    pub(super) fn target(&mut self, thread: &ThreadId) -> Result<Option<ThreadTarget>> {
        match thread {
            ThreadId::Toets { year, exam } => {
                if !self.years.contains_key(year) {
                    let exams = year_exams(self.storage, year)?;
                    let groups = self
                        .storage
                        .read_all_json(&RelPath::parse(&format!("{year}/groups"))?)?;
                    self.years.insert(year.clone(), (exams, groups));
                }
                let (exams, groups) = &self.years[year];
                Ok(exam_target(exams, groups, exam))
            }
            ThreadId::Opdracht { id } => {
                if self.users.is_none() {
                    self.users = Some(self.storage.read_all_json(&RelPath::parse("gebruikers")?)?);
                }
                opdracht_target(self.storage, self.users.as_deref().unwrap_or_default(), id)
            }
        }
    }
}

fn exam_target(
    exams: &HashMap<String, Value>,
    groups: &[Value],
    root: &str,
) -> Option<ThreadTarget> {
    let original = exams.get(root)?;
    if root_of(exams, root) != Some(root) {
        return None; // a resit id: its thread is the original's
    }
    let vak = text(original, "subject");
    let family: Vec<&Value> = exams
        .iter()
        .filter(|(id, _)| root_of(exams, id) == Some(root))
        .map(|(_, exam)| exam)
        .collect();
    let mut linked = BTreeSet::new();
    for group in groups {
        let subject = text(group, "subject");
        if !subject.eq_ignore_ascii_case(&vak) {
            continue;
        }
        let jaarlaag = text(group, "jaarlaag");
        let soorten = str_list(group.get("schoolsoort"));
        let matches = family.iter().any(|exam| {
            let exam_soorten = str_list(exam.get("schoolsoort"));
            text(exam, "jaarlaag") == jaarlaag
                && (exam_soorten.is_empty() || soorten.iter().any(|s| exam_soorten.contains(s)))
        });
        if matches {
            linked.extend(str_list(group.get("docenten")));
        }
    }
    Some(ThreadTarget {
        vakken: vec![vak.clone()],
        vak,
        po: original.get("kind").and_then(Value::as_str) == Some("po"),
        title: text(original, "title"),
        linked,
        badge: Some(ExamBadge {
            code: text(original, "volgnummer"),
            exam_type: text(original, "type"),
            diagnostic: original.get("diagnostic") == Some(&Value::Bool(true)),
        }),
    })
}

fn opdracht_target(storage: &Storage, users: &[Value], id: &str) -> Result<Option<ThreadTarget>> {
    let Ok(folder) = crate::opdracht_images::folder(id) else {
        return Ok(None);
    };
    let Some(opdracht) = storage.read_json(&folder.join("opdracht.json")?)? else {
        return Ok(None);
    };
    let vakken = str_list(opdracht.get("vakken"));
    let mut linked = BTreeSet::new();
    for user in users {
        if user.get("actief") == Some(&Value::Bool(false)) {
            continue;
        }
        let teaches = str_list(user.get("vakken"))
            .iter()
            .any(|v| vakken.iter().any(|o| o.eq_ignore_ascii_case(v)));
        if teaches && let Some(uid) = user.get("id").and_then(Value::as_str) {
            linked.insert(uid.to_owned());
        }
    }
    Ok(Some(ThreadTarget {
        vak: vakken.first().cloned().unwrap_or_default(),
        vakken,
        po: false,
        title: text(&opdracht, "naam"),
        linked,
        badge: None,
    }))
}

/// `user_id` is tagged (`@`) in a message of `messages` that is not deleted, by someone else (a
/// self-tag does not keep access; review 48 m1).
pub(super) fn is_tagged(messages: &[Message], user_id: &str) -> bool {
    messages
        .iter()
        .any(|m| m.author != user_id && m.tags_user(user_id))
}

impl Message {
    /// This message is not deleted and tags `user_id` with `@`.
    pub fn tags_user(&self, user_id: &str) -> bool {
        !self.deleted
            && self
                .tags
                .iter()
                .any(|t| t.kind == TagKind::Collega && t.id == user_id)
    }
}

/// Whether the session reads (and so writes in) `thread` (decision 100).
pub fn may_read(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    target: &ThreadTarget,
    messages: &[Message],
) -> Result<bool> {
    let Some(session) = session else {
        return Ok(false);
    };
    let Some(role) = rights::effective_role(storage, session)? else {
        return Ok(false); // deactivated
    };
    if matches!(role, Role::Gast(_)) {
        return Ok(false);
    }
    let user = session.user_id.as_str();
    if target.linked.contains(user) || is_tagged(messages, user) {
        return Ok(true);
    }
    if is_admin(storage, user)? {
        return Ok(true); // every thread, opdrachten too (user, 2026-12-05)
    }
    if let ThreadId::Opdracht { .. } = thread {
        return Ok(false);
    }
    let school = storage
        .read_json(&RelPath::parse("school.json")?)
        .ok()
        .flatten()
        .unwrap_or(Value::Null);
    Ok(rights::bestuur_of(&school, &target.vak)
        .iter()
        .any(|id| id == user))
}

fn is_admin(storage: &Storage, user_id: &str) -> Result<bool> {
    let rel = crate::auth::user_path(user_id)?;
    Ok(storage
        .read_json(&rel)
        .ok()
        .flatten()
        .is_some_and(|u| u.get("isAdmin") == Some(&Value::Bool(true))))
}
