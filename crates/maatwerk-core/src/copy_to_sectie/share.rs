// SPDX-License-Identifier: AGPL-3.0-or-later

//! Sharing across vakken (step 50c, PLAN-2 decisions 139-140), beside the opdracht copy: a gast
//! copies a rubric to another sectie, or lets another vak use one of its observaties. Both run
//! the checks of "Kopieer naar…" (`authorize`: gast session, PIN and throttle of a teacher of the
//! target vak) and write as that teacher for this one operation.
//!
//! - A rubric copy is a new `rubrics/<id>.json` with the target `subject`, written by the target
//!   teacher. Its linked observaties (`obs_ids`, at the top and per category) are either shared
//!   with the target vak (their `subjects` gain its codes) or dropped from the copy.
//! - Sharing an observatie adds the target vak's codes (wiskunde: the picked variants) to its
//!   existing `subjects` list. No data-format change; the ordinary write guards apply (a vak a
//!   linked test or rubric uses cannot be removed again, `locks::guard_obs`), and every write is
//!   compare-and-swap on the hash just read.

use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde_json::{Map, Value};

use super::{Target, authorize, invalid};
use crate::auth::{Auth, Check};
use crate::error::Result;
use crate::paths::RelPath;
use crate::rubrics::RUBRICS_DIR;
use crate::storage::{Expect, Storage, stamp_meta};

/// What a rubric copy did.
#[derive(Debug, Clone)]
pub struct RubricCopied {
    /// The target teacher's PIN check; anything but `Ok` copied nothing.
    pub check: Check,
    /// The new rubric, when copied.
    pub rubric: Option<Value>,
    /// Linked observaties now also of the target vak (`share`), or left out of the copy.
    pub shared_observaties: usize,
    pub dropped_observaties: usize,
}

/// What sharing an observatie did.
#[derive(Debug, Clone)]
pub struct ObsShared {
    pub check: Check,
    /// The observatie as written, when shared.
    pub observatie: Option<Value>,
}

fn rubric_json(id: &str) -> Result<RelPath> {
    RelPath::parse(RUBRICS_DIR)?.join(&format!("{id}.json"))
}

fn obs_json(id: &str) -> Result<RelPath> {
    RelPath::parse("observaties")?.join(&format!("{id}.json"))
}

/// The ids in `v[key]` (strings only).
fn ids(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|x| x.as_str().map(str::to_owned))
        .collect()
}

/// Every observatie a rubric links (`obs_ids` at the top and per category), once each, in order.
fn rubric_obs_ids(rubric: &Value) -> Vec<String> {
    let mut out = ids(rubric, "obs_ids");
    for c in rubric
        .get("categories")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        out.extend(ids(c, "obs_ids"));
    }
    let mut seen = std::collections::BTreeSet::new();
    out.retain(|id| seen.insert(id.clone()));
    out
}

/// The rubric without links: `obs_ids` emptied at the top and in every category.
fn drop_links(rubric: &mut Map<String, Value>) {
    if rubric.contains_key("obs_ids") {
        rubric.insert("obs_ids".into(), Value::Array(vec![]));
    }
    if let Some(Value::Array(cats)) = rubric.get_mut("categories") {
        for c in cats.iter_mut().filter_map(Value::as_object_mut) {
            if c.contains_key("obs_ids") {
                c.insert("obs_ids".into(), Value::Array(vec![]));
            }
        }
    }
}

/// A rubric id as the UI makes them (`domain/rubric.ts` `makeId`): `rubric-<ms in base 36>`.
fn new_rubric_id(at: SystemTime) -> String {
    let mut ms = at.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let mut digits = Vec::new();
    loop {
        let d = u32::try_from(ms % 36).unwrap_or(0);
        digits.push(char::from_digit(d, 36).unwrap_or('0'));
        ms /= 36;
        if ms == 0 {
            break;
        }
    }
    let base36: String = digits.into_iter().rev().collect();
    format!("rubric-{base36}00")
}

/// Adds `codes` to observatie `id`'s `subjects` (the older single `subject` becomes the list),
/// written as the current writer with compare-and-swap. `Ok(None)`: the observatie is missing.
/// Unchanged when every code is there already.
fn add_vak(
    storage: &Storage,
    id: &str,
    codes: &[String],
    by: &str,
    at: SystemTime,
) -> Result<Option<Value>> {
    let rel = obs_json(id)?;
    let Some(read) = storage.read_json_versioned(&rel)? else {
        return Ok(None);
    };
    let Value::Object(mut obs) = read.data.clone() else {
        return Err(invalid("Deze observatie is geen geldig bestand."));
    };
    let mut subjects = ids(&read.data, "subjects");
    if subjects.is_empty()
        && let Some(s) = read.data.get("subject").and_then(Value::as_str)
    {
        subjects.push(s.to_owned());
    }
    let before = subjects.len();
    for c in codes {
        if !subjects.iter().any(|s| s.eq_ignore_ascii_case(c)) {
            subjects.push(c.clone());
        }
    }
    if subjects.len() == before && read.data.get("subjects").is_some() {
        return Ok(Some(read.data));
    }
    obs.insert("subjects".into(), Value::from(subjects));
    let obs = stamp_meta(obs, Some(&read.data), Some(by), at);
    storage.write_json(&rel, &obs, Expect::Hash(&read.hash))?;
    Ok(Some(obs))
}

/// Copies rubric `from_id` to the target sectie as the target teacher. `share`: the linked
/// observaties also get the target vak (else the copy drops the links).
pub fn copy_rubric_to_sectie(
    storage: &Storage,
    auth: &Auth,
    from_id: &str,
    target: &Target<'_>,
    share: bool,
    now: Instant,
    at: SystemTime,
) -> Result<RubricCopied> {
    let codes = match authorize(storage, auth, target, "kopieert een rubric", now)? {
        Ok(codes) => codes,
        Err(check) => {
            return Ok(RubricCopied {
                check,
                rubric: None,
                shared_observaties: 0,
                dropped_observaties: 0,
            });
        }
    };
    let Some(Value::Object(source)) = storage.read_json(&rubric_json(from_id)?)? else {
        return Err(invalid("Rubric niet gevonden."));
    };
    let linked = rubric_obs_ids(&Value::Object(source.clone()));
    let new_id = new_rubric_id(at);
    let mut copy = source;
    copy.remove("_meta");
    copy.insert("id".into(), Value::String(new_id.clone()));
    copy.insert("subject".into(), Value::String(target.vak.to_owned()));
    let (mut shared, mut dropped) = (0, 0);
    if !share {
        dropped = linked.len();
        drop_links(&mut copy);
    }
    let copy = stamp_meta(copy, None, Some(target.teacher_id), at);
    let teacher = target.teacher_id;
    storage.as_teacher(|| {
        // The observaties first: the copy's links must fit its vak when the rubric is written.
        if share {
            for id in &linked {
                if add_vak(storage, id, &codes, teacher, at)?.is_some() {
                    shared += 1;
                }
            }
        }
        storage.write_json(&rubric_json(&new_id)?, &copy, Expect::Missing)?;
        Ok(())
    })?;
    tracing::info!(
        "rubric {from_id} copied to {} as {new_id} by {teacher} (gast; {shared} observaties shared)",
        target.vak
    );
    Ok(RubricCopied {
        check: Check::Ok,
        rubric: Some(copy),
        shared_observaties: shared,
        dropped_observaties: dropped,
    })
}

/// "Ook gebruiken in mijn vak…": observatie `obs_id` also becomes the target vak's, written by
/// the target teacher.
pub fn share_observatie_with_sectie(
    storage: &Storage,
    auth: &Auth,
    obs_id: &str,
    target: &Target<'_>,
    now: Instant,
    at: SystemTime,
) -> Result<ObsShared> {
    let codes = match authorize(storage, auth, target, "deelt een observatie", now)? {
        Ok(codes) => codes,
        Err(check) => {
            return Ok(ObsShared {
                check,
                observatie: None,
            });
        }
    };
    let teacher = target.teacher_id;
    let written = storage.as_teacher(|| add_vak(storage, obs_id, &codes, teacher, at))?;
    let Some(obs) = written else {
        return Err(invalid("Observatie niet gevonden."));
    };
    tracing::info!(
        "observatie {obs_id} shared with {} by {teacher} (gast)",
        target.vak
    );
    Ok(ObsShared {
        check: Check::Ok,
        observatie: Some(obs),
    })
}

#[cfg(test)]
mod tests;
