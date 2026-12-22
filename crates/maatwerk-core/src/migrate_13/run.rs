// SPDX-License-Identifier: AGPL-3.0-or-later

//! Carries the plan out (M3 decisions 36, 58, 59, 65-67). The order makes a stop at any point
//! harmless:
//!
//! 1. the plan is made; with an error nothing is written;
//! 2. a claim in [`STATE_FILE`], so two PCs that start together do not both do it;
//! 3. the backup `snapshots/voor-1.3 <date>.zip`;
//! 4. `minAppVersion` 1.3.0: an open 1.2 turns read-only, so nothing changes under the run;
//! 5. the plan is made again from what is there now and stored in [`STATE_FILE`];
//! 6. every file is rewritten from the stored plan, each to a fixed value: a second pass changes
//!    nothing;
//! 7. `schema_version` 5 last, the marker that it is finished.
//!
//! A run that stopped after 5 goes on with the stored plan. Planning again would read files that
//! are half in the new shape and number the exams a second time.

use std::collections::{BTreeMap, BTreeSet};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use time::OffsetDateTime;

use super::{ExamPlan, Folder, GroupPlan, ItemPlan, Plan, derive, plan};
use crate::app_version::MIN_APP_VERSION_FIELD;
use crate::error::{Error, Result};
use crate::ids::text;
use crate::paths::{RelPath, is_year_name};
use crate::storage::{ENCRYPTED_VERSION, Expect, SCHEMA_VERSION, Storage, stamp_meta};

/// The claim, and from step 5 on the plan (encrypted, as every `.json` in `snapshots/`). It
/// stays: a file restored from an older snapshot is converted with it ([`convert`]).
pub(crate) const STATE_FILE: &str = "snapshots/migratie-1.3.json";
/// The oldest app that may write a migrated folder.
pub const MIN_APP_VERSION: &str = "1.3.0";
/// A claim older than this is from a PC that stopped.
const CLAIM_STALE: Duration = Duration::from_secs(30 * 60);
/// How long a claim waits for OneDrive to bring in a competing one, as for the snapshots.
const CLAIM_SETTLE: Duration = Duration::from_secs(45);
const ATTEMPTS: usize = 5;

/// The parts of the run, in order, as the migration screen lists them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    Backup,
    /// `school.json`, the groups and the RTTI texts.
    Vakken,
    Toetsen,
    /// Observaties and opdrachten.
    Items,
    Controle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub step: Step,
    pub done: usize,
    pub total: usize,
}

/// What a finished run did.
#[derive(Debug, Clone, PartialEq)]
pub struct Report {
    /// The name of the backup in `snapshots/`.
    pub backup: String,
    pub plan: Plan,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Outcome {
    /// The folder is in the 1.3 format, or new.
    NotNeeded,
    Done(Box<Report>),
    /// The PC with this name is doing it.
    Busy(String),
    /// The errors of the plan; no data file was changed.
    Blocked(Vec<String>),
    /// The app quit before the first change.
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Claim {
    by: String,
    at_ms: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct State {
    #[serde(skip_serializing_if = "Option::is_none")]
    claim: Option<Claim>,
    #[serde(skip_serializing_if = "Option::is_none")]
    backup: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    plan: Option<Plan>,
}

/// [`STATE_FILE`] with the hash it was read or written with.
struct StateFile {
    state: State,
    hash: Option<String>,
}

impl StateFile {
    fn read(storage: &Storage) -> Result<StateFile> {
        let rel = RelPath::parse(STATE_FILE)?;
        let Some(read) = storage.read_json_versioned(&rel)? else {
            return Ok(StateFile {
                state: State::default(),
                hash: None,
            });
        };
        let state = serde_json::from_value(read.data).map_err(|e| Error::CorruptJson {
            path: STATE_FILE.into(),
            message: e.to_string(),
            hash: read.hash.clone(),
        })?;
        Ok(StateFile {
            state,
            hash: Some(read.hash),
        })
    }

    /// Writes the state if nobody else did meanwhile ([`Error::Conflict`]).
    fn write(&mut self, storage: &Storage) -> Result<()> {
        let value = serde_json::to_value(&self.state).expect("plain data");
        let expect = match &self.hash {
            Some(hash) => Expect::Hash(hash),
            None => Expect::Missing,
        };
        self.hash = Some(storage.write_json(&RelPath::parse(STATE_FILE)?, &value, expect)?);
        Ok(())
    }

    fn release(&mut self, storage: &Storage) -> Result<()> {
        self.state.claim = None;
        self.write(storage)
    }
}

fn schema_version(storage: &Storage) -> Result<Option<u64>> {
    let config = storage.read_json(&RelPath::parse("config.json")?)?;
    Ok(config.and_then(|c| c.get("schema_version")?.as_u64()))
}

/// Whether the folder is still in the 1.2 format.
pub fn needed(storage: &Storage) -> Result<bool> {
    Ok(schema_version(storage)? == Some(ENCRYPTED_VERSION))
}

/// Migrates the folder when it is needed. `who` names this PC in the claim; `wait(d)` waits up to
/// `d` and returns `false` when the app is quitting. Blocking: run it on a background thread.
pub fn run(
    storage: &Storage,
    now: OffsetDateTime,
    who: &str,
    wait: &dyn Fn(Duration) -> bool,
    progress: &mut dyn FnMut(Progress),
) -> Result<Outcome> {
    run_with(storage, now, who, &|| wait(CLAIM_SETTLE), progress)
}

/// [`run`] with the settle wait passed in.
pub(crate) fn run_with(
    storage: &Storage,
    now: OffsetDateTime,
    who: &str,
    settle: &dyn Fn() -> bool,
    progress: &mut dyn FnMut(Progress),
) -> Result<Outcome> {
    match run_claimed(storage, now, who, settle, progress) {
        // Another PC wrote the state between our read and write: it has the claim.
        Err(Error::Conflict { path, .. }) if path == STATE_FILE => {
            let by = StateFile::read(storage)?.state.claim.map(|c| c.by);
            Ok(Outcome::Busy(by.unwrap_or_default()))
        }
        other => other,
    }
}

fn run_claimed(
    storage: &Storage,
    now: OffsetDateTime,
    who: &str,
    settle: &dyn Fn() -> bool,
    progress: &mut dyn FnMut(Progress),
) -> Result<Outcome> {
    if !needed(storage)? {
        return Ok(Outcome::NotNeeded);
    }
    let mut file = StateFile::read(storage)?;
    let now_ms = (now.unix_timestamp_nanos() / 1_000_000) as i64;
    if let Some(claim) = &file.state.claim {
        // Older than the limit, or far ahead (a PC with a wrong clock): not a live claim. One of
        // this PC is from a run that stopped.
        let live = (now_ms - claim.at_ms).unsigned_abs() < CLAIM_STALE.as_millis() as u64;
        if live && claim.by != who {
            return Ok(Outcome::Busy(claim.by.clone()));
        }
    }
    if file.state.plan.is_none() {
        let errors = make_plan(storage)?.errors;
        if !errors.is_empty() {
            return Ok(Outcome::Blocked(errors));
        }
    }

    let claim = Claim {
        by: who.to_owned(),
        at_ms: now_ms,
    };
    file.state.claim = Some(claim.clone());
    file.write(storage)?;
    let go_on = settle();
    let mut file = StateFile::read(storage)?;
    if file.state.claim.as_ref() != Some(&claim) {
        let by = file.state.claim.map(|c| c.by).unwrap_or_default();
        return Ok(if needed(storage)? {
            Outcome::Busy(by)
        } else {
            Outcome::NotNeeded
        });
    }
    if !go_on {
        file.release(storage)?;
        return Ok(Outcome::Stopped);
    }

    let mut report = |step, done, total| progress(Progress { step, done, total });
    report(Step::Backup, 0, 1);
    if file.state.plan.is_none() {
        // Always a fresh one: a colleague may have worked on after an earlier try.
        file.state.backup = Some(crate::snapshots::write_backup(storage, now)?);
        file.write(storage)?;
        let before = raise_min_app_version(storage)?;
        let plan = make_plan(storage)?;
        if !plan.errors.is_empty() {
            // A change since the first look. 1.2 must be able to write again to repair it.
            set_min_app_version(storage, before)?;
            file.release(storage)?;
            return Ok(Outcome::Blocked(plan.errors));
        }
        file.state.plan = Some(plan);
        file.write(storage)?;
    }
    report(Step::Backup, 1, 1);

    let plan = file.state.plan.clone().unwrap_or_default();
    crate::locks::unlocked(|| apply(storage, &plan, &mut report))?;
    file.release(storage)?;
    Ok(Outcome::Done(Box::new(Report {
        backup: file.state.backup.clone().unwrap_or_default(),
        plan,
    })))
}

fn make_plan(storage: &Storage) -> Result<Plan> {
    let folder = Folder::read(storage)?;
    let mut out = plan(&folder);
    if folder.school.is_null() && folder.unreadable.is_empty() {
        out.errors
            .push("school.json ontbreekt; misschien is de map nog niet gesynchroniseerd.".into());
    }
    Ok(out)
}

/// Raises `minAppVersion`; returns the value it had.
fn raise_min_app_version(storage: &Storage) -> Result<Option<Value>> {
    let school = storage.read_json(&RelPath::parse("school.json")?)?;
    let before = school.and_then(|s| s.get(MIN_APP_VERSION_FIELD).cloned());
    crate::rubrics::ensure_min_app_version(storage, MIN_APP_VERSION)?;
    Ok(before)
}

fn set_min_app_version(storage: &Storage, value: Option<Value>) -> Result<()> {
    rewrite(storage, &RelPath::parse("school.json")?, &|school| {
        let mut school = school.clone();
        match &value {
            Some(v) => school.insert(MIN_APP_VERSION_FIELD.into(), v.clone()),
            None => school.remove(MIN_APP_VERSION_FIELD),
        };
        Some(school)
    })?;
    Ok(())
}

/// The fields of a JSON file.
type Fields = Map<String, Value>;

/// Writes `change(file)` when it differs from the file; `None` leaves the file alone. A file with
/// a `_meta` gets the next rev (`updatedBy` null: the app did it).
fn rewrite(
    storage: &Storage,
    rel: &RelPath,
    change: &dyn Fn(&Fields) -> Option<Fields>,
) -> Result<()> {
    for _ in 0..ATTEMPTS {
        let Some(read) = storage.read_json_versioned(rel)? else {
            return Ok(());
        };
        let Some(new) = read.data.as_object().and_then(change) else {
            return Ok(());
        };
        if Some(&new) == read.data.as_object() {
            return Ok(());
        }
        let new = if read.data.pointer("/_meta/rev").is_some() {
            stamp_meta(new, Some(&read.data), None, SystemTime::now())
        } else {
            Value::Object(new)
        };
        match storage.write_json(rel, &new, Expect::Hash(&read.hash)) {
            Ok(_) => return Ok(()),
            Err(Error::Conflict { .. }) => continue,
            Err(e) => return Err(e),
        }
    }
    Err(Error::Conflict {
        path: rel.to_string(),
        updated_by: None,
    })
}

/// The plan by id, for the conversion of one file.
struct Index<'a> {
    plan: &'a Plan,
    groups: BTreeMap<(&'a str, &'a str), &'a GroupPlan>,
    exams: BTreeMap<(&'a str, &'a str), &'a ExamPlan>,
    observaties: BTreeMap<&'a str, &'a ItemPlan>,
    opdrachten: BTreeMap<&'a str, &'a ItemPlan>,
}

impl<'a> Index<'a> {
    fn new(plan: &'a Plan) -> Index<'a> {
        let items = |list: &'a [ItemPlan]| list.iter().map(|i| (i.id.as_str(), i)).collect();
        Index {
            plan,
            groups: (plan.groups.iter())
                .map(|g| ((g.year.as_str(), g.id.as_str()), g))
                .collect(),
            exams: (plan.exams.iter())
                .map(|e| ((e.year.as_str(), e.id.as_str()), e))
                .collect(),
            observaties: items(&plan.observaties),
            opdrachten: items(&plan.opdrachten),
        }
    }

    /// The 1.3 shape of the 1.2 file `rel`; `None` when the plan does not know it. A file that has
    /// no other shape in 1.3 comes back as it is.
    fn convert(&self, rel: &str, old: &Map<String, Value>) -> Option<Map<String, Value>> {
        let id = old.get("id").and_then(Value::as_str).unwrap_or_default();
        let mut new = old.clone();
        let parts: Vec<&str> = rel.split('/').collect();
        match parts.as_slice() {
            ["config.json"] => {
                new.insert("schema_version".into(), SCHEMA_VERSION.into());
            }
            ["school.json"] => {
                let old = Value::Object(old.clone());
                let Value::Object(mut school) = derive::school_json(&old, &self.plan.school) else {
                    return None;
                };
                school.insert(MIN_APP_VERSION_FIELD.into(), MIN_APP_VERSION.into());
                new = school;
            }
            [year, "groups", _] if is_year_name(year) => {
                let g = self.groups.get(&(*year, id))?;
                drop_subcategory(&mut new);
                match &g.vak {
                    Some(vak) => new.insert("vak".into(), vak.clone().into()),
                    None => new.remove("vak"),
                };
            }
            [year, "exams", _] if is_year_name(year) => {
                let e = self.exams.get(&(*year, id))?;
                drop_subcategory(&mut new);
                new.insert("vakken".into(), e.vakken.clone().into());
                new.insert("groepen".into(), e.groepen.clone().into());
                if let Some(n) = e.volgnummer {
                    new.insert("volgnummer".into(), n.into());
                }
            }
            ["observaties", _] => {
                let i = self.observaties.get(id)?;
                new.insert("subjects".into(), i.vakken.clone().into());
            }
            ["opdrachten", _, "opdracht.json"] => {
                let i = self.opdrachten.get(id)?;
                new.insert("vakken".into(), i.vakken.clone().into());
            }
            _ => {}
        }
        Some(new)
    }
}

/// M3 decision 58.
fn drop_subcategory(file: &mut Map<String, Value>) {
    file.remove("subcategory");
    file.remove("subcategories");
}

/// The 1.3 shape of `value`, the file `rel` as a snapshot from before the migration has it;
/// `None` when the stored plan does not know the file (it was gone before the migration).
pub(crate) fn convert(storage: &Storage, rel: &RelPath, value: Value) -> Result<Option<Value>> {
    let Some(plan) = StateFile::read(storage)?.state.plan else {
        return Ok(None);
    };
    Ok(match &value {
        Value::Object(old) => (Index::new(&plan).convert(rel.as_str(), old)).map(Value::Object),
        _ => Some(value),
    })
}

fn apply(storage: &Storage, plan: &Plan, report: &mut dyn FnMut(Step, usize, usize)) -> Result<()> {
    let index = Index::new(plan);
    let change = |rel: &RelPath| rewrite(storage, rel, &|old| index.convert(rel.as_str(), old));

    let years: BTreeSet<&str> = (plan.groups.iter().map(|g| g.year.as_str()))
        .chain(plan.exams.iter().map(|e| e.year.as_str()))
        .collect();
    let in_years = |dir: &str| -> Result<Vec<RelPath>> {
        let mut out = Vec::new();
        for year in &years {
            out.extend(json_files(storage, &format!("{year}/{dir}"))?);
        }
        Ok(out)
    };

    change(&RelPath::parse("school.json")?)?;
    let groups = in_years("groups")?;
    for (i, rel) in groups.iter().enumerate() {
        report(Step::Vakken, i, groups.len());
        change(rel)?;
    }
    rename_rtti(storage, &plan.rtti)?;
    report(Step::Vakken, groups.len(), groups.len());

    let exams = in_years("exams")?;
    for (i, rel) in exams.iter().enumerate() {
        report(Step::Toetsen, i, exams.len());
        change(rel)?;
    }
    report(Step::Toetsen, exams.len(), exams.len());

    let mut items = json_files(storage, "observaties")?;
    for id in storage.list_dir(&RelPath::parse("opdrachten")?, true)? {
        items.push(RelPath::parse(&format!("opdrachten/{id}/opdracht.json"))?);
    }
    for (i, rel) in items.iter().enumerate() {
        report(Step::Items, i, items.len());
        change(rel)?;
    }
    report(Step::Items, items.len(), items.len());

    report(Step::Controle, 0, 1);
    check(storage, plan)?;
    change(&RelPath::parse("config.json")?)?;
    report(Step::Controle, 1, 1);
    Ok(())
}

fn json_files(storage: &Storage, dir: &str) -> Result<Vec<RelPath>> {
    let dir = RelPath::parse(dir)?;
    (storage.list_dir(&dir, false)?.iter())
        .filter(|n| n.ends_with(".json"))
        .map(|n| dir.join(n))
        .collect()
}

/// Copies every RTTI file to its new names, then removes the old ones (M3 decision 69). An old
/// file that is gone was done by an earlier try.
fn rename_rtti(storage: &Storage, renames: &[(String, String)]) -> Result<()> {
    let dir = RelPath::parse("templates/rtti")?;
    for (old, new) in renames.iter().filter(|(old, new)| old != new) {
        let Some(value) = storage.read_json(&dir.join(old)?)? else {
            continue;
        };
        match storage.write_json(&dir.join(new)?, &value, Expect::Missing) {
            Ok(_) | Err(Error::Conflict { .. }) => {}
            Err(e) => return Err(e),
        }
    }
    let new_names: BTreeSet<&String> = renames.iter().map(|(_, new)| new).collect();
    for (old, _) in renames.iter().filter(|(old, _)| !new_names.contains(old)) {
        storage.delete(&dir.join(old)?)?;
    }
    Ok(())
}

/// Reads every group and exam of the plan back before the marker is written.
fn check(storage: &Storage, plan: &Plan) -> Result<()> {
    let years: BTreeSet<&str> = plan.exams.iter().map(|e| e.year.as_str()).collect();
    let mut found: BTreeMap<(&str, String), Value> = BTreeMap::new();
    for year in years {
        for rel in json_files(storage, &format!("{year}/exams"))? {
            if let Some(v) = storage.read_json(&rel)? {
                found.insert((year, text(&v, "id")), v);
            }
        }
    }
    for e in &plan.exams {
        let good = found
            .get(&(e.year.as_str(), e.id.clone()))
            .is_some_and(|v| v.get("vakken") == Some(&Value::from(e.vakken.clone())));
        if !good {
            return Err(Error::NotFound {
                path: format!("{}/exams/{}.json", e.year, e.id),
            });
        }
    }
    let school = storage.read_json(&RelPath::parse("school.json")?)?;
    let problems = school.as_ref().map(crate::vakken::model::problems);
    match problems.unwrap_or_default().into_iter().next() {
        Some(message) => Err(Error::InvalidArgument { message }),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests;
