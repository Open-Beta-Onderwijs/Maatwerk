// SPDX-License-Identifier: AGPL-3.0-or-later

//! Who reads and writes a thread (decision 100). An exam or PO thread (one per attempt): the
//! teachers of a linked group (a group of the year with the exam's vak and jaarlaag and a shared
//! schoolsoort, as the score modal lists them, for every exam of the attempt's family), the sectievoorzitter and -secretaris of
//! the vak, and the admin. An opdracht thread: the active teachers of the opdracht's vak and the
//! admin (user, 2026-12-05). A rubric thread (step 51): as an opdracht's, for the rubric's vak
//! (user, 2026-12-07). In both, a colleague tagged in a message that is not deleted reads
//! and replies too. A Gast never.

use std::collections::{BTreeSet, HashMap};

use serde_json::Value;

use super::ids::{ThreadId, root_of, year_exams};
use super::{Message, TagKind};
use crate::categories::{Item, categorie};
use crate::error::Result;
use crate::ids::{text, text_list, text_or_number};
use crate::paths::RelPath;
use crate::rights::{self, Role, Session};
use crate::storage::Storage;
use crate::vakken::items::{exam_vakken, group_vak};
use crate::vakken::model::SchoolVakken;

/// What a thread's target says about its audience. `None` from [`target_of`]: the exam or
/// opdracht is gone (the thread stays on disk but is not shown).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ThreadTarget {
    /// The sectie (exam `subject`; that of an opdracht's first vak).
    pub vak: String,
    /// Every sectie of an opdracht; the exam's for an exam.
    pub vakken: Vec<String>,
    /// A PO (`#` tags are categorieën).
    pub po: bool,
    /// The exam's title or the opdracht's name, for the menu.
    pub title: String,
    /// The teachers linked to the target (group docenten, or the teachers of the vak).
    pub linked: BTreeSet<String>,
    /// The attempt's badge (design 4, README 2.5): `volgnummer`, `type`, `diagnostic`.
    /// `None` for an opdracht.
    pub badge: Option<ExamBadge>,
}

/// What an exam's badge shows: its code and its test type.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ExamBadge {
    pub code: String,
    /// The exam's `type` (`pta` is an SE test).
    pub exam_type: String,
    pub diagnostic: bool,
}

/// A jaarlaag or volgnummer, which may be a number.
fn plain(v: &Value, key: &str) -> String {
    v.get(key).and_then(text_or_number).unwrap_or_default()
}

/// The target of `thread` and who is linked to it (tests; the app goes through `Lookup`).
#[cfg(test)]
pub(crate) fn target_of(storage: &Storage, thread: &ThreadId) -> Result<Option<ThreadTarget>> {
    Lookup::new(storage).target(thread)
}

/// Reads each year's exams and groups and the gebruikers once, for a list of threads.
pub(super) struct Lookup<'a> {
    storage: &'a Storage,
    years: HashMap<String, (HashMap<String, Value>, Vec<Value>)>,
    users: Option<Vec<Value>>,
    school: SchoolVakken,
}

impl<'a> Lookup<'a> {
    pub(super) fn new(storage: &'a Storage) -> Lookup<'a> {
        Lookup {
            storage,
            years: HashMap::new(),
            users: None,
            school: SchoolVakken::of(storage),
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
                Ok(exam_target(&self.school, exams, groups, exam))
            }
            ThreadId::Opdracht { id } => {
                if self.users.is_none() {
                    self.users = Some(self.storage.read_all_json(&RelPath::parse("gebruikers")?)?);
                }
                opdracht_target(
                    self.storage,
                    &self.school,
                    self.users.as_deref().unwrap_or_default(),
                    id,
                )
            }
            ThreadId::Rubric { id } => {
                if self.users.is_none() {
                    self.users = Some(self.storage.read_all_json(&RelPath::parse("gebruikers")?)?);
                }
                rubric_target(self.storage, self.users.as_deref().unwrap_or_default(), id)
            }
        }
    }
}

fn exam_target(
    school: &SchoolVakken,
    exams: &HashMap<String, Value>,
    groups: &[Value],
    exam_id: &str,
) -> Option<ThreadTarget> {
    let exam = exams.get(exam_id)?;
    let vak = text(exam, "subject");
    // The audience is the family's (an attempt's groups are its original's); a broken resit
    // chain leaves the attempt on its own.
    let family: Vec<&Value> = match root_of(exams, exam_id) {
        Some(root) => exams
            .iter()
            .filter(|(id, _)| root_of(exams, id) == Some(root))
            .map(|(_, e)| e)
            .collect(),
        None => vec![exam],
    };
    let mut linked = BTreeSet::new();
    for group in groups {
        let subject = text(group, "subject");
        if !subject.eq_ignore_ascii_case(&vak) {
            continue;
        }
        let jaarlaag = plain(group, "jaarlaag");
        let soorten = text_list(group.get("schoolsoort"));
        let matches = family.iter().any(|e| {
            let exam_soorten = text_list(e.get("schoolsoort"));
            plain(e, "jaarlaag") == jaarlaag
                && (exam_soorten.is_empty() || soorten.iter().any(|s| exam_soorten.contains(s)))
        });
        if matches {
            linked.extend(text_list(group.get("docenten")));
        }
    }
    Some(ThreadTarget {
        vakken: vec![vak.clone()],
        vak,
        po: exam.get("kind").and_then(Value::as_str) == Some("po"),
        title: text(exam, "title"),
        linked,
        badge: Some(ExamBadge {
            code: attempt_code(school, exam, groups),
            exam_type: text(exam, "type"),
            diagnostic: exam.get("diagnostic") == Some(&Value::Bool(true)),
        }),
    })
}

/// The attempt's badge text as the cards show it: that of its category ([`Categorie::badge`]), with
/// the letters of the vakken of the exam's own groups (M3 decision 54) and a resit's letter
/// (`HV302-H`).
fn attempt_code(school: &SchoolVakken, exam: &Value, groups: &[Value]) -> String {
    let nr = plain(exam, "volgnummer");
    let letter = attempt_letter(exam);
    let Ok(n) = nr.trim().parse::<i64>() else {
        return match letter {
            Some(l) => format!("{nr}-{l}"),
            None => nr,
        };
    };
    let chosen = text_list(exam.get("groepen"));
    let own: Vec<&Value> = groups
        .iter()
        .filter(|g| chosen.contains(&text(g, "id")))
        .collect();
    let schoolsoorten = own.first().map_or(exam, |g| *g).get("schoolsoort");
    let item = Item {
        jaarlaag: plain(exam, "jaarlaag"),
        schoolsoorten: text_list(schoolsoorten),
        vakken: exam_vakken(exam),
    };
    let mut letters: Vec<String> = item.vakken.clone();
    letters.retain(|v| own.iter().any(|g| group_vak(g).as_ref() == Some(v)));
    if letters.is_empty() {
        letters.clone_from(&item.vakken);
    }
    let sectie = text(exam, "subject");
    categorie(school, &sectie, &item).badge(school, &sectie, &letters, n, letter.as_deref())
}

/// The letter of a resit: the first of its description, in upper case. `None`: no resit.
pub(crate) fn attempt_letter(exam: &Value) -> Option<String> {
    super::ids::parent_of(exam)?;
    let letter = text(exam, "description")
        .trim()
        .chars()
        .next()
        .map_or('?', |c| c.to_uppercase().next().unwrap_or(c));
    Some(letter.to_string())
}

fn opdracht_target(
    storage: &Storage,
    school: &SchoolVakken,
    users: &[Value],
    id: &str,
) -> Result<Option<ThreadTarget>> {
    let Ok(folder) = crate::opdracht_images::folder(id) else {
        return Ok(None);
    };
    let Some(opdracht) = storage.read_json(&folder.join("opdracht.json")?)? else {
        return Ok(None);
    };
    // A teacher has secties, an opdracht vakcodes (M3 decision 59).
    let mut vakken: Vec<String> = Vec::new();
    for vak in text_list(opdracht.get("vakken")) {
        let sectie = school.sectie_of(&vak).map_or(vak.clone(), str::to_owned);
        if !vakken.contains(&sectie) {
            vakken.push(sectie);
        }
    }
    Ok(Some(ThreadTarget {
        vak: vakken.first().cloned().unwrap_or_default(),
        linked: teachers_of(users, &vakken),
        vakken,
        po: false,
        // "Vallen · Versie B" for a version (step 52, decision 151).
        title: match crate::versies::letter_of(&opdracht) {
            Some(l) => format!("{} · Versie {l}", text(&opdracht, "naam")),
            None => text(&opdracht, "naam"),
        },
        badge: None,
    }))
}

/// The active teachers of any of `vakken`.
fn teachers_of(users: &[Value], vakken: &[String]) -> BTreeSet<String> {
    let mut linked = BTreeSet::new();
    for user in users {
        if user.get("actief") == Some(&Value::Bool(false)) {
            continue;
        }
        let teaches = text_list(user.get("vakken"))
            .iter()
            .any(|v| vakken.iter().any(|o| o.eq_ignore_ascii_case(v)));
        if teaches && let Some(uid) = user.get("id").and_then(Value::as_str) {
            linked.insert(uid.to_owned());
        }
    }
    linked
}

/// A rubric's thread (step 51): the active teachers of the rubric's vak (`subject`).
fn rubric_target(storage: &Storage, users: &[Value], id: &str) -> Result<Option<ThreadTarget>> {
    let Some(rubric) = storage.read_json(&RelPath::parse(&format!("rubrics/{id}.json"))?)? else {
        return Ok(None);
    };
    let vak = text(&rubric, "subject");
    let vakken = vec![vak.clone()];
    Ok(Some(ThreadTarget {
        linked: teachers_of(users, &vakken),
        vak,
        vakken,
        po: false,
        title: text(&rubric, "naam"),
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
    pub(crate) fn tags_user(&self, user_id: &str) -> bool {
        !self.deleted
            && self
                .tags
                .iter()
                .any(|t| t.kind == TagKind::Collega && t.id == user_id)
    }
}

/// Whether the session reads (and so writes in) `thread` (decision 100).
pub(crate) fn may_read(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    target: &ThreadTarget,
    messages: &[Message],
) -> Result<bool> {
    Viewer::new(storage, session).may_read(thread, target, messages)
}

/// [`may_read`] for many threads: the session's role, its admin flag and `school.json` are read
/// once, on first need, and then kept for the rest of one listing (review 1.0 m30). Made per
/// call, so a change on disk (OneDrive) shows at the next listing.
pub(super) struct Viewer<'a> {
    storage: &'a Storage,
    session: Option<&'a Session>,
    /// The role holds and is not a Gast's.
    role_reads: Option<bool>,
    admin: Option<bool>,
    school: Option<Value>,
}

impl<'a> Viewer<'a> {
    pub(super) fn new(storage: &'a Storage, session: Option<&'a Session>) -> Viewer<'a> {
        Viewer {
            storage,
            session,
            role_reads: None,
            admin: None,
            school: None,
        }
    }

    pub(super) fn may_read(
        &mut self,
        thread: &ThreadId,
        target: &ThreadTarget,
        messages: &[Message],
    ) -> Result<bool> {
        let Some(session) = self.session else {
            return Ok(false);
        };
        let role_reads = match self.role_reads {
            Some(r) => r,
            // `None`: deactivated.
            None => *self.role_reads.insert(
                rights::effective_role(self.storage, session)?
                    .is_some_and(|role| !matches!(role, Role::Gast(_))),
            ),
        };
        if !role_reads {
            return Ok(false);
        }
        let user = session.user_id.as_str();
        if target.linked.contains(user) || is_tagged(messages, user) {
            return Ok(true);
        }
        let admin = match self.admin {
            Some(a) => a,
            None => *self.admin.insert(is_admin(self.storage, user)?),
        };
        if admin {
            return Ok(true); // every thread, opdrachten too (user, 2026-12-05)
        }
        if let ThreadId::Opdracht { .. } | ThreadId::Rubric { .. } = thread {
            return Ok(false);
        }
        let school = match &mut self.school {
            Some(s) => s,
            none => none.insert(
                self.storage
                    .read_json(&RelPath::parse("school.json")?)
                    .ok()
                    .flatten()
                    .unwrap_or(Value::Null),
            ),
        };
        Ok(rights::bestuur_of(school, &target.vak)
            .iter()
            .any(|id| id == user))
    }
}

fn is_admin(storage: &Storage, user_id: &str) -> Result<bool> {
    let rel = crate::auth::user_path(user_id)?;
    Ok(storage
        .read_json(&rel)
        .ok()
        .flatten()
        .is_some_and(|u| u.get("isAdmin") == Some(&Value::Bool(true))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_code_is_the_badge_of_the_category() {
        use serde_json::json;
        let school = crate::vakken::items::tests::school();
        let groups = [
            json!({"id": "ga", "vak": "1024", "schoolsoort": ["Vwo"]}),
            json!({"id": "gc", "vak": "1026", "schoolsoort": ["Vwo"]}),
        ];
        let e = |v: Value| attempt_code(&school, &v, &groups);
        let base = |nr: u32| {
            json!({"subject": "wi", "vakken": ["1024", "1026"], "jaarlaag": "5",
                                    "schoolsoort": ["Vwo"], "volgnummer": nr})
        };
        // Without groepen: the letters of its vakken.
        let without = e(base(503));
        assert!(without.ends_with("5AC03"), "{without}");
        let mut only_a = base(503);
        only_a["groepen"] = json!(["ga"]);
        assert!(e(only_a.clone()).ends_with("5A03"));
        only_a["parent_id"] = json!("p");
        only_a["description"] = json!("INHAAL");
        assert!(e(only_a).ends_with("5A03-I"));
        // One vak in the jaarlaag: no letter. A number that is none is shown as it is.
        assert_eq!(
            e(json!({"subject": "nat", "jaarlaag": "4", "volgnummer": 401})),
            "401"
        );
        assert_eq!(e(json!({"subject": "nat", "volgnummer": "x"})), "x");
    }
}
