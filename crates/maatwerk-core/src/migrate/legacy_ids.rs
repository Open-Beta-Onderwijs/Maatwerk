// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli rename-ids`: gives the exams and groups that still have a v1 id (a title slug,
//! `nat-toets-h1-krachten-2025-2026`, `3a-nat-2025-2026`) the opaque id the app makes today
//! (`toets-<ms base 36>-<6 random>`, `groep-…`, ADR-0003 C10, `ui/src/domain/ids.ts`). An
//! admin tool, run once on the plain offline copy before the cutover to format v4.
//!
//! Like [`super::devtools`] it writes a **new** folder and never changes the source. In the copy:
//!
//! - `<year>/exams/<old>.json` -> `<year>/exams/<new>.json` with `id` = new; every exam's
//!   `parent_id` that names a renamed exam of that year follows;
//! - `<year>/groups/<old>.json` -> `<year>/groups/<new>.json` with `id` = new (nothing refers to
//!   a group id: the CSV import matches groups by name);
//! - every score file of that year (`<year>/scores/<vak>/*.json`) gets the new key in `scores`,
//!   `observations`, `overrides` and `po`, in the same place in the object (the key order sets
//!   the order of a student's attempts);
//! - everything else is copied byte for byte (snapshots too: the v4 migration replaces them).
//!
//! A rewritten file keeps the stamp state it had: a valid stamp is renewed, a missing or wrong
//! one stays missing or wrong, so Gegevenscontrole reports the same things. An exam or group
//! whose `id` is not its file name (a conflict copy, a misplaced file) is left alone and reported.
//!
//! The copy is then checked: Gegevenscontrole gives the same number of findings of each kind, and
//! every year and vak gives exactly the same numbers ([`crate::numbers::vak_numbers`]) once the
//! new ids are mapped back to the old ones. Any difference is an error: do not use the copy.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use serde_json::{Map, Value};
use time::OffsetDateTime;

use super::v4::CLAIM_FILE;
use super::{folder_version, walk_all};
use crate::error::{Error, Result};
use crate::integrity::{self, StampState};
use crate::paths::is_year_name;
use crate::storage::Storage;
use crate::storage::atomic::write_atomic;
use crate::vault::KEY_FILE;

/// The score file fields keyed by exam id (`docs/reference/data-files.md`, `-v3.md`).
const SCORE_FIELDS: [&str; 4] = ["scores", "observations", "overrides", "po"];

/// One renamed exam or group.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Renamed {
    pub year: String,
    /// `toets` or `groep`.
    pub kind: &'static str,
    pub old: String,
    pub new: String,
    /// The exam's `title` or the group's `name`.
    pub label: String,
}

/// What [`rename_legacy_ids`] did (or, without an output folder, would do).
#[derive(Debug, Default, PartialEq, Eq)]
pub struct RenameReport {
    pub renamed: Vec<Renamed>,
    /// Files written to the output folder (0 for a dry run).
    pub files: usize,
    /// Files whose content changed (renamed or with a reference rewritten).
    pub rewritten: usize,
    /// Things to look at (English, for the admin running the tool).
    pub notes: Vec<String>,
    /// The year/vak pairs whose numbers were compared.
    pub checked: Vec<(String, String)>,
}

/// An id the app makes today: `<prefix>-<base 36>-<6 base 36>`.
pub fn is_opaque(id: &str, prefix: &str) -> bool {
    let b36 = |s: &str| {
        !s.is_empty()
            && s.bytes()
                .all(|c| c.is_ascii_digit() || c.is_ascii_lowercase())
    };
    id.strip_prefix(prefix)
        .and_then(|rest| rest.strip_prefix('-'))
        .and_then(|rest| rest.split_once('-'))
        .is_some_and(|(time, random)| b36(time) && b36(random) && random.len() == 6)
}

/// Renames the legacy ids of the plain v3 folder `src` into the new folder `out` (missing or
/// empty) and checks the copy. With `out` = `None` only plans: the report lists the renames (the
/// new ids of a dry run are examples; a real run draws new ones).
pub fn rename_legacy_ids(
    src: &Path,
    out: Option<&Path>,
    now: OffsetDateTime,
) -> Result<RenameReport> {
    let version = folder_version(src)?;
    if version != 3 {
        return Err(invalid(format!(
            "{} is not a plain v3 folder (schema_version {version}); run this on the plain \
             offline copy before Maatwerk 0.33 converts it (or `decrypt` a v4 folder first)",
            src.display()
        )));
    }
    if src.join(KEY_FILE).exists() || src.join(CLAIM_FILE).exists() {
        return Err(invalid(format!(
            "{} is half-converted to format v4 ({KEY_FILE} or {CLAIM_FILE}); let the app finish \
             it and use `decrypt`, or start again from the plain copy",
            src.display()
        )));
    }
    let files = walk_all(src).map_err(|e| Error::io(".", e))?;
    let mut report = RenameReport::default();
    let maps = plan(src, &files, now, &mut report)?;
    let Some(out) = out else {
        return Ok(report);
    };
    super::devtools::check_out(out)?;
    for rel in &files {
        let bytes = fs::read(path_of(src, rel)).map_err(|e| Error::io(rel, e))?;
        let (to, bytes) = match rewrite(rel, &bytes, &maps)? {
            Some((to, new_bytes)) => {
                report.rewritten += 1;
                (to, new_bytes)
            }
            None => (rel.clone(), bytes),
        };
        write_atomic(&path_of(out, &to), &bytes).map_err(|e| Error::io(&to, e))?;
        report.files += 1;
    }
    report.checked = verify(src, out, &report.renamed)?;
    Ok(report)
}

/// Per year: the exam and group renames (old id -> new id), and the new names of the conflict
/// copies of renamed files (old file stem -> new file stem).
#[derive(Default)]
struct YearMap {
    exams: BTreeMap<String, String>,
    groups: BTreeMap<String, String>,
    exam_copies: BTreeMap<String, String>,
    group_copies: BTreeMap<String, String>,
}

fn plan(
    src: &Path,
    files: &[String],
    now: OffsetDateTime,
    report: &mut RenameReport,
) -> Result<BTreeMap<String, YearMap>> {
    let mut taken: BTreeSet<String> = BTreeSet::new();
    let mut entries = vec![];
    // Files whose id is not their name: (year, kind, rel, stem, id).
    let mut copies = vec![];
    for rel in files {
        let parts: Vec<&str> = rel.split('/').collect();
        let [year, dir, name] = parts[..] else {
            continue;
        };
        let kind = match dir {
            "exams" => "toets",
            "groups" => "groep",
            _ => continue,
        };
        let Some(stem) = name.strip_suffix(".json") else {
            continue;
        };
        if !is_year_name(year) {
            continue;
        }
        taken.insert(stem.to_owned());
        if is_opaque(stem, kind) {
            continue;
        }
        let value = read_json(src, rel)?;
        let id = value.get("id").and_then(Value::as_str).unwrap_or_default();
        if id != stem {
            copies.push((
                year.to_owned(),
                kind,
                rel.clone(),
                stem.to_owned(),
                id.to_owned(),
            ));
            continue;
        }
        let label_key = if kind == "toets" { "title" } else { "name" };
        let label = value
            .get(label_key)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned();
        entries.push((year.to_owned(), kind, stem.to_owned(), label));
    }
    let start = u64::try_from(now.unix_timestamp_nanos() / 1_000_000).unwrap_or(0);
    let mut maps: BTreeMap<String, YearMap> = BTreeMap::new();
    for (i, (year, kind, old, label)) in entries.into_iter().enumerate() {
        let new = loop {
            let id = format!("{kind}-{}-{}", base36(start + i as u64), random6()?);
            if taken.insert(id.clone()) {
                break id;
            }
        };
        let map = maps.entry(year.clone()).or_default();
        let into = if kind == "toets" {
            &mut map.exams
        } else {
            &mut map.groups
        };
        into.insert(old.clone(), new.clone());
        report.renamed.push(Renamed {
            year,
            kind,
            old,
            new,
            label,
        });
    }
    // A OneDrive conflict copy (`<id>-PC.json`, `<id> (2).json`) of a renamed file follows it
    // (`<new>-PC.json`), so it stays a conflict copy of that file; any other file whose id is
    // not its name is left alone.
    for (year, kind, rel, stem, id) in copies {
        let suffix = stem
            .strip_prefix(id.as_str())
            .filter(|s| !id.is_empty() && (s.starts_with('-') || s.starts_with(" (")));
        let map = maps.entry(year).or_default();
        let (ids, copies) = if kind == "toets" {
            (&map.exams, &mut map.exam_copies)
        } else {
            (&map.groups, &mut map.group_copies)
        };
        match (suffix, ids.get(&id)) {
            (Some(suffix), Some(new)) => {
                copies.insert(stem.clone(), format!("{new}{suffix}"));
            }
            (Some(_), None) => {} // a conflict copy of a file that keeps its id
            (None, _) => report.notes.push(format!(
                "{rel}: its id ({id:?}) is not its file name; left as it is, Gegevenscontrole \
                 reports it"
            )),
        }
    }
    Ok(maps)
}

/// The new path and bytes of `rel` when the rename changes it, else `None` (copied as it is).
fn rewrite(
    rel: &str,
    bytes: &[u8],
    maps: &BTreeMap<String, YearMap>,
) -> Result<Option<(String, Vec<u8>)>> {
    let parts: Vec<&str> = rel.split('/').collect();
    let Some(map) = parts.first().and_then(|y| maps.get(*y)) else {
        return Ok(None);
    };
    let Some(name) = parts.last().and_then(|n| n.strip_suffix(".json")) else {
        return Ok(None);
    };
    let edit = |change: &dyn Fn(&mut Map<String, Value>) -> bool| -> Result<Option<Vec<u8>>> {
        let Ok(Value::Object(mut obj)) = serde_json::from_slice::<Value>(bytes) else {
            return Ok(None); // not an object: copied, Gegevenscontrole reports it
        };
        let state = integrity::check(&Value::Object(obj.clone()));
        if !change(&mut obj) {
            return Ok(None);
        }
        Ok(Some(written(Value::Object(obj), state)))
    };
    let renamed = |ids: &BTreeMap<String, String>, copies: &BTreeMap<String, String>| {
        ids.get(name)
            .or_else(|| copies.get(name))
            .map(|new| format!("{}/{new}.json", parts[..parts.len() - 1].join("/")))
    };
    let out = match parts[..] {
        [_, "exams", _] => {
            let to = renamed(&map.exams, &map.exam_copies);
            // Only a renamed file (or its conflict copy) changes `id`.
            let keys: &[&str] = if to.is_some() {
                &["id", "parent_id"]
            } else {
                &["parent_id"]
            };
            let changed = edit(&|obj| {
                let mut changed = false;
                for &key in keys {
                    let new = obj
                        .get(key)
                        .and_then(Value::as_str)
                        .and_then(|old| map.exams.get(old));
                    if let Some(new) = new.cloned() {
                        obj.insert(key.into(), Value::String(new));
                        changed = true;
                    }
                }
                changed
            })?;
            changed.map(|b| (to.unwrap_or_else(|| rel.to_owned()), b))
        }
        [_, "groups", _] => match renamed(&map.groups, &map.group_copies) {
            Some(to) => edit(&|obj| {
                let new = obj
                    .get("id")
                    .and_then(Value::as_str)
                    .and_then(|old| map.groups.get(old))
                    .cloned();
                if let Some(new) = new {
                    obj.insert("id".into(), Value::String(new));
                }
                true // the file moves either way
            })?
            .map(|b| (to, b)),
            None => None,
        },
        [_, "scores", _, _] => edit(&|obj| {
            let mut changed = false;
            for field in SCORE_FIELDS {
                if let Some(Value::Object(by_exam)) = obj.get_mut(field)
                    && by_exam.keys().any(|k| map.exams.contains_key(k))
                {
                    let old = std::mem::take(by_exam);
                    for (k, v) in old {
                        let k = map.exams.get(&k).cloned().unwrap_or(k);
                        by_exam.insert(k, v);
                    }
                    changed = true;
                }
            }
            changed
        })?
        .map(|b| (rel.to_owned(), b)),
        _ => None,
    };
    Ok(out)
}

/// The file text for `value`, with the stamp state the original had (`_meta.hash` as it was when
/// it was missing or wrong; renewed when it was valid).
/// A wrong hash stays wrong: it was not made for the old content, so not for the new one.
fn written(value: Value, state: StampState) -> Vec<u8> {
    if state == StampState::Ok {
        return integrity::stamped_text(&value).1.into_bytes();
    }
    let mut text = crate::jsonfmt::to_js_json(&value);
    text.push('\n');
    text.into_bytes()
}

/// Checks the copy `out` against `src`: the same Gegevenscontrole finding kinds and counts, the
/// same numbers for every year and vak once the new ids read as the old ones.
fn verify(src: &Path, out: &Path, renamed: &[Renamed]) -> Result<Vec<(String, String)>> {
    let kinds = |root: &Path| -> Result<BTreeMap<String, usize>> {
        let mut counts = BTreeMap::new();
        for issue in crate::validate::validate(root)?.issues {
            *counts
                .entry(format!("{:?} {:?}", issue.severity, issue.kind))
                .or_default() += 1;
        }
        Ok(counts)
    };
    let (before, after) = (kinds(src)?, kinds(out)?);
    if before != after {
        return Err(invalid(format!(
            "Gegevenscontrole differs on the copy: before {before:?}, after {after:?}; do not \
             use the copy"
        )));
    }
    let back: BTreeMap<&str, &str> = renamed
        .iter()
        .map(|r| (r.new.as_str(), r.old.as_str()))
        .collect();
    let (s_src, s_out) = (Storage::open(src)?, Storage::open(out)?);
    let mut checked = vec![];
    for year in s_src.list_years() {
        for vak in vaks(src, &year)? {
            let a = crate::numbers::vak_numbers(&s_src, &year, &vak).map(to_value);
            let b = crate::numbers::vak_numbers(&s_out, &year, &vak)
                .map(to_value)
                .map(|v| map_back(v, &back));
            let same = match (&a, &b) {
                (Ok(a), Ok(b)) => a == b,
                (Err(a), Err(b)) => a.to_string() == b.to_string(),
                _ => false,
            };
            if !same {
                return Err(invalid(format!(
                    "the numbers of {year} {vak} differ on the copy; do not use the copy"
                )));
            }
            checked.push((year.clone(), vak));
        }
    }
    Ok(checked)
}

/// The vakken of a year: its score folders and its exams' subjects.
fn vaks(src: &Path, year: &str) -> Result<BTreeSet<String>> {
    let mut out = BTreeSet::new();
    if let Ok(entries) = fs::read_dir(src.join(year).join("scores")) {
        for e in entries.flatten() {
            if e.file_type().is_ok_and(|t| t.is_dir())
                && let Ok(name) = e.file_name().into_string()
            {
                out.insert(name);
            }
        }
    }
    for rel in walk_all(&src.join(year).join("exams")).map_err(|e| Error::io(year, e))? {
        if let Ok(v) = serde_json::from_slice::<Value>(
            &fs::read(src.join(year).join("exams").join(&rel)).unwrap_or_default(),
        ) && let Some(s) = v.get("subject").and_then(Value::as_str)
        {
            out.insert(s.to_owned());
        }
    }
    out.retain(|v| {
        !v.is_empty()
            && v.chars()
                .all(|c| c.is_alphanumeric() || c == '-' || c == '_')
    });
    Ok(out)
}

fn to_value(n: crate::numbers::VakNumbers) -> Value {
    serde_json::to_value(n).unwrap_or(Value::Null)
}

/// `v` with every key and string that is a new id replaced by the old one.
fn map_back(v: Value, back: &BTreeMap<&str, &str>) -> Value {
    let swap = |s: String| back.get(s.as_str()).map_or(s, |o| (*o).to_owned());
    match v {
        Value::String(s) => Value::String(swap(s)),
        Value::Array(a) => Value::Array(a.into_iter().map(|x| map_back(x, back)).collect()),
        Value::Object(m) => Value::Object(
            m.into_iter()
                .map(|(k, x)| (swap(k), map_back(x, back)))
                .collect(),
        ),
        other => other,
    }
}

fn read_json(root: &Path, rel: &str) -> Result<Value> {
    let bytes = fs::read(path_of(root, rel)).map_err(|e| Error::io(rel, e))?;
    serde_json::from_slice(&bytes).map_err(|e| Error::CorruptJson {
        path: rel.to_owned(),
        message: e.to_string(),
        hash: crate::storage::hash_hex(&bytes),
    })
}

fn base36(mut n: u64) -> String {
    let mut digits = vec![];
    loop {
        digits.push(char::from_digit((n % 36) as u32, 36).expect("digit"));
        n /= 36;
        if n == 0 {
            break;
        }
    }
    digits.iter().rev().collect()
}

/// Six random base-36 characters, as `randomPart` in `ui/src/domain/v2.ts`.
fn random6() -> Result<String> {
    let mut bytes = [0u8; 6];
    getrandom::fill(&mut bytes).map_err(|_| invalid("no random numbers available".into()))?;
    Ok(bytes
        .iter()
        .map(|b| char::from_digit(u32::from(b % 36), 36).expect("digit"))
        .collect())
}

fn path_of(root: &Path, rel: &str) -> std::path::PathBuf {
    let mut p = root.to_path_buf();
    p.extend(rel.split('/'));
    p
}

fn invalid(message: String) -> Error {
    Error::InvalidArgument { message }
}

#[cfg(test)]
#[path = "legacy_ids_tests.rs"]
mod tests;
