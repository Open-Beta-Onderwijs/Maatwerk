// SPDX-License-Identifier: AGPL-3.0-or-later

//! The run on a small 1.2 folder on disk.

use std::cell::RefCell;

use serde_json::json;
use time::macros::datetime;

use super::*;

const NOW: OffsetDateTime = datetime!(2026-12-22 08:15 UTC);

fn rel(p: &str) -> RelPath {
    RelPath::parse(p).unwrap()
}

/// A 1.2 folder: vwo and gymnasium share an exam of wiskunde A; `students` of V4 and G4 have
/// scores for it.
fn folder() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s = open(&tmp);
    let group = |id: &str, soort: &str, student: &str| {
        json!({ "id": id, "name": id, "subject": "wi", "subcategory": "wisa", "jaarlaag": "4",
                "schoolsoort": [soort], "student_ids": [student], "_meta": { "rev": 3 } })
    };
    let exam = |id: &str, nr: i64| {
        json!({ "id": id, "title": id, "subject": "wi", "subcategory": "wisa", "jaarlaag": "4",
                "schoolsoort": ["Vwo", "Gymnasium"], "volgnummer": nr, "questions": [],
                "_meta": { "rev": 1, "createdAt": "2026-09-01T08:00:00.000Z" } })
    };
    for (path, value) in [
        (
            "school.json",
            json!({ "naam": "S", "schoolsoort": ["Vwo", "Gymnasium"],
                                "minAppVersion": "0.47.0", "_meta": { "rev": 1 } }),
        ),
        ("2026-2027/groups/V4.json", group("V4", "Vwo", "1")),
        ("2026-2027/groups/G4.json", group("G4", "Gymnasium", "2")),
        ("2026-2027/exams/e1.json", exam("e1", 407)),
        ("2026-2027/exams/e2.json", exam("e2", 403)),
        (
            "2026-2027/scores/wi/1.json",
            json!({ "student_id": "1", "scores": { "e1": { "q1": 2 } } }),
        ),
        (
            "2026-2027/scores/wi/2.json",
            json!({ "student_id": "2", "scores": { "e1": { "q1": 1 } } }),
        ),
        (
            "observaties/o1.json",
            json!({ "id": "o1", "naam": "O", "subjects": ["nat", "wisa"] }),
        ),
        (
            "opdrachten/p1/opdracht.json",
            json!({ "id": "p1", "naam": "P", "vakken": ["wisa"] }),
        ),
        ("templates/rtti/wisa_4.json", json!({ "R": "tekst" })),
    ] {
        crate::locks::unlocked(|| s.write_json(&rel(path), &value, Expect::Any)).unwrap();
    }
    (tmp, s)
}

/// A handle on the folder, as an app of 1.3.
fn open(tmp: &tempfile::TempDir) -> Storage {
    let data = tmp.path().join("data");
    let locks = tmp.path().join("locks");
    let new = !data.join("config.json").exists();
    let mut s = if new {
        Storage::create_with_lock_dir(&data, &locks).unwrap()
    } else {
        Storage::open_with_lock_dir(&data, &locks).unwrap()
    };
    if new {
        let config = json!({ "schema_version": 4, "genormaliseerd": true });
        s.write_json(&rel("config.json"), &config, Expect::Any)
            .unwrap();
    }
    s.set_app_version(MIN_APP_VERSION);
    s
}

fn migrate(s: &Storage, who: &str) -> Outcome {
    run_with(s, NOW, who, &|| true, &mut |_| {}).unwrap()
}

fn read(s: &Storage, p: &str) -> Value {
    s.read_json(&rel(p)).unwrap().unwrap_or(Value::Null)
}

fn done(outcome: Outcome) -> Report {
    match outcome {
        Outcome::Done(report) => *report,
        other => panic!("{other:?}"),
    }
}

/// Everything but the state file and `_meta`.
fn data(s: &Storage) -> Vec<(String, Value)> {
    [
        "config.json",
        "school.json",
        "2026-2027/groups/V4.json",
        "2026-2027/groups/G4.json",
        "2026-2027/exams/e1.json",
        "2026-2027/exams/e2.json",
        "observaties/o1.json",
        "opdrachten/p1/opdracht.json",
        "templates/rtti/wisa_4.json",
        "templates/rtti/1024_4.json",
    ]
    .into_iter()
    .map(|p| {
        let mut v = read(s, p);
        if let Some(o) = v.as_object_mut() {
            o.remove("_meta");
        }
        (p.to_owned(), v)
    })
    .collect()
}

#[test]
fn the_folder_gets_the_1_3_shapes() {
    let (_t, s) = folder();
    let steps = RefCell::new(Vec::new());
    let outcome = run_with(&s, NOW, "PC-1", &|| true, &mut |p| {
        steps.borrow_mut().push(p)
    });
    let report = done(outcome.unwrap());

    assert_eq!(report.backup, "voor-1.3 2026-12-22 0815.zip");
    assert!(
        s.data_dir()
            .root()
            .join("snapshots")
            .join(&report.backup)
            .is_file()
    );
    let config = read(&s, "config.json");
    assert_eq!(
        (&config["schema_version"], &config["genormaliseerd"]),
        (&json!(5), &json!(true))
    );
    let school = read(&s, "school.json");
    assert_eq!(
        (&school["minAppVersion"], &school["naam"]),
        (&json!("1.3.0"), &json!("S"))
    );
    assert_eq!(school["vakken"]["1024"]["naam"], "Wiskunde A");
    let v4 = read(&s, "2026-2027/groups/V4.json");
    assert_eq!(
        (&v4["vak"], &v4["_meta"]["rev"]),
        (&json!("1024"), &json!(4))
    );
    assert_eq!(v4.get("subcategory"), None);
    // e2 had the lower number: 401. The edit locks (e1 has scores) do not stop the renumbering.
    let (e1, e2) = (
        read(&s, "2026-2027/exams/e1.json"),
        read(&s, "2026-2027/exams/e2.json"),
    );
    assert_eq!(
        (&e1["volgnummer"], &e2["volgnummer"]),
        (&json!(402), &json!(401))
    );
    assert_eq!(e1["vakken"], json!(["1024"]));
    assert_eq!(e1["groepen"], json!(["G4", "V4"]));
    assert_eq!(e1.get("subcategory"), None);
    assert_eq!(
        read(&s, "observaties/o1.json")["subjects"],
        json!(["1023", "1024"])
    );
    assert_eq!(
        read(&s, "opdrachten/p1/opdracht.json")["vakken"],
        json!(["1024"])
    );
    assert_eq!(read(&s, "templates/rtti/1024_4.json")["R"], "tekst");
    assert_eq!(read(&s, "templates/rtti/wisa_4.json"), Value::Null);

    let mut order: Vec<Step> = steps.borrow().iter().map(|p| p.step).collect();
    order.dedup();
    use Step::*;
    assert_eq!(order, [Backup, Vakken, Toetsen, Items, Controle]);
    assert_eq!(migrate(&s, "PC-2"), Outcome::NotNeeded);
}

/// M3 decision 66. The plan is stored, some files are done, the marker is not.
#[test]
fn an_interrupted_run_goes_on_with_its_plan() {
    let (_t, s) = folder();
    done(migrate(&s, "PC-1"));
    let good = data(&s);

    let (t, s) = folder();
    // Stops at the second exam, after e1 has its new number.
    let stopped = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        run_with(&s, NOW, "PC-1", &|| true, &mut |p| {
            assert!(!(p.step == Step::Toetsen && p.done == 1), "power cut");
        })
    }));
    assert!(stopped.is_err());
    assert_eq!(read(&s, "2026-2027/exams/e1.json")["volgnummer"], 402);
    assert_eq!(read(&s, "2026-2027/exams/e2.json")["volgnummer"], 403);
    assert!(needed(&s).unwrap());
    drop(s);

    // Another PC waits for the claim, until it is stale; it makes no second backup.
    let s = open(&t);
    assert_eq!(migrate(&s, "PC-2"), Outcome::Busy("PC-1".into()));
    let later = NOW + time::Duration::minutes(31);
    let report = done(run_with(&s, later, "PC-2", &|| true, &mut |_| {}).unwrap());
    assert_eq!(report.backup, "voor-1.3 2026-12-22 0815.zip");
    assert_eq!(data(&s), good);
}

/// The PC that stopped does not wait for its own claim.
#[test]
fn the_same_pc_goes_on_at_once() {
    let (_t, s) = folder();
    let mut file = StateFile::read(&s).unwrap();
    file.state.claim = Some(Claim {
        by: "PC-1".into(),
        at_ms: 1_000 * NOW.unix_timestamp(),
    });
    file.write(&s).unwrap();
    assert_eq!(migrate(&s, "PC-2"), Outcome::Busy("PC-1".into()));
    done(migrate(&s, "PC-1"));
}

/// The other PC claims while this one settles: one of them does it, the other says who.
#[test]
fn two_pcs_that_start_together_migrate_once() {
    let (t, a) = folder();
    let b = open(&t);
    let other = || {
        let mut file = StateFile::read(&b).unwrap();
        file.state.claim = Some(Claim {
            by: "PC-2".into(),
            at_ms: 7,
        });
        file.write(&b).unwrap();
        true
    };
    let outcome = run_with(&a, NOW, "PC-1", &other, &mut |_| {}).unwrap();
    assert_eq!(outcome, Outcome::Busy("PC-2".into()));
    assert!(needed(&a).unwrap());
    done(migrate(&b, "PC-2"));
    assert_eq!(migrate(&a, "PC-1"), Outcome::NotNeeded);
}

#[test]
fn quitting_while_settling_changes_nothing() {
    let (_t, s) = folder();
    let before = data(&s);
    let outcome = run_with(&s, NOW, "PC-1", &|| false, &mut |_| {}).unwrap();
    assert_eq!(outcome, Outcome::Stopped);
    assert_eq!(data(&s), before);
    assert_eq!(StateFile::read(&s).unwrap().state.claim, None);
}

#[test]
fn errors_block_the_run_before_any_change() {
    let (_t, s) = folder();
    let mut bad = read(&s, "2026-2027/exams/e2.json");
    bad["subject"] = json!("gs");
    crate::locks::unlocked(|| s.write_json(&rel("2026-2027/exams/e2.json"), &bad, Expect::Any))
        .unwrap();
    let before = data(&s);
    match migrate(&s, "PC-1") {
        Outcome::Blocked(errors) => assert!(errors[0].contains("onbekend vak"), "{errors:?}"),
        other => panic!("{other:?}"),
    }
    assert_eq!(data(&s), before);
    assert_eq!(crate::snapshots::list(&s).unwrap(), []);
}

/// A colleague's 1.2 breaks something between the first look and the raise of `minAppVersion`:
/// the folder must stay writable for 1.2, or nobody can repair it.
#[test]
fn an_error_that_comes_in_late_gives_1_2_its_folder_back() {
    let (_t, s) = folder();
    let late = || {
        let mut bad = read(&s, "2026-2027/exams/e2.json");
        bad["subject"] = json!("gs");
        crate::locks::unlocked(|| s.write_json(&rel("2026-2027/exams/e2.json"), &bad, Expect::Any))
            .unwrap();
        true
    };
    let outcome = run_with(&s, NOW, "PC-1", &late, &mut |_| {}).unwrap();
    assert!(matches!(outcome, Outcome::Blocked(_)), "{outcome:?}");
    assert_eq!(read(&s, "school.json")["minAppVersion"], "0.47.0");
    assert_eq!(read(&s, "school.json").get("vakken"), None);
    assert_eq!(StateFile::read(&s).unwrap().state.claim, None);
}

/// An open 1.2 is refused from the raise on (M3 decision 65).
#[test]
fn an_older_app_cannot_write_during_the_run() {
    let (t, s) = folder();
    let mut old = open(&t);
    old.set_app_version("1.2.0");
    let mut tried = false;
    run_with(&s, NOW, "PC-1", &|| true, &mut |p| {
        if p.step == Step::Toetsen {
            tried = true;
            let write = old.write_json(&rel("observaties/x.json"), &json!({}), Expect::Any);
            assert!(matches!(write, Err(Error::ReadOnly { .. })), "{write:?}");
        }
    })
    .unwrap();
    assert!(tried);
}

/// M3 decision 67: the backup stays, and a file from it comes back in the 1.3 shape.
#[test]
fn a_file_from_the_backup_is_restored_in_the_new_shape() {
    let (_t, s) = folder();
    let report = done(migrate(&s, "PC-1"));
    let e1 = rel("2026-2027/exams/e1.json");
    let good = read(&s, e1.as_str());
    let path = s.physical_path(&e1).unwrap();
    std::fs::write(path, b"kapot").unwrap();
    let found = crate::snapshots::find_intact_copy(&s, &e1)
        .unwrap()
        .unwrap();
    assert_eq!(found.name, report.backup);
    let at = SystemTime::now();
    crate::snapshots::restore_file(&s, &found.name, &e1, None, at).unwrap();
    let back = read(&s, e1.as_str());
    for field in ["vakken", "groepen", "volgnummer", "title"] {
        assert_eq!(back[field], good[field], "{field}");
    }
    assert_eq!(back.get("subcategory"), None);
}
