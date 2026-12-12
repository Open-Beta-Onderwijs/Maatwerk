// SPDX-License-Identifier: AGPL-3.0-or-later

//! One-time data fix (step 53d, decision 189): every wiskunde test or PO gets a subcategory, so
//! none is left without one after this version. Jaarlaag 1-3: `onderbouw`. Jaarlaag 4-6: the
//! subcategories of the groups of the students with data in its herkansing family; all four
//! (what "none" meant: every group) when the family has no data, or when a student with data is
//! in no wiskunde group of a known subcategory. Not a format step: `schema_version` stays 4, but
//! `minAppVersion` rises to this app's version, so an older app (which can still write a test
//! without one) opens the folder read-only. Runs at start on an encrypted folder, as the
//! stamklas fix:
//!
//! 1. Nothing to do when `config.json` has [`WIS_SUBS_MARKER`] or is missing (not synced yet),
//!    or this app may not write.
//! 2. **Claim** `migratie.json`, as the v4 step (another PC's fresh claim blocks).
//! 3. **Backup zip** of the folder outside it, when an exam will change.
//! 4. **`minAppVersion`** raised to this app's version.
//! 5. **Exams**, one herkansing family at a time through `save_exam_family` (the members share
//!    the subcategories, decision 5); an orphan attempt on its own.
//! 6. **Marker** in `config.json`, then the claim is removed.
//!
//! Every step is safe to repeat. A family that cannot be saved (a conflict, an inconsistent
//! family) is logged and left for Gegevenscontrole, which warns about a wiskunde exam without a
//! subcategory; the marker is set anyway, so a broken file does not make a backup every start.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::time::SystemTime;

use serde::Serialize;
use serde_json::Value;
use time::OffsetDateTime;

use super::stamklas::update;
use super::v4::{CLAIM_FILE, claim};
use crate::error::{Error, Result};
use crate::locks::{
    group_students, groups_of, has_data, save_exam_family, score_records, wis_sub_problem,
};
use crate::paths::RelPath;
use crate::rights::scores::{WIS_SUBS, exam_wis_subs, group_wis_sub};
use crate::storage::{Expect, Storage, stamp_meta};

/// `config.json` field set once every wiskunde exam has a subcategory.
pub const WIS_SUBS_MARKER: &str = "wiskundeSubcategorieen";

/// What the fix did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WisSubsFix {
    /// The backup zip, when an exam changed.
    pub backup: Option<String>,
    /// Per changed exam: its path and what it got (`onderbouw`, `wisa+wisc`).
    pub exams: Vec<(String, String)>,
    /// Per family that could not be saved: the original's path and why.
    pub failed: Vec<(String, String)>,
}

/// Whether `config.json` says the fix is done.
pub fn wis_subs_done(storage: &Storage) -> Result<bool> {
    let config = storage.read_json(&RelPath::parse("config.json")?)?;
    Ok(config
        .as_ref()
        .and_then(|c| c.get(WIS_SUBS_MARKER))
        .and_then(Value::as_bool)
        .unwrap_or(false))
}

/// One herkansing family of a year to fix: its members as on disk and what they get.
struct Plan {
    year: String,
    root: String,
    members: Vec<Value>,
    subs: Vec<String>,
}

/// Runs the fix (steps 1-6 above) on the folder of `storage`. `backup_dir` gets the backup zip;
/// `who` names this PC in the claim. `None` when there was nothing to do (done before, or a
/// read-only app).
pub fn fill_wis_subs(
    storage: &Storage,
    backup_dir: &Path,
    who: &str,
    now: OffsetDateTime,
) -> Result<Option<WisSubsFix>> {
    if wis_subs_done(storage)? {
        return Ok(None);
    }
    fill_wis_subs_again(
        storage,
        backup_dir,
        who,
        now,
        crate::app_version::APP_VERSION,
    )
}

/// [`fill_wis_subs`] whatever the marker says: the normalise run (step 54a, decision 211)
/// redoes it, since the marker is set even when a family failed and an older copy may have
/// written a test without a subcategory since. Changes only what is still missing.
/// `min_app_version`: what `minAppVersion` rises to; the normalise run passes its own (decision
/// 209), not the running app's, so a later 0.47.x does not lock out 0.47.0 (0.47.1, user).
pub(super) fn fill_wis_subs_again(
    storage: &Storage,
    backup_dir: &Path,
    who: &str,
    now: OffsetDateTime,
    min_app_version: &str,
) -> Result<Option<WisSubsFix>> {
    if storage.read_only().is_some() {
        return Ok(None);
    }
    if storage
        .read_json(&RelPath::parse("config.json")?)?
        .is_none()
    {
        return Ok(None);
    }
    let root = storage.data_dir().root().to_path_buf();
    let mut plans = Vec::new();
    for year in storage.try_list_years()? {
        plans.extend(plan_year(storage, &year)?);
    }
    claim(&root, who, now)?;
    let mut fix = WisSubsFix::default();
    if !plans.is_empty() {
        let version = super::folder_version(&root)?;
        let zip = super::backup::write(&root, backup_dir, version, now)?;
        fix.backup = Some(crate::paths::display_path(&zip));
    }
    crate::rubrics::ensure_min_app_version(storage, min_app_version)?;
    for plan in &plans {
        let path = format!("{}/exams/{}.json", plan.year, plan.root);
        match apply(storage, plan) {
            Ok(changed) => {
                let what = plan.subs.join("+");
                fix.exams
                    .extend(changed.into_iter().map(|p| (p, what.clone())));
            }
            Err(e) => {
                tracing::warn!("wiskunde subcategory for {path} failed: {e}");
                fix.failed.push((path, e.to_string()));
            }
        }
    }
    update(storage, "config.json", |config| {
        let already = config.get(WIS_SUBS_MARKER) == Some(&Value::Bool(true));
        config.insert(WIS_SUBS_MARKER.into(), Value::Bool(true));
        usize::from(!already)
    })?;
    super::remove_file(&root.join(CLAIM_FILE)).map_err(|e| Error::io(CLAIM_FILE, e))?;
    tracing::info!("wiskunde subcategories: {:?}", fix.exams);
    Ok(Some(fix))
}

fn text<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}

fn id_of(v: &Value) -> Option<String> {
    match v.get("id")? {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn jaarlaag(v: &Value) -> Option<u32> {
    match v.get("jaarlaag")? {
        Value::String(s) => s.trim().parse().ok(),
        Value::Number(n) => n.as_u64().and_then(|n| u32::try_from(n).ok()),
        _ => None,
    }
}

/// The year's wiskunde score files and groups, read once and only when a 4-6 exam needs them.
type YearContext = (Vec<(String, Value)>, Vec<Value>);

/// The families of `year` with a wiskunde exam that lacks a subcategory, and what they get.
fn plan_year(storage: &Storage, year: &str) -> Result<Vec<Plan>> {
    let dir = RelPath::parse(&format!("{year}/exams"))?;
    let wi: Vec<Value> = storage
        .read_all_json(&dir)?
        .into_iter()
        .filter(|e| text(e, "subject") == Some("wi") && id_of(e).is_some())
        .collect();
    // Families by original; an attempt whose original is missing is its own family.
    let ids: BTreeSet<String> = wi.iter().filter_map(id_of).collect();
    let mut families: BTreeMap<String, Vec<Value>> = BTreeMap::new();
    for e in &wi {
        let root = text(e, "parent_id")
            .filter(|p| ids.contains(*p))
            .map_or_else(|| id_of(e).unwrap_or_default(), str::to_owned);
        families.entry(root).or_default().push(e.clone());
    }
    let mut out = Vec::new();
    let mut context: Option<YearContext> = None;
    for (root, members) in families {
        if !members.iter().any(|e| wis_sub_problem(e).is_some()) {
            continue;
        }
        let original = members
            .iter()
            .find(|e| id_of(e).as_deref() == Some(root.as_str()))
            .unwrap_or(&members[0]);
        let Some(jl) = jaarlaag(original) else {
            continue; // no jaarlaag: Gegevenscontrole's
        };
        let subs = if jl <= 3 {
            vec!["onderbouw".to_owned()]
        } else if !exam_wis_subs(original).is_empty() {
            exam_wis_subs(original) // the attempts take their original's
        } else {
            if context.is_none() {
                context = Some((
                    score_records(storage, year, "wi")?,
                    groups_of(storage, year)?,
                ));
            }
            let (records, groups) = context.as_ref().expect("just read");
            subs_from_data(&members, records, groups)
        };
        out.push(Plan {
            year: year.to_owned(),
            root,
            members,
            subs,
        });
    }
    Ok(out)
}

/// The subcategories of the groups of the students with data in the family; all four when none
/// has data, or when one of them is in no wiskunde group of a known subcategory.
fn subs_from_data(members: &[Value], records: &[(String, Value)], groups: &[Value]) -> Vec<String> {
    let exams: Vec<String> = members.iter().filter_map(id_of).collect();
    let scored: Vec<&str> = records
        .iter()
        .filter(|(_, rec)| exams.iter().any(|e| has_data(rec, e)))
        .map(|(id, _)| id.as_str())
        .collect();
    let all = || WIS_SUBS.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    if scored.is_empty() {
        return all();
    }
    let mut found = BTreeSet::new();
    for student in scored {
        let known: Vec<String> = groups
            .iter()
            .filter(|g| text(g, "subject") == Some("wi"))
            .filter(|g| group_students(g).iter().any(|s| s == student))
            .filter_map(group_wis_sub)
            .filter(|s| WIS_SUBS.contains(&s.as_str()))
            .collect();
        if known.is_empty() {
            return all();
        }
        found.extend(known);
    }
    WIS_SUBS
        .iter()
        .filter(|w| found.contains(**w))
        .map(|s| (*s).to_owned())
        .collect()
}

/// `exam` with `subs` stored as the app writes them (decision 188).
fn with_subs(mut exam: Value, subs: &[String]) -> Value {
    if let Value::Object(map) = &mut exam {
        if let [one] = subs {
            map.insert("subcategory".into(), Value::String(one.clone()));
            map.remove("subcategories");
        } else {
            map.remove("subcategory");
            map.insert(
                "subcategories".into(),
                Value::Array(subs.iter().cloned().map(Value::String).collect()),
            );
        }
    }
    exam
}

/// Step 5 for one family; returns the paths it changed.
fn apply(storage: &Storage, plan: &Plan) -> Result<Vec<String>> {
    let changed: Vec<Value> = plan
        .members
        .iter()
        .map(|e| with_subs(e.clone(), &plan.subs))
        .collect();
    let paths = || {
        plan.members
            .iter()
            .filter_map(id_of)
            .map(|id| format!("{}/exams/{id}.json", plan.year))
            .collect::<Vec<_>>()
    };
    let has_original = plan
        .members
        .iter()
        .any(|e| id_of(e).as_deref() == Some(plan.root.as_str()) && text(e, "parent_id").is_none());
    if has_original {
        save_exam_family(storage, &plan.year, &changed, None, SystemTime::now())?;
        return Ok(paths());
    }
    // An orphan attempt (its original is gone): on its own, as stored.
    for (old, new) in plan.members.iter().zip(&changed) {
        let rel = RelPath::parse(&format!("{}/exams/{}.json", plan.year, plan.root))?;
        let Value::Object(obj) = new.clone() else {
            continue;
        };
        let stamped = stamp_meta(obj, Some(old), None, SystemTime::now());
        storage.write_json(&rel, &stamped, Expect::Any)?;
    }
    Ok(paths())
}

#[cfg(test)]
#[path = "wis_subs_tests.rs"]
mod tests;
