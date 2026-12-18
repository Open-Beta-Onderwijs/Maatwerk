// SPDX-License-Identifier: AGPL-3.0-or-later

//! Opdracht versions (step 52, decisions 132 and 146-156; `docs/archive/phase-2/design/step-52-versies.md`).
//!
//! Two additive fields on `opdrachten/<id>/opdracht.json`:
//!
//! - `versie`: one upper-case letter `A`-`Z`. A lone opdracht may have one without a group.
//! - `versieGroep`: the id of the opdracht that started the group; every version carries it, the
//!   first one too. A version in a group must have a `versie`.
//!
//! Letters are unique within a group (versions in other vakken count, decision 155) and never
//! move: deleting a version leaves the others as they are. "Versie toevoegen" gives the letter
//! after the highest in the group (decision 152); a lone opdracht keeps a letter it already has
//! and one without becomes `A` (decision 153).
//!
//! The write guard ([`guard_opdracht_write`], called from `rubrics::guard_write`) refuses a bad
//! value or a taken letter, and the first opdracht saved with a `versie` raises `minAppVersion`
//! to [`VERSIES_MIN_APP_VERSION`]: the 0.44 edit modal rebuilds `opdracht.json` from its form and
//! would drop both fields.

use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::opdracht_images::{self, check_opdracht_id};
use crate::paths::RelPath;
use crate::rights::{self, Session};
use crate::storage::{Expect, Storage, stamp_meta};

pub(crate) const VERSIE_FIELD: &str = "versie";
pub(crate) const VERSIE_GROEP_FIELD: &str = "versieGroep";
/// The first opdracht with a `versie` raises `minAppVersion` to this (decision 156).
pub(crate) const VERSIES_MIN_APP_VERSION: &str = "0.45.0";

fn refuse(message: String) -> Error {
    Error::InvalidArgument { message }
}

/// The value of `field`, with `null` read as absent.
fn field<'a>(value: &'a Value, field: &str) -> Option<&'a Value> {
    value.get(field).filter(|v| !v.is_null())
}

/// The opdracht's letter when it is a valid one.
pub(crate) fn letter_of(value: &Value) -> Option<char> {
    let s = field(value, VERSIE_FIELD)?.as_str()?;
    let mut chars = s.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) if c.is_ascii_uppercase() => Some(c),
        _ => None,
    }
}

/// The opdracht's group id, when it has one (not checked).
pub(crate) fn group_of(value: &Value) -> Option<&str> {
    field(value, VERSIE_GROEP_FIELD)?.as_str()
}

/// Whether the opdracht carries a `versie` at all (valid or not).
pub(crate) fn has_versie(value: &Value) -> bool {
    field(value, VERSIE_FIELD).is_some()
}

/// What is wrong with the opdracht's `versie` and `versieGroep` on their own, in Dutch.
pub(crate) fn versie_problem(value: &Value) -> Option<String> {
    if let Some(v) = field(value, VERSIE_FIELD)
        && letter_of(value).is_none()
    {
        return Some(format!(
            "Versie moet één hoofdletter A tot en met Z zijn, niet {v}."
        ));
    }
    let group = field(value, VERSIE_GROEP_FIELD)?;
    let Some(group) = group.as_str().filter(|g| check_opdracht_id(g).is_ok()) else {
        return Some(format!("versieGroep is geen geldige opdracht-id: {group}."));
    };
    if !has_versie(value) {
        return Some(format!(
            "Deze opdracht hoort bij versiegroep {group} en heeft dus een versieletter nodig."
        ));
    }
    None
}

/// The letter "Versie toevoegen" gives after `taken`: the one after the highest, `A` when none
/// is taken, `None` after `Z` (decision 152).
pub(crate) fn next_letter(taken: impl IntoIterator<Item = char>) -> Option<char> {
    match taken.into_iter().max() {
        None => Some('A'),
        Some('Z') => None,
        Some(c) => char::from_u32(c as u32 + 1),
    }
}

/// A free letter to suggest after `taken` ("bijvoorbeeld D"): the next one, else the first gap.
fn suggest(taken: &[char]) -> Option<char> {
    next_letter(taken.iter().copied()).or_else(|| ('A'..='Z').find(|c| !taken.contains(c)))
}

/// The letters of group `group` among `all` (every `opdracht.json`), without opdracht `skip`.
pub(crate) fn group_letters(all: &[Value], group: &str, skip: Option<&str>) -> Vec<char> {
    let mut out: Vec<char> = all
        .iter()
        .filter(|o| group_of(o) == Some(group))
        .filter(|o| skip.is_none() || o.get("id").and_then(Value::as_str) != skip)
        .filter_map(letter_of)
        .collect();
    out.sort_unstable();
    out
}

/// The refusal for opdracht `id` taking a letter another version of its group has.
fn duplicate_problem(all: &[Value], id: &str, value: &Value) -> Option<String> {
    let (group, letter) = (group_of(value)?, letter_of(value)?);
    let taken = group_letters(all, group, Some(id));
    if !taken.contains(&letter) {
        return None;
    }
    Some(match suggest(&taken) {
        Some(free) => format!(
            "Versie {letter} bestaat al in deze groep. Kies een andere letter, bijvoorbeeld {free}."
        ),
        None => format!("Versie {letter} bestaat al in deze groep en er is geen letter meer vrij."),
    })
}

/// `opdrachten/<id>/opdracht.json` (folder and file name in any ASCII case): the id.
pub(crate) fn opdracht_json_id(rel: &str) -> Option<&str> {
    let id = rights::opdracht_of(rel)?;
    let file = rel.rsplit('/').next()?;
    (rel.matches('/').count() == 2 && file.eq_ignore_ascii_case("opdracht.json")).then_some(id)
}

/// The write guard for `opdrachten/<id>/opdracht.json`: refuses a bad `versie`/`versieGroep` or
/// a letter taken in the group. Returns whether the write carries a `versie` (the caller raises
/// `minAppVersion`).
pub(crate) fn guard_opdracht_write(storage: &Storage, id: &str, value: &Value) -> Result<bool> {
    if let Some(problem) = versie_problem(value) {
        return Err(refuse(problem));
    }
    if group_of(value).is_some() {
        let all = read_all_others(storage, id)?;
        if let Some(problem) = duplicate_problem(&all, id, value) {
            return Err(refuse(problem));
        }
    }
    Ok(has_versie(value))
}

/// Every `opdracht.json` but `except`'s, fail-closed (review 1.0 n25): one that does not read
/// (tampered, corrupt) refuses, since its letter would be given out again. `except` itself is
/// left out: its own letter never counts against it, and a restore may replace an unreadable one.
fn read_all_others(storage: &Storage, except: &str) -> Result<Vec<Value>> {
    let mut out = Vec::new();
    for id in storage.list_dir(&RelPath::parse("opdrachten")?, true)? {
        if id.eq_ignore_ascii_case(except) || check_opdracht_id(&id).is_err() {
            continue;
        }
        match storage.read_json(&opdracht_json(&id)?) {
            Ok(Some(v)) if !v.is_null() => out.push(v),
            Ok(_) => {}
            Err(Error::Tampered { .. } | Error::CorruptJson { .. }) => {
                return Err(refuse(format!(
                    "Opdracht {id} is onleesbaar, dus is niet te zien welke versieletters vrij \
                     zijn. Herstel het bestand via Gegevenscontrole."
                )));
            }
            Err(e) => return Err(e),
        }
    }
    Ok(out)
}

fn opdracht_json(id: &str) -> Result<RelPath> {
    opdracht_images::folder(id)?.join("opdracht.json")
}

/// A new opdracht id (`opdracht_<ms>`, as the UI makes them) whose folder does not exist yet, at
/// or after `at`. The `opdracht.json` write with `Expect::Missing` is what claims it.
pub(crate) fn free_id(storage: &Storage, at: SystemTime, skip: u128) -> Result<String> {
    let ms = at.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis());
    for n in ms + skip..ms + skip + 1000 {
        let id = format!("opdracht_{n}");
        if storage.read_json(&opdracht_json(&id)?)?.is_none()
            && storage
                .list_dir(&opdracht_images::folder(&id)?, false)?
                .is_empty()
        {
            return Ok(id);
        }
    }
    Err(refuse("Geen vrije opdracht-id gevonden.".into()))
}

/// What "Versie toevoegen" did.
#[derive(Debug, Clone)]
pub struct VersionAdded {
    /// The source opdracht as saved (with its letter and the group), when it changed.
    pub source: Option<Value>,
    /// The new version's `opdracht.json`.
    pub opdracht: Value,
}

/// "Versie toevoegen" on opdracht `id` (decisions 150-155): a full copy (Typst files, images,
/// observaties, metadata, the name as it is) with the letter after the highest in the group. A
/// lone opdracht first joins a new group named after its own id, keeping its letter or becoming
/// `A`. Checked as the session's own writes (vak, gast); refused after `Z`.
pub fn add_version(
    storage: &Storage,
    session: Option<&Session>,
    id: &str,
    at: SystemTime,
) -> Result<VersionAdded> {
    add_version_with(storage, session, id, at, |_| {})
}

/// [`add_version`] with a hook that runs right before the source joins the group (tests).
fn add_version_with(
    storage: &Storage,
    session: Option<&Session>,
    id: &str,
    at: SystemTime,
    before_join: impl FnOnce(&Storage),
) -> Result<VersionAdded> {
    check_opdracht_id(id)?;
    rights::check_opdracht_folder(storage, session, id)?;
    // One "Versie toevoegen" at a time on this PC: the letter is picked from a read of every
    // opdracht, so two calls on the same group could both pick it (review 52 m4). Across PCs
    // Gegevenscontrole reports a duplicate letter.
    static ONE_AT_A_TIME: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE_AT_A_TIME
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let user = session.map(|s| s.user_id.as_str());
    let source_rel = opdracht_json(id)?;
    let Some(read) = storage.read_json_versioned(&source_rel)? else {
        return Err(refuse("Opdracht niet gevonden.".into()));
    };
    let Value::Object(source) = read.data.clone() else {
        return Err(refuse("Opdracht niet gevonden.".into()));
    };
    if let Some(problem) = versie_problem(&read.data) {
        return Err(refuse(problem));
    }

    // The group: the source's own, or a new one named after the source.
    // `versie_problem` passed, so a source in a group has a letter.
    let own = letter_of(&read.data).unwrap_or('A');
    let (group, saved_source) = match group_of(&read.data) {
        Some(g) => (g.to_owned(), None),
        None => {
            let mut joined = source.clone();
            joined.insert(VERSIE_FIELD.into(), Value::String(own.to_string()));
            joined.insert(VERSIE_GROEP_FIELD.into(), Value::String(id.to_owned()));
            (id.to_owned(), Some(joined))
        }
    };

    let all = read_all_others(storage, id)?;
    let mut taken = group_letters(&all, &group, Some(id));
    taken.push(own);
    let Some(letter) = next_letter(taken.iter().copied()) else {
        return Err(refuse(
            "Deze groep heeft al een Versie Z; er kan geen versie meer bij.".into(),
        ));
    };

    let joined = match saved_source {
        Some(joined) => {
            let joined = stamp_meta(joined, Some(&read.data), user, at);
            rights::check_json_write(storage, session, &source_rel, Some(&joined))?;
            Some(joined)
        }
        None => None,
    };

    let mut copy: Map<String, Value> = source;
    copy.remove("_meta");
    copy.insert(VERSIE_FIELD.into(), Value::String(letter.to_string()));
    copy.insert(VERSIE_GROEP_FIELD.into(), Value::String(group));
    // `opdracht.json` first claims the id (as copy_to_sectie); a failure after it removes the
    // folder. Another PC may claim the same id between the check and the write: try the next.
    let mut skip = 0;
    let (new_id, copy) = loop {
        let new_id = free_id(storage, at, skip)?;
        let mut c = copy.clone();
        c.insert("id".into(), Value::String(new_id.clone()));
        let c = stamp_meta(c, None, user, at);
        let rel = opdracht_json(&new_id)?;
        rights::check_json_write(storage, session, &rel, Some(&c))?;
        match storage.write_json(&rel, &c, Expect::Missing) {
            Ok(_) => break (new_id, c),
            Err(Error::Conflict { .. }) if skip < 20 => skip += 1,
            Err(e) => return Err(e),
        }
    };
    // The source joins the group last (review 52 m5): a failure before it leaves the source as
    // it was, a failure of it removes the copy again.
    let source_out = opdracht_images::copy(storage, id, &new_id).map(|()| before_join(storage));
    let source_out = source_out.and_then(|()| match joined {
        Some(joined) => storage
            .write_json(&source_rel, &joined, Expect::Hash(&read.hash))
            .map(|_| Some(joined)),
        None => Ok(None),
    });
    let source_out = match source_out {
        Ok(out) => out,
        Err(e) => {
            if let Err(undo) = opdracht_images::delete_all(storage, &new_id) {
                tracing::warn!("version {new_id} not removed after a failed add: {undo}");
            }
            return Err(e);
        }
    };
    tracing::info!("opdracht {id}: version {letter} added as {new_id}");
    Ok(VersionAdded {
        source: source_out,
        opdracht: copy,
    })
}

#[cfg(test)]
mod tests;
