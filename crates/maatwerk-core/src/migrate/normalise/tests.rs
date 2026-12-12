// SPDX-License-Identifier: AGPL-3.0-or-later

//! The normalise run (step 54a) on the synthetic v3 golden folder, encrypted by the v4 step and
//! through the start-up datafixes, with older shapes written past the guards. One test per rule
//! of `docs/phase-2/step-54-normalise.md`. No real data.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tempfile::TempDir;
use time::OffsetDateTime;

use super::*;
use crate::locks::unlocked;
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

/// 2026-12-12 09:30 UTC.
fn now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_797_067_800).unwrap()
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
    /// The golden folder, encrypted, without the datafixes run.
    fn bare() -> Rig {
        let tmp = TempDir::new().unwrap();
        let data = tmp.path().join("shared/data");
        copy_tree(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/migrate/v3/data"),
            &data,
        );
        let backups = tmp.path().join("backups");
        crate::migrate::migrate(&data, Some(&backups), now(), "PC-1").unwrap();
        Rig { tmp, data, backups }
    }

    /// [`Rig::bare`] after the start-up datafixes, as the app runs them.
    fn new() -> Rig {
        let rig = Rig::bare();
        let s = rig.storage();
        crate::migrate::uppercase_stamklassen(&s, &rig.backups, "PC-1", now()).unwrap();
        crate::migrate::fill_wis_subs(&s, &rig.backups, "PC-1", now()).unwrap();
        crate::migrate::convert_score_numbers(&s, &rig.backups, "PC-1", now()).unwrap();
        rig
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
        self.try_json(rel).unwrap()
    }

    fn try_json(&self, rel: &str) -> Option<Value> {
        self.storage()
            .read_json(&RelPath::parse(rel).unwrap())
            .unwrap()
    }

    /// `rel` as stored, with `f` applied.
    fn edit(&self, rel: &str, f: impl FnOnce(&mut Value)) {
        let mut v = self.json(rel);
        f(&mut v);
        self.seed(rel, v);
    }

    fn run(&self) -> Option<NormaliseReport> {
        normalise(&self.storage(), &self.backups, "PC-1", now()).unwrap()
    }
}

fn exam(id: &str, subject: &str, jaarlaag: &str, vol: u64, parent: Option<&str>) -> Value {
    json!({ "id": id, "title": id, "subject": subject, "kind": "toets", "jaarlaag": jaarlaag,
            "schoolsoort": ["Vwo"], "type": "regular", "diagnostic": false, "weging": 1,
            "structureMode": "seq", "volgnummer": vol, "parent_id": parent, "obs_ids": [],
            "questions": [{ "id": "q1", "max_points": 2, "rtti": "R" }] })
}

fn rel_exam(id: &str) -> String {
    format!("{Y}/exams/{id}.json")
}

#[test]
fn waits_for_the_datafixes() {
    let rig = Rig::bare();
    assert_eq!(rig.run(), None);
    assert!(!normalised(&rig.storage()).unwrap());
}

#[test]
fn a_current_folder_gets_the_marker_once_and_nothing_else() {
    let rig = Rig::new();
    let first = rig.run().unwrap();
    assert!(first.failed.is_empty(), "{:?}", first.failed);
    assert!(normalised(&rig.storage()).unwrap());
    // The second start does nothing; a dry run after the first finds nothing.
    assert_eq!(rig.run(), None);
    assert!(dry_run(&rig.storage()).unwrap().files.is_empty());
}

#[test]
fn a_dry_run_writes_nothing() {
    let rig = Rig::new();
    rig.edit(&rel_exam("nat-toets-1-2025-2026"), |e| {
        e.as_object_mut().unwrap().remove("structureMode");
    });
    let before = rig.json(&rel_exam("nat-toets-1-2025-2026"));
    let report = dry_run(&rig.storage()).unwrap();
    assert_eq!(report.rules.get("N5 structureMode"), Some(&1));
    assert_eq!(rig.json(&rel_exam("nat-toets-1-2025-2026")), before);
    assert!(!normalised(&rig.storage()).unwrap());
}

#[test]
fn n5_n6_n11_exams_get_their_fields() {
    let rig = Rig::new();
    let rel = rel_exam("nat-toets-1-2025-2026");
    rig.edit(&rel, |e| {
        let o = e.as_object_mut().unwrap();
        o.remove("structureMode");
        o.remove("kind");
        o.remove("diagnostic");
        o["questions"][0]["id"] = json!(7);
    });
    let report = rig.run().unwrap();
    let e = rig.json(&rel);
    // The first section is "I": roman, as `guessStructureMode`.
    assert_eq!(e["structureMode"], "roman");
    assert_eq!(e["kind"], "toets");
    assert_eq!(e["diagnostic"], false);
    assert_eq!(e["questions"][0]["id"], "7");
    assert!(report.backup.is_some());
    assert_eq!(
        rig.json("school.json")["minAppVersion"],
        crate::app_version::APP_VERSION
    );
}

#[test]
fn guess_mode_follows_the_ui_rule() {
    assert_eq!(exams::guess_mode("III"), "roman");
    assert_eq!(exams::guess_mode("B"), "alpha2");
    assert_eq!(exams::guess_mode(""), "seq");
    assert_eq!(exams::guess_mode("1"), "alpha");
}

#[test]
fn n7_to_n10_observaties() {
    let rig = Rig::new();
    rig.seed(
        "observaties/obs-oud.json",
        json!({ "id": "obs-oud", "naam": "Oud", "subject": "wi", "jaarlagen": ["2", "3"] }),
    );
    rig.seed(
        "observaties/obs-alles.json",
        json!({ "id": "obs-alles", "naam": "Alles", "subjects": ["nat", "wi"],
                "jaarlagen": [], "schoolsoort": [], "toetstypes": ["po"] }),
    );
    let report = rig.run().unwrap();
    let oud = rig.json("observaties/obs-oud.json");
    assert!(oud.get("subject").is_none());
    assert_eq!(oud["subjects"], json!(["wisob"]));
    assert_eq!(oud["toetstypes"], json!(["toets"]));
    assert_eq!(oud["schoolsoort"], json!(["Havo", "Vwo"]));
    let alles = rig.json("observaties/obs-alles.json");
    // No jaarlagen meant all: every wiskunde code, after `nat`.
    assert_eq!(
        alles["subjects"],
        json!(["nat", "wisob", "wisa", "wisb", "wisc", "wisd"])
    );
    assert_eq!(alles["jaarlagen"], json!(["1", "2", "3", "4", "5", "6"]));
    assert_eq!(alles["toetstypes"], json!(["po"]));
    assert_eq!(report.rules.get("N9 wi"), Some(&2));
    assert!(
        report
            .notes
            .iter()
            .any(|n| n.contains("\"Oud\"") && n.contains("wisob"))
    );
}

#[test]
fn n9_bovenbouw_only() {
    assert_eq!(
        rules::wi_codes(Some(&json!(["4", 5]))),
        vec!["wisa", "wisb", "wisc", "wisd"]
    );
}

#[test]
fn n11_n12_students_and_groups() {
    let rig = Rig::new();
    let rel = format!("{Y}/students-{Y}.json");
    rig.edit(&rel, |s| {
        let list = s["students"].as_array_mut().unwrap();
        list.push(json!({ "id": 2001, "name": "Piet Oud", "stamklas": "3A" }));
        list[0]["name"] = json!("Anna Abbing");
    });
    rig.edit(&format!("{Y}/groups/3a-nat-2025-2026.json"), |g| {
        g["student_ids"].as_array_mut().unwrap().push(json!(2001));
    });
    let report = rig.run().unwrap();
    let students = rig.json(&rel);
    let list = students["students"].as_array().unwrap();
    // The parts win; the dead `name` goes.
    assert!(list[0].get("name").is_none());
    assert_eq!(list[0]["voornaam"], "Anna");
    let piet = list.iter().find(|s| s["id"] == "2001").unwrap();
    assert_eq!(piet["achternaam"], "Piet Oud");
    assert!(piet.get("voornaam").is_none());
    let group = rig.json(&format!("{Y}/groups/3a-nat-2025-2026.json"));
    assert!(
        group["student_ids"]
            .as_array()
            .unwrap()
            .contains(&json!("2001"))
    );
    assert!(report.notes.iter().any(|n| n.contains("Piet Oud")));
}

#[test]
fn n13_n15_n21_opdracht_template_watermark() {
    let rig = Rig::new();
    let opd = "opdrachten/opdracht_1756713600200/opdracht.json";
    rig.edit(opd, |o| o["typFile"] = json!("oud.typ"));
    rig.edit("templates/rtti/nat_3.json", |t| {
        t.as_object_mut().unwrap().remove("grenswaarden");
    });
    rig.edit("school.json", |s| {
        s["watermerk"] = json!("afbeeldingen/school-watermerk.png");
    });
    let report = rig.run().unwrap();
    assert!(rig.json(opd).get("typFile").is_none());
    assert_eq!(
        rig.json("templates/rtti/nat_3.json")["grenswaarden"]["T2"],
        json!({ "laag_midden": 40, "midden_hoog": 70 })
    );
    assert!(rig.json("school.json").get("watermerk").is_none());
    assert!(report.notes.iter().any(|n| n.contains("SVG-watermerk")));
}

#[test]
fn n16_n17_berichten() {
    let rig = Rig::new();
    let user = "gebruikers/gebr-1756713600000.json";
    rig.edit(user, |u| {
        u["berichtenGelezen"] = json!({ "toets_a": "2026-12-01T10:00:00.000Z",
                                         "toets_b": "2026-12-01T10:00:00.000Z" });
    });
    // A read state already there (a 0.47 PC wrote it): the later time wins.
    rig.seed(
        "berichten-gelezen/gebr-1756713600000.json",
        json!({ "gelezen": { "toets_b": "2026-12-05T10:00:00.000Z" } }),
    );
    rig.seed(
        "berichten/toets_a/20261201T100000000Z-1a2b3c4d.json",
        json!({ "id": "20261201T100000000Z-1a2b3c4d", "author": "admin",
                "createdAt": "2026-12-01T10:00:00.000Z", "text": "\u{fffc} kijk",
                "tags": [{ "kind": "collega", "id": "admin", "label": "B. Synthetisch (BEH)" },
                         { "kind": "collega", "id": "weg", "label": "X. Weg (WEG)" }] }),
    );
    rig.run().unwrap();
    assert!(rig.json(user).get("berichtenGelezen").is_none());
    assert_eq!(
        rig.json("berichten-gelezen/gebr-1756713600000.json")["gelezen"],
        json!({ "toets_a": "2026-12-01T10:00:00.000Z", "toets_b": "2026-12-05T10:00:00.000Z" })
    );
    let msg = rig.json("berichten/toets_a/20261201T100000000Z-1a2b3c4d.json");
    assert_eq!(msg["tags"][0]["label"], "Beheer Synthetisch");
    // A removed colleague keeps the stored label.
    assert_eq!(msg["tags"][1]["label"], "X. Weg (WEG)");
}

#[test]
fn n20_a_resits_own_observaties_go_to_the_family() {
    let rig = Rig::new();
    rig.edit(&rel_exam("toets-herkansing-1"), |e| {
        e["obs_ids"] = json!(["obs-1756713600100", "obs-1756713600101"]);
    });
    let report = rig.run().unwrap();
    let all = json!(["obs-1756713600100", "obs-1756713600101"]);
    for id in [
        "nat-toets-1-2025-2026",
        "toets-herkansing-1",
        "toets-inhaal-1",
    ] {
        assert_eq!(rig.json(&rel_exam(id))["obs_ids"], all, "{id}");
    }
    assert!(report.notes.iter().any(|n| n.contains("obs-1756713600101")));
}

#[test]
fn n4_wiskunde_bovenbouw_numbered_per_variant() {
    let rig = Rig::new();
    let with = |mut e: Value, sub: &str| {
        e["subcategory"] = json!(sub);
        e
    };
    rig.seed(
        &rel_exam("w1"),
        with(exam("w1", "wi", "4", 401, None), "wisa"),
    );
    rig.seed(
        &rel_exam("w2"),
        with(exam("w2", "wi", "4", 402, None), "wisb"),
    );
    rig.seed(
        &rel_exam("w3"),
        with(exam("w3", "wi", "4", 403, None), "wisa"),
    );
    rig.seed(
        &rel_exam("w3h"),
        with(exam("w3h", "wi", "4", 403, Some("w3")), "wisa"),
    );
    // Several variants: after the highest of either.
    let mut both = exam("w4", "wi", "4", 404, None);
    both["subcategories"] = json!(["wisa", "wisb"]);
    rig.seed(&rel_exam("w4"), both);
    // Onderbouw stays as it is.
    rig.seed(
        &rel_exam("w5"),
        with(exam("w5", "wi", "3", 307, None), "onderbouw"),
    );
    let report = rig.run().unwrap();
    let vol = |id: &str| rig.json(&rel_exam(id))["volgnummer"].clone();
    assert_eq!(vol("w1"), 401);
    assert_eq!(vol("w2"), 401);
    assert_eq!(vol("w3"), 402);
    assert_eq!(vol("w3h"), 402);
    assert_eq!(vol("w4"), 403);
    assert_eq!(vol("w5"), 307);
    assert!(report.notes.iter().any(|n| n.contains("(4B01)")));
    // Idempotent.
    assert!(dry_run(&rig.storage()).unwrap().files.is_empty());
}

#[test]
fn n14_a_po_grading_gets_its_projectgroep() {
    let rig = Rig::new();
    let mut po = exam("po1", "nat", "3", 310, None);
    po["kind"] = json!("po");
    po["projectgroepen"] = json!([{ "id": "pg-1", "student_ids": ["1001"] }]);
    rig.seed(&rel_exam("po1"), po);
    rig.edit(&format!("{Y}/scores/nat/1001.json"), |r| {
        r["po"] = json!({ "po1": { "comment": "Goed", "groupLines": [] } });
    });
    rig.edit(&format!("{Y}/scores/nat/1002.json"), |r| {
        r["po"] = json!({ "po1": { "comment": "Alleen" } });
    });
    let report = rig.run().unwrap();
    assert_eq!(
        rig.json(&format!("{Y}/scores/nat/1001.json"))["po"]["po1"]["projectgroep"],
        "pg-1"
    );
    assert!(
        rig.json(&format!("{Y}/scores/nat/1002.json"))["po"]["po1"]
            .get("projectgroep")
            .is_none()
    );
    assert!(
        report
            .notes
            .iter()
            .any(|n| n.contains("1002") && n.contains("po1"))
    );
}

#[test]
fn the_report_is_saved_next_to_the_backup() {
    let rig = Rig::new();
    rig.edit("school.json", |s| s["watermerk"] = json!("x.png"));
    let report = rig.run().unwrap();
    let zip = PathBuf::from(report.backup.unwrap());
    let text = fs::read_to_string(zip.with_extension("normalise.txt")).unwrap();
    assert!(text.contains("N21 watermerk: 1"));
    assert!(!rig.data.join("migratie.json").exists());
}
