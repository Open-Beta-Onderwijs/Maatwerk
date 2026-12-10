// SPDX-License-Identifier: AGPL-3.0-or-later

//! The wiskunde subcategory fix (step 53d, decision 189) on the synthetic v3 golden folder,
//! encrypted by the v4 step first, with wiskunde exams, groups and scores added as older data
//! (past the guards). No real data.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tempfile::TempDir;
use time::OffsetDateTime;

use super::*;
use crate::locks::unlocked;
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

/// 2026-12-10 09:30 UTC.
fn now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_796_895_000).unwrap()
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

    fn exam(&self, id: &str) -> Value {
        self.json(&format!("{Y}/exams/{id}.json"))
    }

    fn fix(&self) -> crate::Result<Option<WisSubsFix>> {
        fill_wis_subs(&self.storage(), &self.backups, "PC-1", now())
    }
}

fn wi_exam(id: &str, jaarlaag: &str, parent: Option<&str>) -> Value {
    json!({ "id": id, "title": id, "subject": "wi", "kind": "toets", "jaarlaag": jaarlaag,
            "schoolsoort": ["Vwo"], "type": "regular", "diagnostic": false, "weging": 1,
            "weging_se": 1, "periode": "1", "parent_id": parent, "obs_ids": [],
            "questions": [{ "id": "q1", "max_points": 2, "rtti": "R" }] })
}

fn group(rig: &Rig, id: &str, name: &str, students: &[&str]) {
    rig.seed(
        &format!("{Y}/groups/{id}.json"),
        json!({ "id": id, "name": name, "subject": "wi", "jaarlaag": "5",
                "student_ids": students }),
    );
}

fn scores(rig: &Rig, student: &str, exams: &[&str]) {
    let scores: serde_json::Map<String, Value> = exams
        .iter()
        .map(|e| ((*e).to_owned(), json!({ "q1": 1 })))
        .collect();
    rig.seed(
        &format!("{Y}/scores/wi/{student}.json"),
        json!({ "scores": scores }),
    );
}

#[test]
fn every_wiskunde_exam_gets_a_subcategory_once() {
    let rig = Rig::new();
    group(&rig, "ga", "5wisA1", &["s1"]);
    group(&rig, "gb", "5wisB1", &["s2"]);
    group(&rig, "gx", "5awi", &["s3"]); // a subcategory the name does not tell
    // Onderbouw.
    rig.seed(&format!("{Y}/exams/ob.json"), wi_exam("ob", "2", None));
    // A family scored by an A student on the original and a B student on the herkansing.
    rig.seed(&format!("{Y}/exams/ab.json"), wi_exam("ab", "5", None));
    rig.seed(
        &format!("{Y}/exams/abh.json"),
        wi_exam("abh", "5", Some("ab")),
    );
    // Scored by an A student only.
    rig.seed(&format!("{Y}/exams/a.json"), wi_exam("a", "5", None));
    // No data: every group, as before.
    rig.seed(&format!("{Y}/exams/none.json"), wi_exam("none", "5", None));
    // A scored student in a group without a known subcategory: every group.
    rig.seed(&format!("{Y}/exams/x.json"), wi_exam("x", "5", None));
    // Already fine, and another vak: left alone.
    let mut done = wi_exam("done", "5", None);
    done["subcategory"] = json!("wisc");
    rig.seed(&format!("{Y}/exams/done.json"), done);
    let mut nat = wi_exam("nat", "5", None);
    nat["subject"] = json!("nat");
    rig.seed(&format!("{Y}/exams/nat.json"), nat);
    scores(&rig, "s1", &["ab", "a"]);
    scores(&rig, "s2", &["abh"]);
    scores(&rig, "s3", &["x"]);

    let fix = rig.fix().unwrap().expect("ran");
    assert!(fix.failed.is_empty(), "{:?}", fix.failed);
    assert!(fix.backup.is_some());
    let subs = |id: &str| {
        let e = rig.exam(id);
        (
            e.get("subcategory").cloned(),
            e.get("subcategories").cloned(),
        )
    };
    assert_eq!(subs("ob"), (Some(json!("onderbouw")), None));
    assert_eq!(subs("ab"), (None, Some(json!(["wisa", "wisb"]))));
    assert_eq!(subs("abh"), (None, Some(json!(["wisa", "wisb"]))));
    assert_eq!(subs("a"), (Some(json!("wisa")), None));
    let four = Some(json!(["wisa", "wisb", "wisc", "wisd"]));
    assert_eq!(subs("none"), (None, four.clone()));
    assert_eq!(subs("x"), (None, four));
    assert_eq!(subs("done"), (Some(json!("wisc")), None));
    assert_eq!(subs("nat"), (None, None));
    assert_eq!(fix.exams.len(), 6);
    // Stamped by the app, not a teacher.
    assert_eq!(rig.exam("a")["_meta"]["updated_by"], Value::Null);

    let config = rig.json("config.json");
    assert_eq!(config[WIS_SUBS_MARKER], json!(true));
    assert_eq!(
        rig.json("school.json")[crate::app_version::MIN_APP_VERSION_FIELD],
        json!(crate::app_version::APP_VERSION)
    );
    assert!(!rig.data.join(CLAIM_FILE).exists());
    // Once: the next start does nothing.
    assert_eq!(rig.fix().unwrap(), None);
}

#[test]
fn nothing_to_change_still_sets_the_marker_without_a_backup() {
    let rig = Rig::new();
    let fix = rig.fix().unwrap().expect("ran");
    assert_eq!(fix, WisSubsFix::default());
    assert!(wis_subs_done(&rig.storage()).unwrap());
}
