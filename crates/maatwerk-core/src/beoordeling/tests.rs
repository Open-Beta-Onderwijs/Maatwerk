// SPDX-License-Identifier: AGPL-3.0-or-later

use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use serde_json::json;
use time::macros::datetime;

use super::*;
use crate::app_version::required_version;
use crate::eindtermen::testdata::{exam, get, min_version, put, rel, setup};
use crate::locks::save_exam_family_as;
use crate::rights::{Role, Session};
use crate::snapshots::{restore_file, run_if_due_with};
use crate::storage::{Expect, WriteObserver};

const TOETS: &str = "2026-2027/exams/e1.json";
const SCORES: &str = "2026-2027/scores/wi/101.json";
const BERICHT: &str = "berichten/toets_2026-2027_e1/m1.json";

/// An ordinary exam with these fields of 1.6 on it.
fn with(fields: Value) -> Value {
    let mut e = exam("e1", json!({}));
    for (key, value) in fields.as_object().unwrap() {
        e[key] = value.clone();
    }
    e
}

/// Everything that 1.5 does not know.
fn raising() -> Vec<(&'static str, Value)> {
    let goed = json!({ "punten": 4 });
    vec![
        (TOETS, with(json!({ "taxonomie": "obit" }))),
        (TOETS, with(json!({ "taxonomie": "bloom" }))),
        (TOETS, with(json!({ "taxonomie": "geen" }))),
        (
            TOETS,
            with(json!({ "norm": { "methode": "goed", "punten": 4 } })),
        ),
        (
            TOETS,
            with(json!({ "norm": { "methode": "goed", "apart": { "havo": goed, "vwo": goed } } })),
        ),
        (TOETS, exam("e1", json!({ "rtti": "", "niveau": "O" }))),
        (
            TOETS,
            with(json!({ "opdrachtenCijfer": [
                { "id": "c1", "onder": 5.5, "voor": "vwo", "opdrachten": [] }] })),
        ),
        (
            SCORES,
            json!({ "student_id": "101", "scores": {}, "overrides": {
                "e1": { "apart": { "havo": { "cijfer": 7, "berekend": 5.5 } } } } }),
        ),
        (
            BERICHT,
            json!({ "id": "m1", "author": "gebr-w", "createdAt": "2026-10-01T08:00:00.000Z",
                    "text": "x", "tags": [
                        { "kind": "vraag", "id": "q1", "label": "Vraag 1", "niveau": "I" }] }),
        ),
    ]
}

#[derive(Default)]
struct Order(Mutex<Vec<String>>);

impl WriteObserver for Order {
    fn note_write(&self, rel: &RelPath, _content: &[u8]) {
        self.0.lock().unwrap().push(rel.to_string());
    }
    fn note_delete(&self, _rel: &RelPath) {}
}

/// M6 decision 87: first `school.json`, then the file.
#[test]
fn each_new_thing_raises_the_version_before_it_is_written() {
    for (path, value) in raising() {
        let (_t, mut s) = setup();
        let order = Arc::new(Order::default());
        s.set_observer(order.clone());
        put(&s, path, value.clone());
        assert_eq!(*order.0.lock().unwrap(), ["school.json", path], "{value}");
        let school = get(&s, "school.json");
        assert_eq!(school["minAppVersion"], "1.6.0", "{value}");
        assert_eq!(required_version(&school, "1.5.0").as_deref(), Some("1.6.0"));
        assert_eq!(required_version(&school, "1.6.0"), None);
        // Once: the next write leaves school.json alone.
        let mut again = value;
        again["later"] = 1.into();
        put(&s, path, again);
        assert_eq!(*order.0.lock().unwrap(), ["school.json", path, path]);
    }
}

#[test]
fn a_write_that_stops_after_the_raise_leaves_a_sound_folder() {
    let (t, s) = setup();
    let value = with(json!({ "taxonomie": "obit" }));
    crate::rubrics::guard_write(&s, &rel(TOETS), &value, Expect::Any).unwrap();
    assert_eq!(s.read_json(&rel(TOETS)).unwrap(), None);
    assert_eq!(min_version(&s), "1.6.0");
    let report = crate::validate::validate(&t.path().join("data")).unwrap();
    assert_eq!(report.errors(), 0, "{:?}", report.issues);
}

/// Opening, an ordinary toets with its scores, "Staat voorop" and the texts of OBIT and Bloom.
#[test]
fn what_1_5_keeps_raises_nothing() {
    let (_t, s) = setup();
    put(&s, TOETS, exam("e1", json!({})));
    put(&s, TOETS, with(json!({ "taxonomie": null, "norm": null })));
    put(
        &s,
        SCORES,
        json!({ "student_id": "101", "scores": { "e1": { "q1": 1 } },
                "overrides": { "e1": { "cijfer": 6, "berekend": 5.5 } } }),
    );
    let mut school = get(&s, "school.json");
    school["secties"]["wi"]["taxonomie"] = json!({ "1025": "bloom" });
    put(&s, "school.json", school);
    for dir in ["obit", "bloom"] {
        let text = json!({ "uitleg": { "O": "Leren" } });
        put(&s, &format!("templates/{dir}/1025_4.json"), text);
    }
    assert_eq!(min_version(&s), "1.3.0");
    assert!(!folder_needs_1_6(&s, true).unwrap());
}

#[test]
fn a_save_that_is_refused_raises_nothing() {
    let (_t, s) = setup();
    let new = with(json!({ "taxonomie": "obit" }));
    // It loses to a colleague.
    let r = s.write_json(&rel(TOETS), &new, Expect::Hash("ander"));
    assert_eq!(r.unwrap_err().code(), "conflict");
    // An attempt that differs from its original.
    put(&s, "2026-2027/exams/root.json", exam("root", json!({})));
    let mut poging = new.clone();
    poging["parent_id"] = "root".into();
    let r = s.write_json(&rel(TOETS), &poging, Expect::Any);
    assert_eq!(r.unwrap_err().code(), "edit_locked");
    assert_eq!(min_version(&s), "1.3.0");
}

/// Going back to RTTI and the N-term does not lower it.
#[test]
fn the_version_never_goes_down() {
    let (_t, s) = setup();
    put(&s, TOETS, with(json!({ "taxonomie": "obit" })));
    put(&s, TOETS, exam("e1", json!({})));
    assert_eq!(min_version(&s), "1.6.0");
}

/// The taxonomie is one of the fields that all pogingen share; the norm is per poging.
#[test]
fn a_family_has_one_taxonomie_and_a_norm_per_poging() {
    let (_t, s) = setup();
    let root = with(json!({ "taxonomie": "obit" }));
    put(&s, TOETS, root.clone());
    let poging = |fields: Value| {
        let mut e = root.clone();
        e["id"] = "e2".into();
        e["parent_id"] = "e1".into();
        for (key, value) in fields.as_object().unwrap() {
            e[key] = value.clone();
        }
        e
    };
    let write = |path: &str, e: &Value| s.write_json(&rel(path), e, Expect::Any);
    let second = "2026-2027/exams/e2.json";
    for other in [json!("bloom"), json!(null)] {
        let message = write(second, &poging(json!({ "taxonomie": other })))
            .unwrap_err()
            .to_string();
        assert!(message.contains("taxonomie"), "{message}");
    }
    let norm = json!({ "methode": "goed", "punten": 4 });
    write(second, &poging(json!({ "norm": norm }))).unwrap();
    // The original alone cannot change it any more; the whole family can.
    let mut bloom = root.clone();
    bloom["taxonomie"] = "bloom".into();
    assert_eq!(write(TOETS, &bloom).unwrap_err().code(), "edit_locked");
    let admin = Session {
        user_id: "admin".into(),
        role: Role::Beheer,
    };
    let family = |taxonomie: &str| {
        let e2 = poging(json!({ "taxonomie": taxonomie }));
        let exams: Vec<Value> = [(TOETS, bloom.clone()), (second, e2)]
            .into_iter()
            .map(|(path, mut e)| {
                e["_meta"] = get(&s, path)["_meta"].clone();
                e
            })
            .collect();
        save_exam_family_as(&s, Some(&admin), "2026-2027", &exams, SystemTime::now())
    };
    assert!(
        family("obit")
            .unwrap_err()
            .to_string()
            .contains("taxonomie")
    );
    family("bloom").unwrap();
    assert_eq!(get(&s, second)["taxonomie"], "bloom");
}

/// M6 decision 87: a toets that comes back from a snapshot raises it again.
#[test]
fn restoring_a_toets_from_a_snapshot_raises() {
    let (_t, s) = setup();
    put(&s, TOETS, with(json!({ "taxonomie": "obit" })));
    run_if_due_with(&s, datetime!(2026-10-30 08:00 UTC), "PC-1", &|| true).unwrap();
    let physical = s.physical_path(&rel(TOETS)).unwrap();
    let mut bytes = std::fs::read(&physical).unwrap();
    bytes[40] ^= 1;
    std::fs::write(&physical, bytes).unwrap();
    let mut school = get(&s, "school.json");
    school["minAppVersion"] = "1.5.0".into();
    put(&s, "school.json", school);
    let at = SystemTime::now();
    restore_file(&s, "2026-10-30 0800.zip", &rel(TOETS), Some("admin"), at).unwrap();
    assert_eq!(get(&s, TOETS)["taxonomie"], "obit");
    assert_eq!(min_version(&s), "1.6.0");
}

/// M6 decision 87, as M5 decision 114: an older `school.json` that comes back keeps the highest
/// version, also when no `school.json` says so any more.
#[test]
fn restoring_an_older_school_keeps_1_6() {
    for (path, value) in raising() {
        let (_t, s) = setup();
        run_if_due_with(&s, datetime!(2026-10-30 08:00 UTC), "PC-1", &|| true).unwrap();
        put(&s, path, value.clone());
        // By hand, so the stamp is wrong and the version is gone.
        let g = rel("school.json");
        let hand = br#"{ "naam": "Hand" }"#;
        let sealed = s.codec().seal(&g, hand).unwrap();
        std::fs::write(s.physical_path(&g).unwrap(), sealed).unwrap();
        let at = SystemTime::now();
        restore_file(&s, "2026-10-30 0800.zip", &g, Some("admin"), at).unwrap();
        assert_eq!(get(&s, "school.json")["naam"], "Synthetisch College");
        assert_eq!(min_version(&s), "1.6.0", "{value}");
    }
}

#[test]
fn only_the_files_that_hold_the_fields() {
    let toets = with(json!({ "norm": 1 }));
    assert!(needs_1_6("2026-2027/Exams/e1.json", &toets));
    for path in [
        "rubrics/e1.json",
        "2026-2027/exams/a/e1.json",
        "school.json",
    ] {
        assert!(!needs_1_6(path, &toets), "{path}");
    }
}
