// SPDX-License-Identifier: AGPL-3.0-or-later

//! The score number fix (step 53e, decision 192) on the synthetic v3 golden folder, encrypted by
//! the v4 step first, with score files holding numeric texts added as older data. No real data.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tempfile::TempDir;
use time::OffsetDateTime;

use super::*;
use crate::locks::unlocked;
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

/// 2026-12-11 09:30 UTC.
fn now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_796_981_400).unwrap()
}

const Y: &str = "2025-2026";

struct Rig {
    tmp: TempDir,
    data: PathBuf,
    backups: PathBuf,
}

fn copy_tree(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap().flatten() {
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

impl Rig {
    fn new() -> Rig {
        let tmp = TempDir::new().unwrap();
        let data = tmp.path().join("shared/data");
        copy_tree(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/migrate/v3/data"),
            &data,
        );
        let backups = tmp.path().join("backups");
        super::super::migrate(&data, Some(&backups), now(), "PC-1").unwrap();
        Rig { tmp, data, backups }
    }

    fn storage(&self) -> Storage {
        Storage::open_with_lock_dir(&self.data, &self.tmp.path().join("locks")).unwrap()
    }

    /// Writes older data past the guards.
    fn seed(&self, rel: &str, v: Value) {
        let s = self.storage();
        unlocked(|| s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)).unwrap();
    }

    fn json(&self, rel: &str) -> Value {
        self.storage()
            .read_json(&RelPath::parse(rel).unwrap())
            .unwrap()
            .unwrap()
    }

    fn fix(&self) -> crate::Result<Option<ScoreNumbersFix>> {
        convert_score_numbers(&self.storage(), &self.backups, "PC-1", now())
    }
}

#[test]
fn numeric_score_texts_become_numbers_once() {
    let rig = Rig::new();
    let file = format!("{Y}/scores/zz/s1.json");
    rig.seed(
        &file,
        json!({
            "student_id": "s1",
            "scores": {
                "e1": { "q1": "2,0", "q2": " 1,5 ", "q3": "1.25", "q4": "-1", "q5": 3 },
                "e2": { "q1": "abc", "q2": "N", "q3": null, "q4": "1,5,0", "q5": "" }
            },
            "observations": { "e1": ["o1"] },
            "overrides": { "e1": { "cijfer": 6.5, "berekend": "6" } }
        }),
    );
    // Nothing to convert: not written.
    let untouched = format!("{Y}/scores/zz/s2.json");
    rig.seed(
        &untouched,
        json!({ "scores": { "e1": { "q1": 2, "q2": "N" } } }),
    );

    let fix = rig.fix().unwrap().expect("ran");
    assert!(fix.failed.is_empty(), "{:?}", fix.failed);
    assert!(fix.backup.is_some());
    assert_eq!(fix.files, vec![(file.clone(), 4)]);
    let rec = rig.json(&file);
    // Whole numbers as the app writes them; an out-of-range number too (decision 192).
    assert_eq!(
        rec["scores"]["e1"],
        json!({ "q1": 2, "q2": 1.5, "q3": 1.25, "q4": -1, "q5": 3 })
    );
    assert!(rec["scores"]["e1"]["q1"].is_i64());
    // Text, N and empty stay; only the scores change.
    assert_eq!(
        rec["scores"]["e2"],
        json!({ "q1": "abc", "q2": "N", "q3": null, "q4": "1,5,0", "q5": "" })
    );
    assert_eq!(rec["overrides"]["e1"]["berekend"], json!("6"));
    assert_eq!(rec["observations"], json!({ "e1": ["o1"] }));

    let config = rig.json("config.json");
    assert_eq!(config[SCORE_NUMBERS_MARKER], json!(true));
    assert_eq!(
        rig.json("school.json")[crate::app_version::MIN_APP_VERSION_FIELD],
        json!(crate::app_version::APP_VERSION)
    );
    assert!(!rig.data.join(CLAIM_FILE).exists());
    // Once: the next start does nothing, also with a new text.
    rig.seed(&untouched, json!({ "scores": { "e1": { "q1": "2,0" } } }));
    assert_eq!(rig.fix().unwrap(), None);
    assert_eq!(rig.json(&untouched)["scores"]["e1"]["q1"], json!("2,0"));
}

#[test]
fn nothing_to_change_still_sets_the_marker_without_a_backup() {
    let rig = Rig::new();
    let field = crate::app_version::MIN_APP_VERSION_FIELD;
    let mut school = rig.json("school.json");
    school[field] = json!("0.46.4");
    rig.seed("school.json", school);
    let fix = rig.fix().unwrap().expect("ran");
    assert_eq!(fix, ScoreNumbersFix::default());
    assert!(score_numbers_done(&rig.storage()).unwrap());
    // Decision 194: nothing converted, so an older colleague's app may keep writing.
    assert_eq!(rig.json("school.json")[field], json!("0.46.4"));
}
