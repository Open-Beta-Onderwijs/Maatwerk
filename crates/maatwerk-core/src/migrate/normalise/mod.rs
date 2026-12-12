// SPDX-License-Identifier: AGPL-3.0-or-later

//! The normalise run (step 54a, X-12, PLAN-2 decisions 103, 196-212; inventory
//! `docs/phase-2/step-54-normalise.md`): every file in the current shape, so 1.0 can drop the
//! read-side tolerances for older shapes. Rules N1-N21 of the inventory: N1 and N3 (the
//! stamklas and score-text datafixes) run as rules again, N2 (the wiskunde datafix) is redone
//! before the plan, whatever the datafix markers say (decision 211).
//!
//! Runs at start on an encrypted folder, after the datafixes, in this order:
//!
//! 1. Nothing to do when `config.json` has [`NORMALISED_MARKER`] or is missing (not synced yet),
//!    this app may not write, or a datafix has not run yet.
//! 2. **N2**: the wiskunde datafix again (its own claim and backup when it changes something).
//! 3. Every file the rules read is loaded and the rules run **in memory** ([`dry_run`] stops
//!    here and returns the report, with the N2 exams it would fill as notes).
//! 4. **Claim** `migratie.json`, as the v4 step (another PC's fresh claim blocks); removed again
//!    on every way out.
//! 5. **Backup zip** of the folder outside it, when a file will change: once per PC and folder
//!    (a retry after a conflict reuses it).
//! 6. **`minAppVersion`** raised to [`NORMALISE_MIN_APP_VERSION`] (an older app opens read-only),
//!    then step 3 **again**, so the writes compare against the files as they are now (the raise
//!    rewrote `school.json`; review 54a M1).
//! 7. **Write** every changed file (CAS on the hash just read; `_meta` stamped, messages as
//!    they are). A user file waits for its read-state file (N17).
//! 8. **Marker** in `config.json` unless a write conflicted (decision 210: a conflict is
//!    retried at the next start; an unreadable file or a refused write is listed and left to
//!    Gegevenscontrole). The report is saved next to the backup when anything changed or failed.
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

/// The `minAppVersion` the run sets (decision 209); a later 0.47.x keeps it.
pub const NORMALISE_MIN_APP_VERSION: &str = "0.47.0";

/// Per PC, in the backup folder: the backup zip of each folder the run has started on.
const BACKUPS_FILE: &str = "normalise-backups.json";

/// What the run did (or, in a dry run, would do).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormaliseReport {
    /// The backup zip, when a file changed.
    pub backup: Option<String>,
    /// Per rule of the inventory (`N5 structureMode`): how many files it changed.
    pub rules: BTreeMap<String, usize>,
    /// The files written (or to write, in a dry run), sorted.
    pub files: Vec<String>,
    /// Before/after lines for the admin: renumbered exams, `wi` observaties, student names,
    /// observaties added to an original, unplaced PO gradings, a cleared watermark.
    pub notes: Vec<String>,
    /// Files that did not open or whose write was refused: listed, left to Gegevenscontrole;
    /// they do not keep the marker off (decision 210).
    pub failed: Vec<(String, String)>,
    /// Writes that conflicted with a colleague's: the next start tries again (no marker yet).
    pub retry: Vec<String>,
}

impl NormaliseReport {
    fn hit(&mut self, rule: &str) {
        self.add(rule, 1);
    }

    fn add(&mut self, rule: &str, n: usize) {
        if n > 0 {
            *self.rules.entry(rule.to_owned()).or_default() += n;
        }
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

    /// Step 7: every changed file, through CAS. A conflict goes to `retry`, another error to
    /// `failed`; the rest goes on. A user file whose read-state file did not get written is
    /// left for the next start, so the old read state is never dropped (review 54a m1).
    fn write(&self, storage: &Storage, report: &mut NormaliseReport) {
        let read_dir = format!("{}/", rules::READ_STATE_DIR);
        for (rel, slot) in self.changed() {
            if let Some(file) = rel.strip_prefix("gebruikers/") {
                let target = format!("{read_dir}{file}");
                if report.retry.contains(&target) {
                    report.retry.push(rel.clone());
                    continue;
                }
                if report.failed.iter().any(|(p, _)| *p == target) {
                    let why = format!("wacht op {target}");
                    report.failed.push((rel.clone(), why));
                    continue;
                }
            }
            let result = (|| -> Result<()> {
                let path = RelPath::parse(rel)?;
                let Value::Object(obj) = slot.value.clone() else {
                    return Ok(());
                };
                // Message files carry no `_meta` (the berichten ops write them as they are).
                let value =
                    if crate::berichten::is_berichten_path(&path) && !rel.starts_with(&read_dir) {
                        Value::Object(obj)
                    } else {
                        stamp_meta(obj, slot.orig.as_ref(), None, SystemTime::now())
                    };
                let expect = slot.hash.as_deref().map_or(Expect::Missing, Expect::Hash);
                // A repair, consistent as a whole (`locks::unlocked`).
                crate::locks::unlocked(|| storage.write_json(&path, &value, expect))?;
                Ok(())
            })();
            match result {
                Ok(()) => {}
                Err(Error::Conflict { .. }) => {
                    tracing::warn!("normalising {rel}: conflict, retried at the next start");
                    report.retry.push(rel.clone());
                }
                Err(e) => {
                    tracing::warn!("normalising {rel} failed: {e}");
                    report.failed.push((rel.clone(), e.to_string()));
                }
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

/// Step 3 without writing anything: what the run would change (`maatwerk-cli normalise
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

/// Removes the claim file on every way out of the run (review 54a m6).
struct ClaimGuard(PathBuf);

impl Drop for ClaimGuard {
    fn drop(&mut self) {
        if let Err(e) = super::remove_file(&self.0) {
            tracing::warn!("removing the normalise claim failed: {e}");
        }
    }
}

/// Runs steps 1-8 on the folder of `storage`. `backup_dir` gets the backup zip and the report;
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
    // Step 2 (N2, decision 211): before the claim below, as it takes and removes its own.
    let wis = super::wis_subs::fill_wis_subs_again(
        storage,
        backup_dir,
        who,
        now,
        NORMALISE_MIN_APP_VERSION,
    )?;
    let (_, first) = plan(storage)?;
    let root = storage.data_dir().root().to_path_buf();
    claim(&root, who, now)?;
    let _claim = ClaimGuard(root.join(CLAIM_FILE));
    let backup = if first.files.is_empty() {
        None
    } else {
        Some(backup_once(&root, backup_dir, now)?)
    };
    crate::rubrics::ensure_min_app_version(storage, NORMALISE_MIN_APP_VERSION)?;
    let (folder, mut report) = plan(storage)?;
    report.backup = backup.as_deref().map(crate::paths::display_path);
    if let Some(wis) = wis {
        report.add("N2 subcategorie", wis.exams.len());
        for (path, subs) in wis.exams {
            report.note(format!("{path}: subcategorie {subs} ingevuld"));
        }
        report.failed.extend(wis.failed);
    }
    folder.write(storage, &mut report);
    if report.retry.is_empty() {
        update(storage, "config.json", |config| {
            let already = config.get(NORMALISED_MARKER) == Some(&Value::Bool(true));
            config.insert(NORMALISED_MARKER.into(), Value::Bool(true));
            usize::from(!already)
        })?;
    }
    if !report.files.is_empty() || !report.failed.is_empty() || !report.retry.is_empty() {
        save_report(&report, backup.as_deref(), backup_dir, now);
    }
    tracing::info!(
        "normalised: {} files, rules {:?}, {} failed, {} to retry",
        report.files.len(),
        report.rules,
        report.failed.len(),
        report.retry.len()
    );
    Ok(Some(report))
}

/// Step 5: the backup zip, once per PC and folder: a retry after a conflict reuses the zip of
/// the first attempt if it is still there (review 54a M3).
fn backup_once(root: &Path, backup_dir: &Path, now: OffsetDateTime) -> Result<PathBuf> {
    let index = backup_dir.join(BACKUPS_FILE);
    let key = crate::paths::display_path(root);
    let mut known: BTreeMap<String, String> = std::fs::read(&index)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    if let Some(zip) = known.get(&key).map(PathBuf::from)
        && zip.is_file()
    {
        return Ok(zip);
    }
    let version = super::folder_version(root)?;
    let zip = super::backup::write(root, backup_dir, version, now)?;
    let shown = crate::paths::display_path(&zip);
    known.insert(key, shown.clone());
    let text = serde_json::to_string_pretty(&known).expect("a map of strings");
    if let Err(e) = std::fs::write(&index, text) {
        tracing::warn!("noting the normalise backup failed: {e}");
    }
    Ok(PathBuf::from(shown))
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
        out.push_str("\nNiet gelukt (onleesbaar of geweigerd; herstel ze via Gegevenscontrole):\n");
        for (path, why) in &report.failed {
            out.push_str(&format!("  - {path}: {why}\n"));
        }
    }
    if !report.retry.is_empty() {
        out.push_str(
            "\nTegelijk gewijzigd door een collega (de volgende start probeert het opnieuw):\n",
        );
        for path in &report.retry {
            out.push_str(&format!("  - {path}\n"));
        }
    }
    out.push_str("\nBestanden:\n");
    for file in &report.files {
        out.push_str(&format!("  {file}\n"));
    }
    out
}

/// The report next to the backup zip (`<zip>.normalise.txt`), else in the backup folder; a
/// failure is only logged.
fn save_report(
    report: &NormaliseReport,
    zip: Option<&Path>,
    backup_dir: &Path,
    now: OffsetDateTime,
) {
    let path: PathBuf = zip.map_or_else(
        || backup_dir.join(format!("normalise-{}.txt", now.unix_timestamp())),
        |zip| zip.with_extension("normalise.txt"),
    );
    if let Err(e) = std::fs::create_dir_all(backup_dir)
        .and_then(|()| std::fs::write(&path, report_text(report)))
    {
        tracing::warn!("saving the normalise report failed: {e}");
    }
}

#[cfg(test)]
mod tests;
