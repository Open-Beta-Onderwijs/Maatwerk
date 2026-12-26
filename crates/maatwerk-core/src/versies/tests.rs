// SPDX-License-Identifier: AGPL-3.0-or-later

//! Step 52: `versie` / `versieGroep` on opdrachten, the write guard and "Versie toevoegen".

use std::time::{Duration, SystemTime};

use serde_json::{Value, json};

use super::*;
use crate::rights::Role;

fn rel(p: &str) -> RelPath {
    RelPath::parse(p).unwrap()
}

fn put(s: &Storage, p: &str, v: Value) {
    s.write_json(&rel(p), &v, Expect::Any).unwrap();
}

fn opdracht(s: &Storage, id: &str, extra: Value) {
    crate::typst_svc::create_opdracht_folder(s, id).unwrap();
    s.write_text(
        &rel(&format!("opdrachten/{id}/opdracht.typ")),
        "= Krachten\n",
        Expect::Any,
    )
    .unwrap();
    s.write_bytes(
        &rel(&format!("opdrachten/{id}/images/a.png")),
        b"png",
        Expect::Any,
    )
    .unwrap();
    let mut o = json!({ "id": id, "naam": "Krachten ontbinden", "vakken": ["nat"],
                        "observaties": ["obs-1"] });
    for (k, v) in extra.as_object().unwrap() {
        o[k] = v.clone();
    }
    put(s, &format!("opdrachten/{id}/opdracht.json"), o);
}

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    put(&s, "school.json", json!({ "naam": "S" }));
    put(
        &s,
        "gebruikers/gebr-nat.json",
        json!({ "id": "gebr-nat", "actief": true, "vakken": ["nat"] }),
    );
    (tmp, s)
}

fn nat() -> Session {
    Session {
        user_id: "gebr-nat".into(),
        role: Role::Docent(Some("nat".into())),
    }
}

fn read(s: &Storage, id: &str) -> Value {
    s.read_json(&rel(&format!("opdrachten/{id}/opdracht.json")))
        .unwrap()
        .unwrap()
}

fn min_app(s: &Storage) -> Option<String> {
    read_school(s)
        .get("minAppVersion")
        .and_then(Value::as_str)
        .map(str::to_owned)
}

fn read_school(s: &Storage) -> Value {
    s.read_json(&rel("school.json")).unwrap().unwrap()
}

fn at(n: u64) -> SystemTime {
    SystemTime::UNIX_EPOCH + Duration::from_millis(1_800_000_000_000 + n)
}

#[test]
fn letters_and_next_letter() {
    assert_eq!(letter_of(&json!({ "versie": "B" })), Some('B'));
    for bad in [json!("b"), json!("AB"), json!(""), json!(1), json!("Ä")] {
        assert_eq!(letter_of(&json!({ "versie": bad })), None);
    }
    assert_eq!(next_letter([]), Some('A'));
    assert_eq!(next_letter(['A', 'B', 'C']), Some('D'));
    // Deleting C from A, B, C gives C again; deleting B gives D (decision 152).
    assert_eq!(next_letter(['A', 'B']), Some('C'));
    assert_eq!(next_letter(['A', 'C']), Some('D'));
    assert_eq!(next_letter(['Z']), None);
}

#[test]
fn versie_problems() {
    let ok = [
        json!({}),
        json!({ "versie": null, "versieGroep": null }),
        json!({ "versie": "C" }),
        json!({ "versie": "A", "versieGroep": "opdracht_1" }),
    ];
    for v in ok {
        assert_eq!(versie_problem(&v), None, "{v}");
    }
    let bad = [
        json!({ "versie": "b" }),
        json!({ "versie": "" }),
        json!({ "versie": "A", "versieGroep": "../x" }),
        json!({ "versie": "A", "versieGroep": 7 }),
        json!({ "versieGroep": "opdracht_1" }),
    ];
    for v in bad {
        assert!(versie_problem(&v).is_some(), "{v}");
    }
}

#[test]
fn the_guard_refuses_a_taken_letter_and_a_bad_value() {
    let (_t, s) = setup();
    opdracht(&s, "op-a", json!({ "versie": "A", "versieGroep": "op-a" }));
    opdracht(&s, "op-c", json!({ "versie": "C", "versieGroep": "op-a" }));
    let path = rel("opdrachten/op-b/opdracht.json");
    let dup = json!({ "id": "op-b", "versie": "C", "versieGroep": "op-a" });
    let err = s.write_json(&path, &dup, Expect::Any).unwrap_err();
    assert!(
        err.to_string()
            .contains("Versie C bestaat al in deze groep. Kies een andere letter, bijvoorbeeld D."),
        "{err}"
    );
    let bad = json!({ "id": "op-b", "versie": "c", "versieGroep": "op-a" });
    assert!(s.write_json(&path, &bad, Expect::Any).is_err());
    // A version keeps its own letter when saved again, and B is free.
    put(
        &s,
        "opdrachten/op-c/opdracht.json",
        json!({ "id": "op-c", "versie": "C", "versieGroep": "op-a", "naam": "x" }),
    );
    put(
        &s,
        "opdrachten/op-b/opdracht.json",
        json!({ "id": "op-b", "versie": "B", "versieGroep": "op-a" }),
    );
    // The same letter in another group is fine.
    put(
        &s,
        "opdrachten/op-x/opdracht.json",
        json!({ "id": "op-x", "versie": "C", "versieGroep": "op-x" }),
    );
}

#[test]
fn a_versie_raises_nothing_below_the_folder_floor() {
    // 0.45 is below the folder floor (decision 228, review 1.0 m31).
    let (_t, s) = setup();
    opdracht(&s, "op-1", json!({}));
    opdracht(&s, "op-2", json!({ "versie": "C" }));
    assert_eq!(min_app(&s), None);
    assert!(!crate::app_version::above_floor(VERSIES_MIN_APP_VERSION));
}

#[test]
fn versie_toevoegen_on_a_lone_opdracht_makes_a_and_b() {
    let (_t, s) = setup();
    opdracht(&s, "op-1", json!({ "_meta": { "rev": 2 } }));
    let added = add_version(&s, Some(&nat()), "op-1", at(0)).unwrap();
    let source = read(&s, "op-1");
    assert_eq!(source["versie"], "A");
    assert_eq!(source["versieGroep"], "op-1");
    assert_eq!(source["_meta"]["rev"], 3);
    assert_eq!(added.source.unwrap()["versie"], "A");
    let id = added.opdracht["id"].as_str().unwrap().to_owned();
    assert_eq!(id, "opdracht_1800000000000");
    let copy = read(&s, &id);
    assert_eq!(copy["versie"], "B");
    assert_eq!(copy["versieGroep"], "op-1");
    // A full copy, name as it is (decision 154).
    assert_eq!(copy["naam"], "Krachten ontbinden");
    assert_eq!(copy["observaties"], json!(["obs-1"]));
    assert_eq!(copy["_meta"]["createdBy"], "gebr-nat");
    let typ = s
        .read_text(&rel(&format!("opdrachten/{id}/opdracht.typ")))
        .unwrap();
    assert_eq!(typ.as_deref(), Some("= Krachten\n"));
    assert!(
        s.read_bytes(&rel(&format!("opdrachten/{id}/images/a.png")))
            .unwrap()
            .is_some()
    );
    assert_eq!(min_app(&s), None, "below the folder floor");
}

/// M5.8: the onderwerpen come along, those of another sectie too.
#[test]
fn a_version_has_the_onderwerpen_of_its_source() {
    let (_t, s) = setup();
    let onderwerpen = json!(["ow-1", "van-een-andere-sectie"]);
    opdracht(&s, "op-1", json!({ "onderwerpen": onderwerpen }));
    let added = add_version(&s, Some(&nat()), "op-1", at(0)).unwrap();
    assert_eq!(added.opdracht["onderwerpen"], onderwerpen);
    assert_eq!(read(&s, "op-1")["onderwerpen"], onderwerpen);
}

#[test]
fn a_lone_letter_is_kept_and_the_next_is_after_the_highest() {
    let (_t, s) = setup();
    opdracht(&s, "op-1", json!({ "versie": "C" }));
    let d = add_version(&s, Some(&nat()), "op-1", at(0)).unwrap();
    assert_eq!(read(&s, "op-1")["versie"], "C");
    assert_eq!(d.opdracht["versie"], "D");
    // Adding from D (not the group's first) gives E, in the same group, with a fresh id.
    let d_id = d.opdracht["id"].as_str().unwrap();
    let e = add_version(&s, Some(&nat()), d_id, at(0)).unwrap();
    assert!(e.source.is_none(), "a version in a group is not rewritten");
    assert_eq!(e.opdracht["versie"], "E");
    assert_eq!(e.opdracht["versieGroep"], "op-1");
    assert_ne!(e.opdracht["id"], d.opdracht["id"]);
    // Deleting E (the highest) lets E come back; letters never move.
    let e_id = e.opdracht["id"].as_str().unwrap();
    s.delete(&rel(&format!("opdrachten/{e_id}/opdracht.json")))
        .unwrap();
    opdracht_images::delete_all(&s, e_id).unwrap();
    let again = add_version(&s, Some(&nat()), "op-1", at(5)).unwrap();
    assert_eq!(again.opdracht["versie"], "E");
    assert_eq!(read(&s, "op-1")["versie"], "C");
}

#[test]
fn letters_of_versions_in_another_vak_stay_taken() {
    let (_t, s) = setup();
    opdracht(&s, "op-a", json!({ "versie": "A", "versieGroep": "op-a" }));
    opdracht(
        &s,
        "op-b",
        json!({ "versie": "B", "versieGroep": "op-a", "vakken": ["bio"] }),
    );
    let c = add_version(&s, Some(&nat()), "op-a", at(0)).unwrap();
    assert_eq!(c.opdracht["versie"], "C");
    // The version in bio is not this session's to copy.
    assert!(add_version(&s, Some(&nat()), "op-b", at(1)).is_err());
}

/// Review 1.0 n25: a version whose `opdracht.json` does not read keeps its letter: choosing one
/// refuses instead of giving it out again. The file being saved may itself be unreadable.
#[test]
fn an_unreadable_version_refuses_choosing_a_letter() {
    let (_t, s) = setup();
    opdracht(&s, "op-a", json!({ "versie": "A", "versieGroep": "op-a" }));
    opdracht(&s, "op-b", json!({ "versie": "B", "versieGroep": "op-a" }));
    let b = rel("opdrachten/op-b/opdracht.json");
    std::fs::write(s.physical_path(&b).unwrap(), b"tampered").unwrap();
    let err = add_version(&s, Some(&nat()), "op-a", at(0)).unwrap_err();
    assert!(
        err.to_string().contains("Opdracht op-b is onleesbaar"),
        "{err}"
    );
    let c = rel("opdrachten/op-c/opdracht.json");
    let dup = json!({ "id": "op-c", "versie": "B", "versieGroep": "op-a" });
    let err = s.write_json(&c, &dup, Expect::Any).unwrap_err();
    assert!(err.to_string().contains("onleesbaar"), "{err}");
    // An opdracht without a group checks nothing; op-b itself is restored over its bad file.
    s.write_json(&c, &json!({ "id": "op-c" }), Expect::Any)
        .unwrap();
    let fixed = json!({ "id": "op-b", "versie": "B", "versieGroep": "op-a" });
    s.write_json(&b, &fixed, Expect::Unreadable).unwrap();
    assert!(add_version(&s, Some(&nat()), "op-a", at(0)).is_ok());
}

#[test]
fn versie_toevoegen_refuses_after_z_a_gast_and_no_session() {
    let (_t, s) = setup();
    opdracht(&s, "op-z", json!({ "versie": "Z", "versieGroep": "op-z" }));
    let err = add_version(&s, Some(&nat()), "op-z", at(0)).unwrap_err();
    assert!(err.to_string().contains("Versie Z"), "{err}");
    // On an opdracht with room for a next letter: only the session is refused.
    opdracht(&s, "op-a", json!({ "versie": "A", "versieGroep": "op-a" }));
    put(
        &s,
        "school.json",
        json!({ "naam": "S", "secties": { "nat": { "gast": true } } }),
    );
    let folders = || s.list_dir(&rel("opdrachten"), true).unwrap();
    let before = folders();
    let gast = Session {
        user_id: crate::rights::gast_id("nat"),
        role: Role::Gast("nat".into()),
    };
    // The rights come first, also where the letters are full.
    for id in ["op-a", "op-z"] {
        let err = add_version(&s, Some(&gast), id, at(0));
        assert!(matches!(err, Err(Error::GuestReadOnly)), "{id}: {err:?}");
        let err = add_version(&s, None, id, at(0)).unwrap_err();
        assert!(err.to_string().contains("Niet ingelogd"), "{id}: {err}");
    }
    assert!(add_version(&s, Some(&nat()), "../x", at(0)).is_err());
    assert_eq!(folders(), before);
    // The same opdracht does take a next letter from its own teacher.
    let b = add_version(&s, Some(&nat()), "op-a", at(0)).unwrap();
    assert_eq!(b.opdracht["versie"], "B");
}

#[test]
fn opdracht_json_paths() {
    assert_eq!(
        opdracht_json_id("opdrachten/op-1/opdracht.json"),
        Some("op-1")
    );
    assert_eq!(
        opdracht_json_id("Opdrachten/op-1/Opdracht.JSON"),
        Some("op-1")
    );
    assert_eq!(
        opdracht_json_id("opdrachten/op-1/images/opdracht.json"),
        None
    );
    assert_eq!(opdracht_json_id("opdrachten/op-1/opdracht.typ"), None);
}

/// Review 52 m4: two "Versie toevoegen" calls at once on one PC (two cards of one group) get
/// different letters.
#[test]
fn concurrent_adds_on_one_group_get_different_letters() {
    let (_t, s) = setup();
    opdracht(&s, "op-1", json!({ "versie": "A", "versieGroep": "op-1" }));
    opdracht(&s, "op-2", json!({ "versie": "B", "versieGroep": "op-1" }));
    let letters: Vec<String> = std::thread::scope(|scope| {
        let runs: Vec<_> = ["op-1", "op-2"]
            .into_iter()
            .enumerate()
            .map(|(n, id)| {
                let s = &s;
                scope.spawn(move || {
                    add_version(s, Some(&nat()), id, at(10 * n as u64))
                        .unwrap()
                        .opdracht["versie"]
                        .as_str()
                        .unwrap()
                        .to_owned()
                })
            })
            .collect();
        runs.into_iter().map(|r| r.join().unwrap()).collect()
    });
    let mut sorted = letters.clone();
    sorted.sort();
    assert_eq!(sorted, ["C", "D"], "{letters:?}");
}

/// Review 52 m5: the source joins the group only after the copy is complete; a source that a
/// colleague changed meanwhile is refused and the copy is removed again.
#[test]
fn a_changed_source_removes_the_copy_and_stays_lone() {
    let (_t, s) = setup();
    opdracht(&s, "op-1", json!({}));
    // A colleague saves the source between the read and the join (the hook).
    let before = opdracht_images::read_all(&s).unwrap().len();
    let r = add_version_with(&s, Some(&nat()), "op-1", at(0), |storage| {
        put(
            storage,
            "opdrachten/op-1/opdracht.json",
            json!({ "id": "op-1", "naam": "Ander",
            "vakken": ["nat"] }),
        );
    });
    assert!(matches!(r, Err(Error::Conflict { .. })), "{r:?}");
    assert_eq!(opdracht_images::read_all(&s).unwrap().len(), before);
    let source = read(&s, "op-1");
    assert!(source.get("versieGroep").is_none());
    assert_eq!(source["naam"], "Ander");
}
