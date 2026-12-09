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

use super::{Target, authorize, check_own_sectie, invalid, vak_codes};
use crate::auth::{Auth, Check};
use crate::error::{Error, Result};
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

/// An id from the UI is one path segment: `..` and separators are refused (review 50 m7).
fn segment(id: &str) -> Result<&str> {
    if id.is_empty() || id.contains(['/', '\\']) || id == "." || id == ".." {
        return Err(Error::InvalidPath {
            path: id.to_owned(),
            reason: "geen geldige id",
        });
    }
    Ok(id)
}

fn rubric_json(id: &str) -> Result<RelPath> {
    RelPath::parse(RUBRICS_DIR)?.join(&format!("{}.json", segment(id)?))
}

fn obs_json(id: &str) -> Result<RelPath> {
    RelPath::parse("observaties")?.join(&format!("{}.json", segment(id)?))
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

/// Removes the links to `missing` observaties, at the top and in every category.
fn drop_missing(rubric: &mut Map<String, Value>, missing: &[String]) {
    if missing.is_empty() {
        return;
    }
    let strip = |m: &mut Map<String, Value>| {
        if let Some(Value::Array(list)) = m.get_mut("obs_ids") {
            list.retain(|x| x.as_str().is_none_or(|id| !missing.iter().any(|g| g == id)));
        }
    };
    strip(rubric);
    if let Some(Value::Array(cats)) = rubric.get_mut("categories") {
        for c in cats.iter_mut().filter_map(Value::as_object_mut) {
            strip(c);
        }
    }
}

/// A rubric id as the UI makes them (`domain/rubric.ts` `makeId`): `rubric-<ms in base 36>`
/// and two more base-36 digits, here the attempt `n` (`00`, `01`, …) so that copies within one
/// millisecond differ.
fn new_rubric_id(at: SystemTime, n: u32) -> String {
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
    let suffix: String = [n / 36 % 36, n % 36]
        .iter()
        .map(|d| char::from_digit(*d, 36).unwrap_or('0'))
        .collect();
    format!("rubric-{base36}{suffix}")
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
    // Read and check the source before the PIN: a bad source costs no PIN attempt.
    let Some(Value::Object(source)) = storage.read_json(&rubric_json(from_id)?)? else {
        return Err(invalid("Rubric niet gevonden."));
    };
    check_own_sectie(auth, &vak_codes(&Value::Object(source.clone())), "rubrics")?;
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
    let linked = rubric_obs_ids(&Value::Object(source.clone()));
    let mut copy = source;
    copy.remove("_meta");
    copy.insert("subject".into(), Value::String(target.vak.to_owned()));
    let (mut shared, mut dropped) = (0, 0);
    if !share {
        dropped = linked.len();
        drop_links(&mut copy);
    }
    let teacher = target.teacher_id;
    // Order (review 50 m2): the observaties first, since the copy's links must fit its vak when
    // the rubric is written; a link to a missing observatie is dropped and counted. A failure
    // after a share leaves that vak on the observatie (harmless: the target teacher may use it,
    // and it is what the gast asked for); the rubric itself is written last, all at once.
    let written = storage.as_teacher(|| {
        if share {
            let mut missing = Vec::new();
            for id in &linked {
                if add_vak(storage, id, &codes, teacher, at)?.is_some() {
                    shared += 1;
                } else {
                    missing.push(id.clone());
                }
            }
            dropped = missing.len();
            drop_missing(&mut copy, &missing);
        }
        // A fresh id, unique even within one millisecond: claimed with `Expect::Missing`.
        for n in 0..100u32 {
            let new_id = new_rubric_id(at, n);
            let mut c = copy.clone();
            c.insert("id".into(), Value::String(new_id.clone()));
            let c = stamp_meta(c, None, Some(teacher), at);
            match storage.write_json(&rubric_json(&new_id)?, &c, Expect::Missing) {
                Ok(_) => return Ok(c),
                Err(crate::error::Error::Conflict { .. }) => continue,
                Err(e) => return Err(e),
            }
        }
        Err(invalid(
            "Geen vrij rubric-id gevonden; probeer het opnieuw.",
        ))
    })?;
    let copy = written;
    let new_id = copy.get("id").and_then(Value::as_str).unwrap_or_default();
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
    let Some(source) = storage.read_json(&obs_json(obs_id)?)? else {
        return Err(invalid("Observatie niet gevonden."));
    };
    check_own_sectie(auth, &vak_codes(&source), "observaties")?;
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
