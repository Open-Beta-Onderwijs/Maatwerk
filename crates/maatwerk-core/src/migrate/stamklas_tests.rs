// SPDX-License-Identifier: AGPL-3.0-or-later

//! The stamklas fix (step 44c, decision 108) on the synthetic v3 golden folder, encrypted by
//! the v4 step first (the fix runs on v4 folders only). Its students have lower-case
//! stamklassen ("3a", "3b"). No real data.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tempfile::TempDir;
use time::OffsetDateTime;

use super::*;
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

/// 2026-12-02 09:30 UTC.
fn now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_796_203_800).unwrap()
}

struct Rig {
    tmp: TempDir,
    data: PathBuf,
    backups: PathBuf,
}

impl Rig {
    /// The v3 golden folder, migrated to v4.
    fn new() -> Rig {
        let tmp = TempDir::new().unwrap();
        let data = tmp.path().join("shared/data");
        copy_tree(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/migrate/v3/data"),
            &data,
        );
        let backups = tmp.path().join("backups");
        migrate(&data, Some(&backups), now(), "PC-1").unwrap();
        Rig { tmp, data, backups }
    }

    fn storage(&self) -> Storage {
        Storage::open_with_lock_dir(&self.data, &self.tmp.path().join("locks")).unwrap()
    }

    fn fix(&self, who: &str) -> crate::Result<Option<StamklasFix>> {
        uppercase_stamklassen(&self.storage(), &self.backups, who, now())
    }

    fn json(&self, rel: &str) -> Value {
        self.storage()
            .read_json(&RelPath::parse(rel).unwrap())
            .unwrap()
            .unwrap()
    }

    /// Every stamklas of every year, as `year/id=klas`.
    fn stamklassen(&self) -> Vec<String> {
        let storage = self.storage();
        let mut out = Vec::new();
        for year in storage.list_years() {
            let file = self.json(&format!("{year}/students-{year}.json"));
            for s in file["students"].as_array().unwrap() {
                out.push(format!(
                    "{year}/{}={}",
                    s["id"].as_str().unwrap(),
                    s["stamklas"]
                ));
            }
        }
        out
    }

    fn backup_zips(&self) -> usize {
        fs::read_dir(&self.backups).map(|d| d.count()).unwrap_or(0)
    }

    /// Writes one student's stamklas through Storage (as an older app would).
    fn set_stamklas(&self, year: &str, index: usize, klas: &str) {
        let storage = self.storage();
        let rel = RelPath::parse(&format!("{year}/students-{year}.json")).unwrap();
        let read = storage.read_json_versioned(&rel).unwrap().unwrap();
        let mut data = read.data.clone();
        data["students"][index]["stamklas"] = Value::from(klas);
        storage
            .write_json(&rel, &data, Expect::Hash(&read.hash))
            .unwrap();
    }
}

fn copy_tree(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

#[test]
fn stamklassen_become_upper_case_once_with_backup_marker_and_min_app_version() {
    let r = Rig::new();
    let before = r.stamklassen();
    assert!(
        before.iter().any(|s| s.contains("\"3a\"")),
        "the fixture has lower-case stamklassen: {before:?}"
    );
    let zips_before = r.backup_zips();
    // The v4 step set this app's version already: lower it, so the raise is seen.
    let storage = r.storage();
    let school = RelPath::parse("school.json").unwrap();
    let read = storage.read_json_versioned(&school).unwrap().unwrap();
    let mut lowered = read.data.clone();
    lowered["minAppVersion"] = json!("0.9.0");
    storage
        .write_json(&school, &lowered, Expect::Hash(&read.hash))
        .unwrap();

    let fix = r.fix("PC-1").unwrap().expect("the fix ran");
    let after = r.stamklassen();
    let expected: Vec<String> = before
        .iter()
        .map(|s| {
            let (key, klas) = s.split_once('=').unwrap();
            format!("{key}={}", klas.to_uppercase())
        })
        .collect();
    assert_eq!(after, expected, "only the case changes, nothing else");
    let changed: usize = fix.files.iter().map(|(_, n)| n).sum();
    assert_eq!(
        changed,
        before.iter().filter(|s| s != &&s.to_uppercase()).count()
    );
    assert!(fix.backup.is_some());
    assert_eq!(r.backup_zips(), zips_before + 1);

    assert_eq!(r.json("config.json")[STAMKLAS_MARKER], json!(true));
    assert_eq!(
        r.json("config.json")["schema_version"],
        json!(CURRENT_VERSION)
    );
    assert_eq!(
        r.json("school.json")["minAppVersion"],
        json!(crate::app_version::APP_VERSION)
    );
    assert!(!r.data.join(CLAIM_FILE).exists(), "the claim is released");
    assert!(stamklas_done(&r.storage()).unwrap());

    // Once: a lower-case stamklas written afterwards (an older app) is not touched again.
    let year = r.storage().list_years()[0].clone();
    r.set_stamklas(&year, 0, "3c");
    assert_eq!(r.fix("PC-1").unwrap(), None);
    assert!(r.stamklassen().iter().any(|s| s.ends_with("=\"3c\"")));
    assert_eq!(r.backup_zips(), zips_before + 1, "no second backup");
}

#[test]
fn a_crash_before_the_marker_continues_at_the_next_start() {
    let r = Rig::new();
    // As after a crash: this PC's claim is there, one file already done, no marker.
    let storage = r.storage();
    let year = storage.list_years()[0].clone();
    r.set_stamklas(&year, 0, "3A");
    v4::claim(&r.data, "PC-1", now()).unwrap();

    let fix = r.fix("PC-1").unwrap().expect("the fix ran");
    assert!(r.stamklassen().iter().all(|s| s == &s.to_uppercase()));
    assert!(!fix.files.is_empty());
    assert!(stamklas_done(&r.storage()).unwrap());
    assert!(!r.data.join(CLAIM_FILE).exists());
}

#[test]
fn another_pcs_fresh_claim_blocks_and_changes_nothing() {
    let r = Rig::new();
    let before = r.stamklassen();
    v4::claim(&r.data, "PC-2", now()).unwrap();

    let err = r.fix("PC-1").unwrap_err();
    assert!(
        matches!(err, crate::Error::MigrationBlocked { .. }),
        "{err:?}"
    );
    assert_eq!(r.stamklassen(), before);
    assert!(!stamklas_done(&r.storage()).unwrap());
}

#[test]
fn a_read_only_app_does_nothing() {
    let r = Rig::new();
    let before = r.stamklassen();
    let mut storage = r.storage();
    storage.set_app_version("0.1.0");
    assert!(storage.read_only().is_some());
    assert_eq!(
        uppercase_stamklassen(&storage, &r.backups, "PC-1", now()).unwrap(),
        None
    );
    assert_eq!(r.stamklassen(), before);
    assert!(!r.data.join(CLAIM_FILE).exists());
}

#[test]
fn a_folder_without_config_json_waits() {
    let r = Rig::new();
    let before = r.stamklassen();
    fs::remove_file(r.data.join("config.json")).unwrap();
    assert_eq!(r.fix("PC-1").unwrap(), None);
    assert_eq!(r.stamklassen(), before);
    assert!(!r.data.join(CLAIM_FILE).exists());
}

#[test]
fn nothing_to_change_sets_the_marker_without_a_backup() {
    let r = Rig::new();
    let storage = r.storage();
    for year in storage.list_years() {
        let n = r.json(&format!("{year}/students-{year}.json"))["students"]
            .as_array()
            .unwrap()
            .len();
        for i in 0..n {
            let klas = r.json(&format!("{year}/students-{year}.json"))["students"][i]["stamklas"]
                .as_str()
                .unwrap_or("")
                .to_uppercase();
            r.set_stamklas(&year, i, &klas);
        }
    }
    let zips = r.backup_zips();
    let fix = r.fix("PC-1").unwrap().expect("the fix ran");
    assert_eq!(fix, StamklasFix::default());
    assert_eq!(r.backup_zips(), zips);
    assert!(stamklas_done(&r.storage()).unwrap());
}
