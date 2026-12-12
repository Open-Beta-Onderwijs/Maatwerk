// SPDX-License-Identifier: AGPL-3.0-or-later

//! The normalise run (step 54a, X-12, PLAN-2 decisions 103, 196-209; inventory
//! `docs/phase-2/step-54-normalise.md`): every file in the current shape, so 1.0 can drop the
//! read-side tolerances for older shapes. Rules N4-N21 of the inventory; N1-N3 are the
//! start-up datafixes, which run first (the run waits for their markers).
//!
//! Runs at start on an encrypted folder, after the datafixes, in this order:
//!
//! 1. Nothing to do when `config.json` has [`NORMALISED_MARKER`] or is missing (not synced yet),
//!    this app may not write, or a datafix has not finished.
//! 2. Every file the rules read is loaded and the rules run **in memory** ([`dry_run`] stops
//!    here and returns the report).
//! 3. **Claim** `migratie.json`, as the v4 step (another PC's fresh claim blocks).
//! 4. **Backup zip** of the folder outside it, when a file will change.
//! 5. **`minAppVersion`** raised to this app's version (0.47: an older app opens read-only).
//! 6. **Write** every changed file (CAS on the hash read in step 2; `_meta` stamped).
//! 7. **Marker** in `config.json` only when every write succeeded (so the next start retries
//!    the rest), the claim removed, the report saved next to the backup.
//!
//! Every rule is idempotent: a second run finds nothing to change. Not a format step:
//! `schema_version` stays 4 (decision 209).

mod exams;
mod rules;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::Serialize;
use serde_json::Value;
use time::OffsetDateTime;

use super::stamklas::update;
use super::v4::{CLAIM_FILE, claim};
use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::storage::{Expect, SUBJECTS, Storage, stamp_meta};

/// `config.json` field set once every file has the current shape (decision 209).
pub const NORMALISED_MARKER: &str = "genormaliseerd";

/// What the run did (or, in a dry run, would do).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormaliseReport {
    /// The backup zip, when a file changed.
    pub backup: Option<String>,
    /// Per rule of the inventory (`N5`): how many files it changed.
    pub rules: BTreeMap<String, usize>,
    /// The files written (or to write, in a dry run), sorted.
    pub files: Vec<String>,
    /// Before/after lines for the admin: renumbered exams, `wi` observaties, student names,
    /// observaties added to an original, unplaced PO gradings, a cleared watermark.
    pub notes: Vec<String>,
    /// Files that did not open (left alone, for Gegevenscontrole) or could not be written.
    pub failed: Vec<(String, String)>,
}

impl NormaliseReport {
    fn hit(&mut self, rule: &str) {
        *self.rules.entry(rule.to_owned()).or_default() += 1;
    }

    fn note(&mut self, text: String) {
        self.notes.push(text);
    }
}

/// One file as read, and as the rules leave it.
struct Slot {
    hash: Option<String>,
    orig: Option<Value>,
    value: Value,
}

/// The files the rules read, by logical path.
#[derive(Default)]
struct Folder {
    files: BTreeMap<String, Slot>,
}

impl Folder {
    fn get(&self, rel: &str) -> Option<&Value> {
        self.files.get(rel).map(|s| &s.value)
    }

    fn get_mut(&mut self, rel: &str) -> Option<&mut Value> {
        self.files.get_mut(rel).map(|s| &mut s.value)
    }

    /// The paths under `prefix` (`gebruikers/`), sorted.
    fn under(&self, prefix: &str) -> Vec<String> {
        self.files
            .keys()
            .filter(|k| k.starts_with(prefix))
            .cloned()
            .collect()
    }

    /// A file the run creates (the read-state files, N17).
    fn create(&mut self, rel: String, value: Value) {
        self.files.insert(
            rel,
            Slot {
                hash: None,
                orig: None,
                value,
            },
        );
    }

    fn changed(&self) -> impl Iterator<Item = (&String, &Slot)> {
        self.files
            .iter()
            .filter(|(_, s)| s.orig.as_ref() != Some(&s.value))
    }

    fn load(storage: &Storage, report: &mut NormaliseReport) -> Result<Folder> {
        let mut folder = Folder::default();
        let mut add = |rel: String| -> Result<()> {
            match storage.read_json_versioned(&RelPath::parse(&rel)?) {
                Ok(Some(read)) => {
                    folder.files.insert(
                        rel,
                        Slot {
                            hash: Some(read.hash),
                            orig: Some(read.data.clone()),
                            value: read.data,
                        },
                    );
                }
                Ok(None) => {}
                Err(e) => report.failed.push((rel, e.to_string())),
            }
            Ok(())
        };
        let json_in = |dir: &str| -> Result<Vec<String>> {
            Ok(storage
                .list_dir(&RelPath::parse(dir)?, false)?
                .into_iter()
                .filter(|n| n.ends_with(".json"))
                .map(|n| format!("{dir}/{n}"))
                .collect())
        };
        add("config.json".into())?;
        add("school.json".into())?;
        for dir in [
            "gebruikers",
            "observaties",
            "templates/rtti",
            rules::READ_STATE_DIR,
        ] {
            for rel in json_in(dir)? {
                add(rel)?;
            }
        }
        for id in storage.list_dir(&RelPath::parse("opdrachten")?, true)? {
            add(format!("opdrachten/{id}/opdracht.json"))?;
        }
        for thread in storage.list_dir(&RelPath::parse(crate::berichten::DIR)?, true)? {
            for rel in json_in(&format!("{}/{thread}", crate::berichten::DIR))? {
                add(rel)?;
            }
        }
        for year in storage.try_list_years()? {
            add(format!("{year}/students-{year}.json"))?;
            for rel in json_in(&format!("{year}/exams"))? {
                add(rel)?;
            }
            for rel in json_in(&format!("{year}/groups"))? {
                add(rel)?;
            }
            for vak in SUBJECTS {
                for rel in json_in(&format!("{year}/scores/{vak}"))? {
                    add(rel)?;
                }
            }
        }
        Ok(folder)
    }

    /// Step 6: every changed file, through CAS. A conflict or another error is reported and
    /// the rest goes on.
    fn write(&self, storage: &Storage, report: &mut NormaliseReport) {
        for (rel, slot) in self.changed() {
            let result = (|| -> Result<()> {
                let path = RelPath::parse(rel)?;
                let Value::Object(obj) = slot.value.clone() else {
                    return Ok(());
                };
                let stamped = stamp_meta(obj, slot.orig.as_ref(), None, SystemTime::now());
                let expect = slot.hash.as_deref().map_or(Expect::Missing, Expect::Hash);
                // A repair, consistent as a whole (`locks::unlocked`).
                crate::locks::unlocked(|| storage.write_json(&path, &stamped, expect))?;
                Ok(())
            })();
            if let Err(e) = result {
                tracing::warn!("normalising {rel} failed: {e}");
                report.failed.push((rel.clone(), e.to_string()));
            }
        }
    }
}

/// Whether `config.json` says the run is done.
pub fn normalised(storage: &Storage) -> Result<bool> {
    let config = storage.read_json(&RelPath::parse("config.json")?)?;
    Ok(config
        .as_ref()
        .and_then(|c| c.get(NORMALISED_MARKER))
        .and_then(Value::as_bool)
        .unwrap_or(false))
}

/// Steps 1-2 without writing anything: what the run would change (`maatwerk-cli normalise
/// --dry-run`, for the offline copy).
pub fn dry_run(storage: &Storage) -> Result<NormaliseReport> {
    Ok(plan(storage)?.1)
}

fn plan(storage: &Storage) -> Result<(Folder, NormaliseReport)> {
    let mut report = NormaliseReport::default();
    let mut folder = Folder::load(storage, &mut report)?;
    rules::apply(&mut folder, &mut report);
    exams::apply(&mut folder, &mut report);
    report.files = folder.changed().map(|(rel, _)| rel.clone()).collect();
    Ok((folder, report))
}

/// Runs steps 1-7 on the folder of `storage`. `backup_dir` gets the backup zip and the report;
/// `who` names this PC in the claim. `None` when there was nothing to do.
pub fn normalise(
    storage: &Storage,
    backup_dir: &Path,
    who: &str,
    now: OffsetDateTime,
) -> Result<Option<NormaliseReport>> {
    if storage.read_only().is_some() || normalised(storage)? {
        return Ok(None);
    }
    if storage
        .read_json(&RelPath::parse("config.json")?)?
        .is_none()
    {
        return Ok(None);
    }
    if !(super::stamklas_done(storage)?
        && super::wis_subs_done(storage)?
        && super::score_numbers_done(storage)?)
    {
        tracing::warn!("normalising waits for the start-up datafixes");
        return Ok(None);
    }
    let (folder, mut report) = plan(storage)?;
    let root = storage.data_dir().root().to_path_buf();
    claim(&root, who, now)?;
    if !report.files.is_empty() {
        let version = super::folder_version(&root)?;
        let zip = super::backup::write(&root, backup_dir, version, now)?;
        report.backup = Some(crate::paths::display_path(&zip));
        crate::rubrics::ensure_min_app_version(storage, crate::app_version::APP_VERSION)?;
        folder.write(storage, &mut report);
        save_report(&report, &zip);
    } else {
        crate::rubrics::ensure_min_app_version(storage, crate::app_version::APP_VERSION)?;
    }
    if report.failed.is_empty() {
        update(storage, "config.json", |config| {
            let already = config.get(NORMALISED_MARKER) == Some(&Value::Bool(true));
            config.insert(NORMALISED_MARKER.into(), Value::Bool(true));
            usize::from(!already)
        })?;
    }
    super::remove_file(&root.join(CLAIM_FILE)).map_err(|e| Error::io(CLAIM_FILE, e))?;
    tracing::info!(
        "normalised: {} files, rules {:?}, {} failed",
        report.files.len(),
        report.rules,
        report.failed.len()
    );
    Ok(Some(report))
}

/// The report as text for the admin (Dutch, as the other migration reports).
pub fn report_text(report: &NormaliseReport) -> String {
    let mut out = String::from("Maatwerk: gegevens bijgewerkt naar de huidige vorm (0.47)\n\n");
    if let Some(backup) = &report.backup {
        out.push_str(&format!("Reservekopie: {backup}\n"));
    }
    out.push_str(&format!("Bestanden gewijzigd: {}\n", report.files.len()));
    for (rule, n) in &report.rules {
        out.push_str(&format!("  {rule}: {n}\n"));
    }
    if !report.notes.is_empty() {
        out.push_str("\nToelichting:\n");
        for note in &report.notes {
            out.push_str(&format!("  - {note}\n"));
        }
    }
    if !report.failed.is_empty() {
        out.push_str("\nNiet gelukt (de volgende start probeert het opnieuw):\n");
        for (path, why) in &report.failed {
            out.push_str(&format!("  - {path}: {why}\n"));
        }
    }
    out.push_str("\nBestanden:\n");
    for file in &report.files {
        out.push_str(&format!("  {file}\n"));
    }
    out
}

/// The report next to the backup zip (`<zip>.txt`); a failure is only logged.
fn save_report(report: &NormaliseReport, zip: &Path) {
    let path: PathBuf = zip.with_extension("normalise.txt");
    if let Err(e) = std::fs::write(&path, report_text(report)) {
        tracing::warn!("saving the normalise report failed: {e}");
    }
}

#[cfg(test)]
mod tests;
