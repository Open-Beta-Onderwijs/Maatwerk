// SPDX-License-Identifier: AGPL-3.0-or-later

use std::fs;

use serde_json::json;

use super::*;
use crate::error::Error;

fn rel(s: &str) -> RelPath {
    RelPath::parse(s).unwrap()
}

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let mut storage =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    storage.set_app_version(PO_EXAM_MIN_APP_VERSION);
    storage
        .write_json(
            &rel("school.json"),
            &json!({"naam": "School", "minAppVersion": "0.9.0", "_meta": {"rev": 3}}),
            Expect::Any,
        )
        .unwrap();
    (tmp, storage)
}

fn rubric(id: &str) -> Value {
    json!({
        "id": id, "naam": "Onderzoeksverslag", "subject": "nat",
        "schoolsoort": ["Havo"], "jaarlagen": ["4"], "obs_ids": [],
        "categories": [
            {"id": "a", "naam": "Theorie", "max": 4, "soort": "normaal", "obs_ids": [],
             "niveaus": [{"min": 0, "max": 2, "uitleg": "x"}, {"min": 3, "max": 4, "uitleg": "y"}]},
            {"id": "b", "naam": "Extra", "max": 2, "soort": "bonus", "obs_ids": [],
             "niveaus": [{"min": 0, "max": 0, "uitleg": "x"}, {"min": 1, "max": 2, "uitleg": "y"}]}
        ]
    })
}

fn po_exam(year: &str, id: &str, rubric_id: &str) -> (RelPath, Value) {
    (
        rel(&format!("{year}/exams/{id}.json")),
        json!({"id": id, "title": format!("PO {id}"), "subject": "nat", "kind": "po",
               "rubric_id": rubric_id}),
    )
}

#[test]
fn a_po_exam_raises_nothing_below_the_folder_floor() {
    // Step 22 raised to 0.13.0 on the first PO; that is below the folder floor (decision 228,
    // review 1.0 m31), so nothing is raised any more.
    let (_t, s) = setup();
    s.write_json(
        &rel("2026-2027/exams/t1.json"),
        &json!({"id": "t1", "kind": "toets"}),
        Expect::Missing,
    )
    .unwrap();
    assert_eq!(min_version(&s), "0.9.0");
    let (_, exam) = po_exam("2026-2027", "p1", "r1");
    s.write_json(&rel("2026-2027/Exams/p1.JSON"), &exam, Expect::Missing)
        .unwrap();
    assert_eq!(min_version(&s), "0.9.0");
    assert!(!is_exam_path("exams/p1.json"));
    assert!(!is_exam_path("2026-2027/exams/a/p1.json"));
    assert!(!is_exam_path("2026-2027/scores/p1.json"));
}

#[test]
fn a_po_grading_raises_nothing_below_the_folder_floor() {
    // Step 23 raised to 0.14.0 on the first PO grading; below the folder floor (decision 228).
    let (_t, mut s) = setup();
    s.set_app_version(PO_GRADING_MIN_APP_VERSION);
    let path = rel("2026-2027/scores/nat/s1.json");
    s.write_json(
        &path,
        &json!({"scores": {"t1": {"q1": 2}}}),
        Expect::Missing,
    )
    .unwrap();
    s.write_json(&path, &json!({"scores": {}, "po": {}}), Expect::Any)
        .unwrap();
    assert_eq!(min_version(&s), "0.9.0");
    let graded = json!({"scores": {"p1": {"a": 3}}, "po": {"p1": {"projectgroep": "g1",
        "groupLines": [], "ownLines": []}}});
    s.write_json(&rel("2026-2027/Scores/nat/s1.JSON"), &graded, Expect::Any)
        .unwrap();
    assert_eq!(min_version(&s), "0.9.0");
    assert!(has_po_grading(&graded));
    assert!(is_score_path("2026-2027/Scores/nat/s1.JSON"));
    assert!(!is_score_path("2026-2027/scores/s1.json"));
    assert!(!is_score_path("scores/nat/s1.json"));
    assert!(!is_score_path("2026-2027/exams/nat/s1.json"));
}

fn min_version(s: &Storage) -> String {
    s.read_json(&rel("school.json")).unwrap().unwrap()["minAppVersion"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn message(e: Error) -> String {
    match e {
        Error::InvalidArgument { message } | Error::EditLocked { message, .. } => message,
        other => panic!("expected a refusal, got {other:?}"),
    }
}

#[test]
fn a_refused_write_raises_nothing() {
    // Review 21 m1: a CAS that will fail leaves minAppVersion alone.
    let (_t, s) = setup();
    let err = s
        .write_json(&rel("rubrics/r1.json"), &rubric("r1"), Expect::Hash("nope"))
        .unwrap_err();
    assert!(matches!(err, Error::Conflict { .. }), "{err:?}");
    let obs = json!({"id": "o1", "toetstypes": ["po"]});
    s.write_json(
        &rel("observaties/o1.json"),
        &json!({"id": "o1"}),
        Expect::Any,
    )
    .unwrap();
    let err = s
        .write_json(&rel("observaties/o1.json"), &obs, Expect::Missing)
        .unwrap_err();
    assert!(matches!(err, Error::Conflict { .. }), "{err:?}");
    assert_eq!(min_version(&s), "0.9.0");
}

#[test]
fn case_variants_of_the_path_are_guarded_too() {
    // Review 21 m4: Windows and macOS open Rubrics/X.JSON as rubrics/X.json.
    assert_eq!(rubric_id_of("Rubrics/r1.JSON"), Some("r1"));
    let (_t, s) = setup();
    let mut bad = rubric("r1");
    bad["categories"] = json!([]);
    let err = s
        .write_json(&rel("RUBRICS/r1.Json"), &bad, Expect::Missing)
        .unwrap_err();
    assert!(message(err).starts_with("Rubric niet opgeslagen"));
    s.write_json(
        &rel("Observaties/o1.json"),
        &json!({"id": "o1", "toetstypes": ["po"]}),
        Expect::Missing,
    )
    .unwrap();
}

#[test]
fn an_unreadable_rubric_in_use_is_refused_clearly() {
    let (_t, s) = setup();
    let path = rel("rubrics/r1.json");
    s.write_json(
        &path,
        &json!({"id": "r1", "categories": "kapot"}),
        Expect::Any,
    )
    .unwrap_err(); // the guard refuses writing it ...
    fs::create_dir_all(s.data_dir().resolve(&rel("rubrics")).unwrap()).unwrap();
    let bad = br#"{"id":"r1","categories":[{"id":"a","max":"x","soort":5,"niveaus":7}]}"#;
    fs::write(
        s.physical_path(&path).unwrap(),
        s.codec().seal(&path, bad).unwrap(),
    )
    .unwrap(); // ... so it is written by hand
    let (exam_path, exam) = po_exam("2025-2026", "p1", "r1");
    s.write_json(&exam_path, &exam, Expect::Any).unwrap();
    let err = s.write_json(&path, &rubric("r1"), Expect::Any).unwrap_err();
    assert!(message(err).contains("onleesbaar"));
}

#[test]
fn rubric_path_and_exam_reference() {
    assert_eq!(rubric_id_of("rubrics/r1.json"), Some("r1"));
    assert_eq!(rubric_id_of("rubrics/.json"), None);
    assert_eq!(rubric_id_of("rubrics/a/b.json"), None);
    assert_eq!(rubric_id_of("observaties/r1.json"), None);
    assert_eq!(exam_rubric_id(&json!({"rubric_id": "r"})), Some("r"));
    assert_eq!(exam_rubric_id(&json!({"rubric_id": ""})), None);
    assert_eq!(exam_rubric_id(&json!({})), None);
}

#[test]
fn a_raise_above_the_floor_keeps_the_rest_of_school_json() {
    // Every raise of today is at or below the folder floor (decision 228, review 1.0 m31) and
    // does nothing; a later one above it still works.
    let (_t, s) = setup();
    s.write_json(&rel("rubrics/r1.json"), &rubric("r1"), Expect::Missing)
        .unwrap();
    assert_eq!(min_version(&s), "0.9.0", "0.12 is below the floor");
    ensure_min_app_version(&s, crate::app_version::FOLDER_MIN_APP_VERSION).unwrap();
    assert_eq!(min_version(&s), "0.9.0", "the floor itself is not written");
    ensure_min_app_version(&s, "0.48.0").unwrap();
    assert_eq!(min_version(&s), "0.48.0");
    let school = s.read_json(&rel("school.json")).unwrap().unwrap();
    assert_eq!(school["_meta"]["rev"], json!(4));
    assert_eq!(school["_meta"]["updatedBy"], Value::Null);
    assert_eq!(school["naam"], json!("School"), "the rest is kept");
}

#[test]
fn a_higher_minimum_is_kept() {
    let (_t, mut s) = setup();
    s.set_app_version("0.60.0");
    s.write_json(
        &rel("school.json"),
        &json!({"minAppVersion": "0.50.0"}),
        Expect::Any,
    )
    .unwrap();
    ensure_min_app_version(&s, "0.48.0").unwrap();
    assert_eq!(min_version(&s), "0.50.0");
}

#[test]
fn po_observaties_raise_nothing_below_the_folder_floor() {
    let (_t, s) = setup();
    let obs = |t: Value| json!({"id": "o1", "naam": "x", "toetstypes": t});
    s.write_json(
        &rel("observaties/o1.json"),
        &obs(json!(["toets"])),
        Expect::Any,
    )
    .unwrap();
    s.write_json(
        &rel("observaties/o1.json"),
        &json!({"id": "o1"}),
        Expect::Any,
    )
    .unwrap();
    assert_eq!(min_version(&s), "0.9.0");
    s.write_json(
        &rel("observaties/o1.json"),
        &obs(json!(["toets", "po"])),
        Expect::Any,
    )
    .unwrap();
    assert_eq!(min_version(&s), "0.9.0");
}

#[test]
fn an_older_app_cannot_write_after_the_raise() {
    let (_t, mut s) = setup();
    ensure_min_app_version(&s, "0.48.0").unwrap();
    s.set_app_version("0.47.0");
    let err = s
        .write_json(
            &rel("observaties/o1.json"),
            &json!({"id": "o1"}),
            Expect::Any,
        )
        .unwrap_err();
    assert!(matches!(err, Error::ReadOnly { .. }), "{err:?}");
}

#[test]
fn an_invalid_rubric_is_refused_and_nothing_changes() {
    let (_t, s) = setup();
    let mut bad = rubric("r1");
    bad["naam"] = json!("");
    bad["categories"][0]["niveaus"][1]["min"] = json!(0);
    bad["categories"][1]["niveaus"][1]["min"] = json!(2);
    let err = s
        .write_json(&rel("rubrics/r1.json"), &bad, Expect::Missing)
        .unwrap_err();
    assert_eq!(
        message(err),
        "Rubric niet opgeslagen: Geef de rubric een naam; Theorie: Twee niveaus beginnen bij 0; \
         Extra: Niet gedekt: 1"
    );
    assert!(s.read_json(&rel("rubrics/r1.json")).unwrap().is_none());
    assert_eq!(min_version(&s), "0.9.0", "a refused rubric raises nothing");
}

#[test]
fn the_id_must_match_the_file() {
    let (_t, s) = setup();
    let err = s
        .write_json(&rel("rubrics/r2.json"), &rubric("r1"), Expect::Missing)
        .unwrap_err();
    assert_eq!(
        message(err),
        "Rubric niet opgeslagen: het id hoort r2 te zijn"
    );
}

#[test]
fn usage_counts_exams_in_every_year() {
    let (_t, s) = setup();
    for (year, id, r) in [
        ("2024-2025", "p1", "r1"),
        ("2025-2026", "p2", "r1"),
        ("2025-2026", "p3", "r2"),
    ] {
        let (path, exam) = po_exam(year, id, r);
        s.write_json(&path, &exam, Expect::Any).unwrap();
    }
    let (path, _) = po_exam("2025-2026", "t1", "");
    s.write_json(&path, &json!({"id": "t1", "kind": "toets"}), Expect::Any)
        .unwrap();
    let u = usage(&s).unwrap();
    assert_eq!(u.len(), 2);
    assert_eq!(
        u["r1"]
            .iter()
            .map(|x| x.exam_id.as_str())
            .collect::<Vec<_>>(),
        ["p2", "p1"],
        "newest year first"
    );
    assert_eq!(u["r1"][0].naam, "PO p2");
    assert_eq!(u["r2"][0].year, "2025-2026");
}

#[test]
fn a_rubric_in_use_keeps_max_and_soort_but_names_and_levels_change() {
    let (_t, s) = setup();
    let path = rel("rubrics/r1.json");
    s.write_json(&path, &rubric("r1"), Expect::Missing).unwrap();
    let (exam_path, exam) = po_exam("2025-2026", "p1", "r1");
    s.write_json(&exam_path, &exam, Expect::Any).unwrap();

    let mut ok = rubric("r1");
    ok["naam"] = json!("Verslag");
    ok["categories"][0]["naam"] = json!("Kennis");
    ok["categories"][0]["niveaus"][0]["titel"] = json!("Onvoldoende");
    s.write_json(&path, &ok, Expect::Any).unwrap();

    let mut locked = ok.clone();
    locked["categories"][0]["max"] = json!(5);
    locked["categories"][0]["niveaus"][1]["max"] = json!(5);
    locked["categories"][1]["soort"] = json!("diagnostisch");
    let err = s.write_json(&path, &locked, Expect::Any).unwrap_err();
    assert_eq!(
        message(err),
        "Rubric niet opgeslagen: in gebruik bij 1 PO, dus maxima en soort liggen vast. \
         Het maximum van \"Kennis\" is gewijzigd (4 → 5); \
         De soort van \"Extra\" is gewijzigd (Bonus → Diagnostisch)"
    );
    assert_eq!(
        s.read_json(&path).unwrap().unwrap()["naam"],
        json!("Verslag")
    );

    // Not in use any more: free again.
    s.delete(&exam_path).unwrap();
    s.write_json(&path, &locked, Expect::Any).unwrap();
}

#[test]
fn a_rubric_in_use_cannot_be_deleted() {
    let (_t, s) = setup();
    let path = rel("rubrics/r1.json");
    s.write_json(&path, &rubric("r1"), Expect::Missing).unwrap();
    for id in ["p1", "p2"] {
        let (exam_path, exam) = po_exam("2025-2026", id, "r1");
        s.write_json(&exam_path, &exam, Expect::Any).unwrap();
    }
    let err = s.delete(&path).unwrap_err();
    assert_eq!(
        message(err),
        "Deze rubric is in gebruik bij 2 PO's en kan niet verwijderd worden"
    );
    assert!(s.read_json(&path).unwrap().is_some());
    for id in ["p1", "p2"] {
        s.delete(&po_exam("2025-2026", id, "r1").0).unwrap();
    }
    s.delete(&path).unwrap();
    assert!(s.read_json(&path).unwrap().is_none());
}

#[test]
fn without_school_json_a_rubric_is_still_saved() {
    let tmp = tempfile::tempdir().unwrap();
    let mut s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    s.set_app_version(PO_MIN_APP_VERSION);
    s.write_json(&rel("rubrics/r1.json"), &rubric("r1"), Expect::Missing)
        .unwrap();
    assert!(!s.physical_path(&rel("school.json")).unwrap().exists());
    assert!(s.physical_path(&rel("rubrics/r1.json")).unwrap().is_file());
}

/// A rubric in use (r1 by p1) with a locked change: another max.
fn locked_change() -> Value {
    let mut changed = rubric("r1");
    changed["categories"][0]["max"] = json!(5);
    changed["categories"][0]["niveaus"][1]["max"] = json!(5);
    changed
}

#[test]
fn an_unreadable_exam_file_blocks_a_locked_change_and_a_delete() {
    // Review 21 m2: the "in use" scan failed open (an unreadable exam file was skipped), so a
    // locked change or a delete could pass. It now refuses and names the file.
    let (_t, s) = setup();
    let path = rel("rubrics/r1.json");
    s.write_json(&path, &rubric("r1"), Expect::Missing).unwrap();
    let exams = rel("2025-2026/exams");
    fs::create_dir_all(s.data_dir().resolve(&exams).unwrap()).unwrap();
    let kapot = rel("2025-2026/exams/kapot.json");
    fs::write(
        s.physical_path(&kapot).unwrap(),
        s.codec().seal(&kapot, b"{ niet af").unwrap(),
    )
    .unwrap();
    let err = message(
        s.write_json(&path, &locked_change(), Expect::Any)
            .unwrap_err(),
    );
    assert!(err.contains("2025-2026/exams/kapot.json"), "{err}");
    assert!(err.contains("Gegevenscontrole"), "{err}");
    let err = message(s.delete(&path).unwrap_err());
    assert!(err.contains("2025-2026/exams/kapot.json"), "{err}");
    assert!(s.read_json(&path).unwrap().is_some());
    // A change that locks nothing still saves (the scan only runs for a rubric that exists).
    let mut renamed = rubric("r1");
    renamed["naam"] = json!("Nieuwe naam");
    s.write_json(&path, &renamed, Expect::Any).unwrap();
    // The listing for the UI stays lenient: it skips the broken file.
    assert!(usage(&s).unwrap().is_empty());
}

#[test]
fn a_locked_change_to_a_rubric_in_use_is_still_refused() {
    let (_t, s) = setup();
    let path = rel("rubrics/r1.json");
    s.write_json(&path, &rubric("r1"), Expect::Missing).unwrap();
    let (exam_path, exam) = po_exam("2025-2026", "p1", "r1");
    s.write_json(&exam_path, &exam, Expect::Any).unwrap();
    let err = message(
        s.write_json(&path, &locked_change(), Expect::Any)
            .unwrap_err(),
    );
    assert!(err.contains("in gebruik bij 1 PO"), "{err}");
    let err = s.delete(&path).unwrap_err().to_string();
    assert!(
        err.contains("in gebruik bij 1 PO en kan niet verwijderd"),
        "{err}"
    );
}

/// Review 1.0 n27: the rubric editor lists only the login vak's PO's, so a refusal because of a
/// PO of another vak says so instead of naming it.
#[test]
fn a_po_of_another_vak_is_named_as_such() {
    let (_t, s) = setup();
    let path = rel("rubrics/r1.json");
    s.write_json(&path, &rubric("r1"), Expect::Missing).unwrap();
    let (bio_path, mut bio) = po_exam("2025-2026", "p-bio", "r1");
    bio["subject"] = json!("bio");
    bio["title"] = json!("Geheim bio-PO");
    bio["jaarlaag"] = json!("4");
    s.write_json(&bio_path, &bio, Expect::Any).unwrap();
    let err = message(s.delete(&path).unwrap_err());
    assert_eq!(
        err,
        "Deze rubric is in gebruik bij 1 PO van een ander vak en kan niet verwijderd worden"
    );
    let err = message(
        s.write_json(&path, &locked_change(), Expect::Any)
            .unwrap_err(),
    );
    assert!(
        err.contains("in gebruik bij 1 PO van een ander vak,"),
        "{err}"
    );
    let mut narrower = rubric("r1");
    narrower["jaarlagen"] = json!(["5"]);
    let err = message(s.write_json(&path, &narrower, Expect::Any).unwrap_err());
    assert!(
        err.contains("gebruikt door een PO van een ander vak"),
        "{err}"
    );
    assert!(!err.contains("Geheim"), "{err}");

    let (nat_path, nat) = po_exam("2025-2026", "p-nat", "r1");
    s.write_json(&nat_path, &nat, Expect::Any).unwrap();
    let err = message(s.delete(&path).unwrap_err());
    assert!(
        err.contains("in gebruik bij 2 PO's (waarvan 1 van een ander vak)"),
        "{err}"
    );
}

/// Decision 9 (step 41): a jaarlaag or schoolsoort that a linked PO has stays in the rubric;
/// adding one, or removing one no linked PO has, stays allowed.
#[test]
fn a_rubric_keeps_the_jaarlagen_and_schoolsoorten_its_pos_have() {
    let (_t, s) = setup();
    let mut r = rubric("r1");
    r["schoolsoort"] = json!(["Havo", "Vwo"]);
    r["jaarlagen"] = json!(["4", "5"]);
    s.write_json(&rel("rubrics/r1.json"), &r, Expect::Any)
        .unwrap();
    let (exam, mut po) = po_exam("2025-2026", "p1", "r1");
    po["jaarlaag"] = json!(4);
    po["schoolsoort"] = json!(["Havo"]);
    s.write_json(&exam, &po, Expect::Any).unwrap();

    let mut no_4 = r.clone();
    no_4["jaarlagen"] = json!(["5"]);
    let msg = message(
        s.write_json(&rel("rubrics/r1.json"), &no_4, Expect::Any)
            .unwrap_err(),
    );
    assert!(msg.contains("jaarlaag 4"), "{msg}");
    let mut no_havo = r.clone();
    no_havo["schoolsoort"] = json!(["Vwo"]);
    let msg = message(
        s.write_json(&rel("rubrics/r1.json"), &no_havo, Expect::Any)
            .unwrap_err(),
    );
    assert!(msg.contains("Havo"), "{msg}");

    let mut free = r.clone();
    free["jaarlagen"] = json!(["4", "6"]); // 5 out (no PO), 6 in
    free["schoolsoort"] = json!(["Havo", "Mavo"]); // Vwo out (no PO), Mavo in
    s.write_json(&rel("rubrics/r1.json"), &free, Expect::Any)
        .unwrap();
}

#[test]
fn a_total_exam_must_be_well_formed() {
    // Step 47 (decision 99): a malformed total exam is refused before anything is written. Its
    // raise to 0.40.0 is below the folder floor (decision 228), so nothing is raised.
    let (_t, mut s) = setup();
    s.set_app_version(crate::total_exam::TOTAL_EXAM_MIN_APP_VERSION);
    let path = rel("2026-2027/exams/t1.json");
    let mut exam = json!({"id": "t1", "kind": "toets", "structureMode": "total", "questions": [
        {"id": "P", "max_points": 28, "rtti": "R"},
        {"id": "B", "max_points": 4, "rtti": "", "kind": "bonus"},
        {"id": "D", "max_points": 0, "rtti": "", "kind": "diag"}
    ]});
    let err = s.write_json(&path, &exam, Expect::Missing).unwrap_err();
    assert!(matches!(err, Error::InvalidArgument { .. }), "{err:?}");
    assert!(s.read_json(&path).unwrap().is_none());
    assert_eq!(min_version(&s), "0.9.0");
    exam["questions"][0]["rtti"] = json!("");
    s.write_json(&path, &exam, Expect::Missing).unwrap();
    assert_eq!(min_version(&s), "0.9.0");
}
