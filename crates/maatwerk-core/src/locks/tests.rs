// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;

use super::*;
use crate::storage::Expect;

pub(super) fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let storage =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    (tmp, storage)
}

pub(super) fn put(s: &Storage, rel: &str, value: serde_json::Value) {
    s.write_json(&RelPath::parse(rel).unwrap(), &value, Expect::Any)
        .unwrap();
}

fn put_school(s: &Storage) {
    put(s, "school.json", crate::vakken::items::tests::school_json());
}

#[test]
fn has_data_counts_scores_n_overrides_observaties_and_po() {
    let e = "e1";
    assert!(!has_data(&json!({}), e));
    assert!(!has_data(&json!({ "scores": { "e1": {} } }), e));
    assert!(!has_data(&json!({ "scores": { "e2": { "q1": 1 } } }), e));
    assert!(has_data(&json!({ "scores": { "e1": { "q1": 0 } } }), e));
    // "N" (niet gemaakt) is something the teacher entered.
    assert!(has_data(&json!({ "scores": { "e1": { "q1": "N" } } }), e));
    assert!(!has_data(&json!({ "overrides": { "e1": null } }), e));
    assert!(has_data(
        &json!({ "overrides": { "e1": { "cijfer": 6 } } }),
        e
    ));
    assert!(!has_data(&json!({ "observations": { "e1": [] } }), e));
    assert!(has_data(&json!({ "observations": { "e1": ["o1"] } }), e));
    assert!(!has_data(&json!({ "po": { "e1": {} } }), e));
    assert!(has_data(&json!({ "po": { "e1": { "ownLines": [] } } }), e));
    assert!(has_any_data(&json!({ "po": { "e9": { "x": 1 } } })));
    assert!(!has_any_data(
        &json!({ "scores": { "e9": {} }, "student_id": "1" })
    ));
}

#[test]
fn exam_and_student_data_come_from_the_score_folder() {
    let (_t, s) = setup();
    put(
        &s,
        "2025-2026/scores/nat/101.json",
        json!({ "scores": { "e1": { "q1": 2 } } }),
    );
    put(
        &s,
        "2025-2026/scores/nat/102.json",
        json!({ "scores": { "e1": {} } }),
    );
    put(
        &s,
        "2025-2026/scores/bio/103.json",
        json!({ "observations": { "b1": ["o"] } }),
    );
    assert!(exam_has_data(&s, "2025-2026", "nat", "e1").unwrap());
    assert!(!exam_has_data(&s, "2025-2026", "nat", "e2").unwrap());
    assert!(
        !exam_has_data(&s, "2026-2027", "nat", "e1").unwrap(),
        "no folder: no data"
    );
    let ids: Vec<String> = students_with_data(&s, "2025-2026")
        .unwrap()
        .into_iter()
        .collect();
    assert_eq!(ids, ["101", "103"]);
}

#[test]
fn an_unreadable_score_file_refuses_instead_of_counting_as_empty() {
    let (_t, s) = setup();
    let path = s
        .physical_path(&RelPath::parse("2025-2026/scores/nat/101.json").unwrap())
        .unwrap();
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, b"{ half").unwrap();
    let err = exam_has_data(&s, "2025-2026", "nat", "e1").unwrap_err();
    assert_eq!(err.code(), "edit_locked");
    assert!(err.to_string().contains("onleesbaar"), "{err}");
}

pub(super) fn rel(s: &str) -> RelPath {
    RelPath::parse(s).unwrap()
}

pub(super) fn locked(r: Result<impl std::fmt::Debug>) -> String {
    match r {
        Err(Error::EditLocked { message, .. }) => message,
        other => panic!("expected edit_locked, got {other:?}"),
    }
}

const STUDENTS: &str = "2025-2026/students-2025-2026.json";

fn students(ids: &[&str]) -> serde_json::Value {
    json!({ "students": ids.iter().map(|id| json!({ "id": id, "voornaam": id })).collect::<Vec<_>>() })
}

/// 2.1: a student with data in the year, or in a group of the year, cannot be removed.
#[test]
fn students_with_data_or_a_group_cannot_be_removed() {
    let (_t, s) = setup();
    put(&s, STUDENTS, students(&["101", "102", "103"]));
    put(
        &s,
        "2025-2026/scores/nat/101.json",
        json!({ "scores": { "e1": { "q1": 1 } } }),
    );
    put(
        &s,
        "2025-2026/groups/g1.json",
        json!({ "id": "g1", "student_ids": ["102"] }),
    );
    let msg = locked(s.write_json(&rel(STUDENTS), &students(&["102", "103"]), Expect::Any));
    assert!(msg.contains("101") && msg.contains("scores"), "{msg}");
    let msg = locked(s.write_json(&rel(STUDENTS), &students(&["101", "103"]), Expect::Any));
    assert!(msg.contains("102") && msg.contains("groep"), "{msg}");
    // Without data and not in a group: fine; editing a name too.
    s.write_json(&rel(STUDENTS), &students(&["101", "102"]), Expect::Any)
        .unwrap();
}

const GROUP: &str = "2025-2026/groups/g1.json";

fn group(name: &str, jaarlaag: &str, ids: &[&str]) -> serde_json::Value {
    json!({ "id": "g1", "name": name, "jaarlaag": jaarlaag, "schoolsoort": ["havo"],
            "subject": "nat", "student_ids": ids, "docenten": [] })
}

/// 2.2: a group with students keeps its name, jaarlaag, schoolsoort and vak, and cannot go.
#[test]
fn a_group_with_students_keeps_its_fields_and_stays() {
    let (_t, s) = setup();
    put(&s, GROUP, group("3a", "3", &["101"]));
    locked(s.write_json(&rel(GROUP), &group("3b", "3", &["101"]), Expect::Any));
    locked(s.write_json(&rel(GROUP), &group("3a", "4", &["101"]), Expect::Any));
    let mut vak = group("3a", "3", &["101"]);
    vak["subject"] = json!("bio");
    locked(s.write_json(&rel(GROUP), &vak, Expect::Any));
    locked(s.delete(&rel(GROUP)));
    // The composition and the teachers may change (the voorzitter's job).
    let mut more = group("3a", "3", &["101", "102"]);
    more["docenten"] = json!(["t1"]);
    s.write_json(&rel(GROUP), &more, Expect::Any).unwrap();
    // A write that empties the group may change its fields too (the CSV import that replaces
    // a group, D34): nobody's scores stay with it.
    s.write_json(&rel(GROUP), &group("3c", "5", &[]), Expect::Any)
        .unwrap();
    s.write_json(&rel(GROUP), &more, Expect::Any).unwrap();
    // Empty again: everything is free.
    s.write_json(&rel(GROUP), &group("3a", "3", &[]), Expect::Any)
        .unwrap();
    s.write_json(&rel(GROUP), &group("3b", "4", &[]), Expect::Any)
        .unwrap();
    s.delete(&rel(GROUP)).unwrap();
}

/// A restore from a snapshot is a repair: the edit locks do not apply.
#[test]
fn a_restore_skips_the_edit_locks() {
    let (_t, s) = setup();
    put(&s, GROUP, group("3a", "3", &["101"]));
    unlocked(|| s.write_json(&rel(GROUP), &group("3b", "3", &["101"]), Expect::Any)).unwrap();
}

// ── Exams and families (2.3, 2.4, decision 5) ──────────────────────────────────────────────

const Y: &str = "2025-2026";

fn exam(id: &str, parent: Option<&str>) -> serde_json::Value {
    json!({ "id": id, "title": id, "subject": "nat", "kind": "test", "jaarlaag": "3",
            "schoolsoort": ["havo"], "type": "regular", "diagnostic": false, "weging": 1,
            "weging_se": 1, "periode": "1", "parent_id": parent, "obs_ids": ["o1"],
            "questions": [{ "id": "q1" }, { "id": "q2" }] })
}

fn exam_rel(id: &str) -> RelPath {
    rel(&format!("{Y}/exams/{id}.json"))
}

fn put_score(s: &Storage, student: &str, exam: &str) {
    put(
        s,
        &format!("{Y}/scores/nat/{student}.json"),
        json!({ "scores": { exam: { "q1": 1 } } }),
    );
}

/// 2.3, 10 m6: an exam with data or with herkansingen is not deleted; a question with data stays.
#[test]
fn an_exam_with_data_or_attempts_is_not_deleted_and_keeps_its_questions() {
    let (_t, s) = setup();
    put(&s, exam_rel("e1").as_str(), exam("e1", None));
    put(&s, exam_rel("e2").as_str(), exam("e2", None));
    put(&s, exam_rel("e2h").as_str(), exam("e2h", Some("e2")));
    put_score(&s, "101", "e1");
    let msg = locked(s.delete(&exam_rel("e1")));
    assert!(msg.contains("scores"), "{msg}");
    let msg = locked(s.delete(&exam_rel("e2")));
    assert!(msg.contains("herkansing"), "{msg}");
    let mut fewer = exam("e1", None);
    fewer["questions"] = json!([{ "id": "q1" }]);
    let msg = locked(s.write_json(&exam_rel("e1"), &fewer, Expect::Any));
    assert!(msg.contains("vraag"), "{msg}");
    // Adding a question, changing a title: fine.
    let mut more = exam("e1", None);
    more["questions"] = json!([{ "id": "q1" }, { "id": "q2" }, { "id": "q3" }]);
    more["title"] = json!("Toets 1");
    s.write_json(&exam_rel("e1"), &more, Expect::Any).unwrap();
    // Without data the questions are free, and so is deleting.
    let mut none = exam("e3", None);
    put(&s, exam_rel("e3").as_str(), none.clone());
    none["questions"] = json!([]);
    s.write_json(&exam_rel("e3"), &none, Expect::Any).unwrap();
    s.delete(&exam_rel("e3")).unwrap();
}

/// Review 41 m3: a scored test keeps its sectie, and the guards read that sectie's scores.
#[test]
fn a_scored_exam_keeps_its_sectie() {
    let (_t, s) = setup();
    put(&s, exam_rel("e1").as_str(), exam("e1", None));
    put_score(&s, "101", "e1");
    let mut moved = exam("e1", None);
    moved["subject"] = json!("bio");
    let msg = locked(s.write_json(&exam_rel("e1"), &moved, Expect::Any));
    assert!(msg.contains("de sectie ligt vast"), "{msg}");
    // Moving and dropping a question at once is still a question with data.
    moved["questions"] = json!([{ "id": "q1" }]);
    locked(s.write_json(&exam_rel("e1"), &moved, Expect::Any));
    // Without scores the sectie is free.
    put(&s, exam_rel("e2").as_str(), exam("e2", None));
    let mut free = exam("e2", None);
    free["subject"] = json!("bio");
    s.write_json(&exam_rel("e2"), &free, Expect::Any).unwrap();
}

/// Review 41 m4, n6: a family save never lets an attempt gain observaties, and its ids are
/// plain file names.
#[test]
fn a_family_save_refuses_gained_observaties_and_nested_ids() {
    let (_t, s) = setup();
    put(&s, exam_rel("e1").as_str(), exam("e1", None));
    put(&s, exam_rel("e1h").as_str(), exam("e1h", Some("e1")));
    let now = std::time::SystemTime::now();
    let mut gained = exam("e1h", Some("e1"));
    gained["obs_ids"] = json!(["o1", "nieuw"]);
    locked(save_exam_family(
        &s,
        Y,
        &[gained, exam("e1", None)],
        None,
        now,
    ));
    // Decision 207: not even one it already had (0.47 gave the original those).
    let mut own = exam("e1h", Some("e1"));
    own["obs_ids"] = json!(["o1", "eigen"]);
    unlocked(|| s.write_json(&exam_rel("e1h"), &own, Expect::Any)).unwrap();
    locked(save_exam_family(&s, Y, &[own, exam("e1", None)], None, now));
    let mut nested = exam("e1", None);
    nested["id"] = json!("x/e1");
    let err = save_exam_family(&s, Y, &[nested], None, now)
        .unwrap_err()
        .to_string();
    assert!(err.contains("Ongeldig toets-id"), "{err}");
}

fn po(id: &str, parent: Option<&str>) -> serde_json::Value {
    let mut e = exam(id, parent);
    e["kind"] = json!("po");
    e["rubric_id"] = json!("r1");
    e["questions"] = json!([]);
    e
}

/// Decision 8: a PO's jaarlaag, schoolsoort and rubric stay once its family has data (its
/// vakken follow decision 188, `vakken_are_added_freely_...`).
#[test]
fn a_po_with_data_keeps_its_scope_and_rubric() {
    let (_t, s) = setup();
    put(&s, exam_rel("p1").as_str(), po("p1", None));
    put(&s, exam_rel("p1h").as_str(), po("p1h", Some("p1")));
    // Data on the herkansing locks the original too.
    put_score(&s, "101", "p1h");
    for (field, value) in [
        ("jaarlaag", json!("4")),
        ("schoolsoort", json!(["vwo"])),
        ("rubric_id", json!("r2")),
    ] {
        let (mut changed, mut changed_h) = (po("p1", None), po("p1h", Some("p1")));
        changed[field] = value.clone();
        changed_h[field] = value;
        let msg = family_save(&s, vec![changed_h, changed]);
        assert!(msg.contains("scores"), "{field}: {msg}");
    }
    // Weging is not locked by data.
    let mut weging = po("p1", None);
    weging["weging"] = json!(2);
    let mut weging_h = po("p1h", Some("p1"));
    weging_h["weging"] = json!(2);
    save_exam_family(
        &s,
        Y,
        &[weging_h, weging],
        None,
        std::time::SystemTime::now(),
    )
    .unwrap();
}

fn family_save(s: &Storage, exams: Vec<serde_json::Value>) -> String {
    locked(save_exam_family(
        s,
        Y,
        &exams,
        None,
        std::time::SystemTime::now(),
    ))
}

/// Decision 5: family fields change for the whole family at once, through save_exam_family.
#[test]
fn family_fields_change_only_for_the_whole_family() {
    let (_t, s) = setup();
    put(&s, exam_rel("e1").as_str(), exam("e1", None));
    put(&s, exam_rel("e1h").as_str(), exam("e1h", Some("e1")));
    // A direct write of one member that changes a family field is refused.
    let mut orig = exam("e1", None);
    orig["weging"] = json!(2);
    let msg = locked(s.write_json(&exam_rel("e1"), &orig, Expect::Any));
    assert!(msg.contains("verzamelkaart"), "{msg}");
    let mut att = exam("e1h", Some("e1"));
    att["periode"] = json!("2");
    locked(s.write_json(&exam_rel("e1h"), &att, Expect::Any));
    // The family save needs every member, agreeing.
    let msg = family_save(&s, vec![orig.clone()]);
    assert!(msg.contains("e1h"), "{msg}");
    let msg = family_save(&s, vec![exam("e1h", Some("e1")), orig.clone()]);
    assert!(msg.contains("weging"), "{msg}");
    let mut att2 = exam("e1h", Some("e1"));
    att2["weging"] = json!(2);
    let saved = save_exam_family(
        &s,
        Y,
        &[att2, orig],
        Some("t1"),
        std::time::SystemTime::now(),
    )
    .unwrap();
    assert_eq!(saved.len(), 2);
    for id in ["e1", "e1h"] {
        let disk = s.read_json(&exam_rel(id)).unwrap().unwrap();
        assert_eq!(disk["weging"], json!(2), "{id}");
        assert_eq!(disk["_meta"]["updatedBy"], json!("t1"));
    }
    // Other fields of one member stay free: a title, the n-term, questions.
    let mut title = s.read_json(&exam_rel("e1h")).unwrap().unwrap();
    title["title"] = json!("Herkansing");
    s.write_json(&exam_rel("e1h"), &title, Expect::Any).unwrap();
}

/// Decision 5 (F-12): an attempt keeps every observatie of its original, never gains its own;
/// the original's observaties change through the family save.
#[test]
fn attempts_follow_the_originals_observaties() {
    let (_t, s) = setup();
    put(&s, exam_rel("e1").as_str(), exam("e1", None));
    let attempt = exam("e1h", Some("e1"));
    put(&s, exam_rel("e1h").as_str(), attempt.clone());
    let mut gains = attempt.clone();
    gains["obs_ids"] = json!(["o1", "o9"]);
    locked(s.write_json(&exam_rel("e1h"), &gains, Expect::Any));
    let mut drops = attempt.clone();
    drops["obs_ids"] = json!([]);
    locked(s.write_json(&exam_rel("e1h"), &drops, Expect::Any));
    let mut orig = exam("e1", None);
    orig["obs_ids"] = json!(["o1", "o2"]);
    locked(s.write_json(&exam_rel("e1"), &orig, Expect::Any));
    let mut follows = attempt.clone();
    follows["obs_ids"] = json!(["o1", "o2"]);
    save_exam_family(&s, Y, &[follows, orig], None, std::time::SystemTime::now()).unwrap();
    // A new attempt is a copy of its original.
    let mut new_att = exam("e1h2", Some("e1"));
    new_att["obs_ids"] = json!(["o1", "o2"]);
    s.write_json(&exam_rel("e1h2"), &new_att, Expect::Missing)
        .unwrap();
    let mut wrong = exam("e1h3", Some("e1"));
    wrong["weging"] = json!(5);
    wrong["obs_ids"] = json!(["o1", "o2"]);
    locked(s.write_json(&exam_rel("e1h3"), &wrong, Expect::Missing));
}

// ── Observaties (2.6, decisions 12, 13) ───────────────────────────────────────────────────

const OBS: &str = "observaties/o1.json";

fn obs(
    jaarlagen: &[&str],
    schoolsoort: &[&str],
    subjects: &[&str],
    tt: &[&str],
) -> serde_json::Value {
    json!({ "id": "o1", "naam": "Rekenfout", "jaarlagen": jaarlagen, "schoolsoort": schoolsoort,
            "subjects": subjects, "toetstypes": tt })
}

/// Decision 13 and 2.6: an observatie a test, a rubric or an opdracht links is not deleted.
#[test]
fn a_linked_observatie_is_not_deleted() {
    let (_t, s) = setup();
    put(&s, OBS, obs(&["3"], &[], &["nat"], &["toets", "po"]));
    s.delete(&rel(OBS)).unwrap();
    for (file, link) in [
        (
            format!("{Y}/exams/e1.json"),
            json!({ "id": "e1", "title": "Toets 1", "subject": "nat",
            "jaarlaag": "3", "schoolsoort": ["havo"], "obs_ids": ["o1"] }),
        ),
        (
            "rubrics/r1.json".to_owned(),
            json!({ "id": "r1", "naam": "Verslag",
            "categories": [{ "id": "c", "obs_ids": ["o1"] }] }),
        ),
        (
            "opdrachten/op1/opdracht.json".to_owned(),
            json!({ "id": "op1", "naam": "Breuken",
            "observaties": ["o1"] }),
        ),
    ] {
        put(&s, OBS, obs(&["3"], &[], &["nat"], &["toets", "po"]));
        // Written raw: a fixture, not a rubric the guard would check.
        let path = s.physical_path(&rel(&file)).unwrap();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let bytes = serde_json::to_vec(&link).unwrap();
        std::fs::write(&path, s.codec().seal(&rel(&file), &bytes).unwrap()).unwrap();
        let msg = locked(s.delete(&rel(OBS)));
        let named = ["Toets 1", "Verslag", "Breuken"]
            .iter()
            .any(|n| msg.contains(n));
        assert!(named, "{msg}");
        std::fs::remove_file(&path).unwrap();
    }
}

/// Decision 12: a jaarlaag, schoolsoort or vak a linked test or rubric uses stays; toetstype
/// Toets stays while a test uses it, PO while a rubric does.
#[test]
fn a_linked_observatie_keeps_what_its_tests_and_rubrics_use() {
    let (_t, s) = setup();
    put(
        &s,
        OBS,
        obs(
            &["3", "4"],
            &["havo", "vwo"],
            &["nat", "bio"],
            &["toets", "po"],
        ),
    );
    put(
        &s,
        &format!("{Y}/exams/e1.json"),
        json!({ "id": "e1", "title": "Toets 1",
        "subject": "nat", "jaarlaag": "3", "schoolsoort": ["havo"], "obs_ids": ["o1"] }),
    );
    let write = |v: serde_json::Value| s.write_json(&rel(OBS), &v, Expect::Any);
    locked(write(obs(
        &["4"],
        &["havo", "vwo"],
        &["nat", "bio"],
        &["toets", "po"],
    )));
    locked(write(obs(
        &["3", "4"],
        &["vwo"],
        &["nat", "bio"],
        &["toets", "po"],
    )));
    locked(write(obs(
        &["3", "4"],
        &["havo", "vwo"],
        &["bio"],
        &["toets", "po"],
    )));
    locked(write(obs(
        &["3", "4"],
        &["havo", "vwo"],
        &["nat", "bio"],
        &["po"],
    )));
    // What no link uses is free; so is widening (empty schoolsoort means all).
    write(obs(&["3", "5"], &[], &["nat"], &["toets"])).unwrap();
    // From "all schoolsoorten" to a list without the test's one is a narrowing too.
    locked(write(obs(&["3", "5"], &["vwo"], &["nat"], &["toets"])));
    // No jaarlagen means all of them, as in the Observaties tab's filters.
    write(obs(&[], &[], &["nat"], &["toets"])).unwrap();
    locked(write(obs(&["4"], &[], &["nat"], &["toets"])));
}

/// Ultrareview 1.0 (4): a jaarlaag in a list may be a number (`3` is `"3"`), in the observatie
/// and in the rubric that links it.
#[test]
fn numeric_jaarlagen_lock_as_texts_do() {
    let (_t, s) = setup();
    let mut numbers = obs(&[], &[], &["nat"], &["po"]);
    numbers["jaarlagen"] = json!([3, 4]);
    put(&s, OBS, numbers);
    s.write_text(
        &rel("rubrics/r1.json"),
        r#"{ "id": "r1", "naam": "Verslag", "subject": "nat", "jaarlagen": [3], "obs_ids": ["o1"] }"#,
        Expect::Any,
    )
    .unwrap();
    let write = |v: serde_json::Value| s.write_json(&rel(OBS), &v, Expect::Any);
    let msg = locked(write(obs(&["4"], &[], &["nat"], &["po"])));
    assert!(msg.contains("jaarlaag 3"), "{msg}");
    write(obs(&["3"], &[], &["nat"], &["po"])).unwrap();
}

/// A test without vakken fits an observatie with any vak of its sectie: one may go, not the last.
#[test]
fn a_test_without_vakken_keeps_one_vak_of_its_sectie() {
    let (_t, s) = setup();
    put_school(&s);
    put(&s, OBS, obs(&["3"], &[], &["x-wisob", "1024"], &["toets"]));
    // Damaged data (no vakken): seeded past the guards.
    let older = json!({ "id": "e1", "title": "Toets 1",
        "subject": "wi", "jaarlaag": "3", "schoolsoort": ["havo"], "obs_ids": ["o1"] });
    unlocked(|| s.write_json(&rel(&format!("{Y}/exams/e1.json")), &older, Expect::Any)).unwrap();
    let write = |v: serde_json::Value| s.write_json(&rel(OBS), &v, Expect::Any);
    write(obs(&["3"], &[], &["x-wisob"], &["toets"])).unwrap();
    let msg = locked(write(obs(&["3"], &[], &["nat"], &["toets"])));
    assert!(msg.contains("vak Wiskunde"), "{msg}");
}

fn pbd(mode: &str) -> serde_json::Value {
    let mut e = exam("e1", None);
    e["structureMode"] = json!(mode);
    e["questions"] = json!([
        { "id": "P", "max_points": 28, "rtti": "" },
        { "id": "B", "max_points": 4, "rtti": "", "kind": "bonus" },
        { "id": "D", "max_points": 0, "rtti": "", "kind": "diag" }
    ]);
    e
}

/// Decision 99: "alleen puntentotaal" is chosen or dropped only while the exam has no data, even
/// when the question ids stay the same.
#[test]
fn a_scored_exam_keeps_its_total_mode() {
    let (_t, s) = setup();
    put(&s, exam_rel("e1").as_str(), pbd("roman"));
    // Without data: free both ways.
    s.write_json(&exam_rel("e1"), &pbd("total"), Expect::Any)
        .unwrap();
    s.write_json(&exam_rel("e1"), &pbd("seq"), Expect::Any)
        .unwrap();
    put(
        &s,
        &format!("{Y}/scores/nat/101.json"),
        json!({ "scores": { "e1": { "P": 20 } } }),
    );
    let msg = locked(s.write_json(&exam_rel("e1"), &pbd("total"), Expect::Any));
    assert!(msg.contains("puntentotaal"), "{msg}");
    // Another numbering of an ordinary exam stays free.
    s.write_json(&exam_rel("e1"), &pbd("roman"), Expect::Any)
        .unwrap();
    // And a scored total exam stays one.
    put(&s, exam_rel("e2").as_str(), {
        let mut e = pbd("total");
        e["id"] = json!("e2");
        e
    });
    put(
        &s,
        &format!("{Y}/scores/nat/102.json"),
        json!({ "scores": { "e2": { "B": 1 } } }),
    );
    let mut back = pbd("seq");
    back["id"] = json!("e2");
    let msg = locked(s.write_json(&exam_rel("e2"), &back, Expect::Any));
    assert!(msg.contains("puntentotaal"), "{msg}");
}

fn wi_exam(id: &str, parent: Option<&str>, subs: &[&str]) -> serde_json::Value {
    let mut e = exam(id, parent);
    e["subject"] = json!("wi");
    e["jaarlaag"] = json!("5");
    e["vakken"] = json!(subs);
    e
}

fn wi_score(s: &Storage, student: &str, exam: &str) {
    put(
        s,
        &format!("{Y}/scores/wi/{student}.json"),
        json!({ "scores": { exam: { "q1": 1 } } }),
    );
}

/// Decision 188: a vak can always be added; one is removed only while no student of its
/// groups has data for the family (the herkansing's data counts too).
#[test]
fn vakken_are_added_freely_and_removed_only_without_their_scores() {
    let (_t, s) = setup();
    put_school(&s);
    let group = |id: &str, vak: &str, students: &[&str]| {
        put(
            &s,
            &format!("{Y}/groups/{id}.json"),
            json!({ "id": id, "name": id, "subject": "wi", "vak": vak, "jaarlaag": "5",
                    "student_ids": students }),
        );
    };
    group("ga", "1024", &["101"]);
    group("gc", "1026", &["201"]);
    put(&s, exam_rel("w1").as_str(), wi_exam("w1", None, &["1024"]));
    wi_score(&s, "101", "w1");
    let write = |e: serde_json::Value| s.write_json(&exam_rel("w1"), &e, Expect::Any);
    // Adding C to an A test with A scores: fine; removing C again: no C scores, fine.
    write(wi_exam("w1", None, &["1024", "1026"])).unwrap();
    write(wi_exam("w1", None, &["1024"])).unwrap();
    write(wi_exam("w1", None, &["1024", "1026"])).unwrap();
    // A has scores: it stays.
    let msg = locked(write(wi_exam("w1", None, &["1026"])));
    assert!(msg.contains("Wiskunde A"), "{msg}");
    // A C score on a herkansing locks C on the original.
    put(
        &s,
        exam_rel("w1h").as_str(),
        wi_exam("w1h", Some("w1"), &["1024", "1026"]),
    );
    wi_score(&s, "201", "w1h");
    let msg = family_save(
        &s,
        vec![
            wi_exam("w1h", Some("w1"), &["1024"]),
            wi_exam("w1", None, &["1024"]),
        ],
    );
    assert!(msg.contains("Wiskunde C"), "{msg}");
    // Adding B to the family together: fine.
    save_exam_family(
        &s,
        Y,
        &[
            wi_exam("w1h", Some("w1"), &["1024", "1025", "1026"]),
            wi_exam("w1", None, &["1024", "1025", "1026"]),
        ],
        None,
        std::time::SystemTime::now(),
    )
    .unwrap();
    // A herkansing on its own cannot differ from its original (decision 5).
    let msg = locked(s.write_json(
        &exam_rel("w1h"),
        &wi_exam("w1h", Some("w1"), &["1024", "1025", "1026", "1027"]),
        Expect::Any,
    ));
    assert!(msg.contains("vak hoort bij de verzamelkaart"), "{msg}");
}

/// Decision 188: an observatie fits a test when it names one of the test's vakken; a test without
/// any takes every vak of the sectie.
#[test]
fn observaties_fit_a_test_by_its_vakken() {
    let school = crate::vakken::items::tests::school();
    let obs = |vakken: &[&str]| json!({ "id": "o", "subjects": vakken, "toetstypes": ["toets"] });
    let misfits =
        |vakken: &[&str], e: &serde_json::Value| obs_misfits_test(&school, &obs(vakken), e);
    let ac = wi_exam("t", None, &["1024", "1026"]);
    assert!(misfits(&["1024"], &ac).is_empty());
    assert!(misfits(&["1025", "1026"], &ac).is_empty());
    assert_eq!(misfits(&["1025"], &ac), ["vak Wiskunde A/Wiskunde C"]);
    assert_eq!(misfits(&["x-wisob"], &ac), ["vak Wiskunde A/Wiskunde C"]);
    let none = wi_exam("t", None, &[]);
    assert!(misfits(&["1027"], &none).is_empty());
    assert_eq!(misfits(&["1023"], &none), ["vak Wiskunde"]);
}

/// Decision 189, M3 decision 58: an exam is written only with a vak, and only vakken of its sectie.
#[test]
fn an_exam_is_written_only_with_vakken_of_its_sectie() {
    let (_t, s) = setup();
    put_school(&s);
    let write =
        |subs: &[&str]| s.write_json(&exam_rel("w3"), &wi_exam("w3", None, subs), Expect::Any);
    assert!(locked(write(&[])).contains("minstens één vak"));
    assert!(locked(write(&["1023"])).contains("hoort bij sectie nat"));
    assert!(locked(write(&["wisa"])).contains("hoort bij geen sectie"));
    write(&["1024", "1026"]).unwrap();
}

/// M3 decision 63: the vak of a group with students is filled in once, then it stays.
#[test]
fn an_unknown_vak_of_a_group_can_be_filled_in() {
    let (_t, s) = setup();
    let path = rel(&format!("{Y}/groups/g.json"));
    let group = |vak: serde_json::Value| {
        json!({ "id": "g", "name": "4awi", "subject": "wi", "jaarlaag": "4", "vak": vak,
                "student_ids": ["101"] })
    };
    s.write_json(&path, &group(json!(null)), Expect::Any)
        .unwrap();
    s.write_json(&path, &group(json!("1024")), Expect::Any)
        .unwrap();
    let msg = locked(s.write_json(&path, &group(json!("1025")), Expect::Any));
    assert!(msg.contains("vak ligt vast"), "{msg}");
}

/// A havo 5 exam of wiskunde A (1024) with these groups.
fn groepen_exam(id: &str, parent: Option<&str>, groepen: &[&str]) -> serde_json::Value {
    let mut e = wi_exam(id, parent, &["1024"]);
    e["groepen"] = json!(groepen);
    e
}

fn put_groepen(s: &Storage) {
    put_school(s);
    for (id, soort, vak, jaarlaag, student) in [
        ("ga1", "havo", json!("1024"), "5", "101"),
        ("ga2", "havo", json!("1024"), "5", "102"),
        ("gb", "havo", json!("1025"), "5", "103"),
        ("gv", "vwo", json!("1024"), "5", "104"),
        ("g4", "havo", json!("1024"), "4", "105"),
        ("gx", "havo", json!(null), "5", "106"),
    ] {
        put(
            s,
            &format!("{Y}/groups/{id}.json"),
            json!({ "id": id, "name": id, "subject": "wi", "vak": vak, "jaarlaag": jaarlaag,
                    "schoolsoort": [soort], "student_ids": [student] }),
        );
    }
}

/// M3 decision 47: a group with scores for the exam (or for its herkansing) stays; one without may
/// go, but one group remains.
#[test]
fn a_group_with_scores_stays_in_its_exam() {
    let (_t, s) = setup();
    put_groepen(&s);
    let write = |e: serde_json::Value| s.write_json(&exam_rel("w1"), &e, Expect::Any);
    let msg = locked(write(groepen_exam("w1", None, &[])));
    assert!(msg.contains("minstens één groep"), "{msg}");
    write(groepen_exam("w1", None, &["ga1", "ga2", "gx"])).unwrap();
    wi_score(&s, "101", "w1");
    let msg = locked(write(groepen_exam("w1", None, &["ga2"])));
    assert!(msg.contains("Groep ga1 heeft al scores"), "{msg}");
    write(groepen_exam("w1", None, &["ga1"])).unwrap();
    // The order says nothing.
    write(groepen_exam("w1", None, &["ga2", "ga1"])).unwrap();

    // Data on the herkansing locks the group for the family.
    let family = |groepen: &[&str]| {
        vec![
            groepen_exam("w1h", Some("w1"), groepen),
            groepen_exam("w1", None, groepen),
        ]
    };
    put(
        &s,
        exam_rel("w1h").as_str(),
        groepen_exam("w1h", Some("w1"), &["ga1", "ga2"]),
    );
    wi_score(&s, "102", "w1h");
    let msg = family_save(&s, family(&["ga1"]));
    assert!(msg.contains("Groep ga2 heeft al scores"), "{msg}");
    save_exam_family(
        &s,
        Y,
        &family(&["ga1", "ga2", "gx"]),
        None,
        std::time::SystemTime::now(),
    )
    .unwrap();
    // One member on its own keeps the family's groups.
    let msg = locked(write(groepen_exam("w1", None, &["ga1", "ga2"])));
    assert!(msg.contains("groepen"), "{msg}");
}

/// An exam that names no groups has every matching one (M3 decision 78): naming fewer is a removal.
#[test]
fn an_exam_without_groepen_has_the_matching_ones() {
    let (_t, s) = setup();
    put_groepen(&s);
    let write = |e: serde_json::Value| s.write_json(&exam_rel("w1"), &e, Expect::Any);
    write(wi_exam("w1", None, &["1024"])).unwrap();
    wi_score(&s, "101", "w1");
    let msg = locked(write(groepen_exam("w1", None, &["ga2"])));
    assert!(msg.contains("Groep ga1"), "{msg}");
    write(groepen_exam("w1", None, &["ga1"])).unwrap();
}

/// M3 decision 62: only groups that fit the exam, of one category.
#[test]
fn an_exam_takes_only_groups_that_fit_it() {
    let (_t, s) = setup();
    put_groepen(&s);
    let write = |e: serde_json::Value| s.write_json(&exam_rel("w1"), &e, Expect::Any);
    for g in ["gb", "gv", "g4", "nee"] {
        let msg = locked(write(groepen_exam("w1", None, &["ga1", g])));
        assert!(msg.contains(&format!("Groep {g} past niet")), "{msg}");
    }
    // Havo and vwo are not combined, and neither are wiskunde A and B.
    let mut both = groepen_exam("w1", None, &["ga1", "gv"]);
    both["schoolsoort"] = json!(["havo", "vwo"]);
    let msg = locked(write(both));
    assert!(msg.contains("één categorie"), "{msg}");
    let mut ab = groepen_exam("w1", None, &["ga1", "gb"]);
    ab["vakken"] = json!(["1024", "1025"]);
    let msg = locked(write(ab));
    assert!(msg.contains("één categorie"), "{msg}");
    write(groepen_exam("w1", None, &["ga1", "gx"])).unwrap();
}

/// An exam the migration found no group for stays savable, and so does its herkansing.
#[test]
fn an_exam_that_had_no_groups_stays_savable() {
    let (_t, s) = setup();
    put_groepen(&s);
    let mut e = groepen_exam("w1", None, &[]);
    unlocked(|| s.write_json(&exam_rel("w1"), &e, Expect::Any)).unwrap();
    e["title"] = json!("Nieuw");
    s.write_json(&exam_rel("w1"), &e, Expect::Any).unwrap();
    put(
        &s,
        exam_rel("w1h").as_str(),
        groepen_exam("w1h", Some("w1"), &[]),
    );
}

/// Whoever is in a projectgroep of a PO keeps a group of it.
#[test]
fn a_group_in_a_projectgroep_stays_in_its_po() {
    let (_t, s) = setup();
    put_groepen(&s);
    let po = |groepen: &[&str], members: &[&str]| {
        let mut e = groepen_exam("p1", None, groepen);
        e["kind"] = json!("po");
        e["projectgroepen"] = json!([{ "id": "pg1", "student_ids": members }]);
        e
    };
    let write = |e: serde_json::Value| s.write_json(&exam_rel("p1"), &e, Expect::Any);
    write(po(&["ga1", "ga2"], &["101", "102"])).unwrap();
    let msg = locked(write(po(&["ga1"], &["101", "102"])));
    assert!(
        msg.contains("groep ga2 zitten nog in een projectgroep"),
        "{msg}"
    );
    write(po(&["ga1"], &["101"])).unwrap();

    // The same for a new PO; someone of no fitting group may stay.
    let fresh = |groepen: &[&str], members: &[&str]| {
        let mut e = po(groepen, members);
        e["id"] = json!("p2");
        s.write_json(&exam_rel("p2"), &e, Expect::Any)
    };
    let msg = locked(fresh(&["ga1"], &["101", "102"]));
    assert!(
        msg.contains("groep ga2 zitten nog in een projectgroep"),
        "{msg}"
    );
    fresh(&["ga1"], &["101", "105"]).unwrap();

    // Not for a herkansing: its groups are those of its original.
    let mut again = po(&["ga1"], &["101", "102"]);
    again["id"] = json!("p1h");
    again["parent_id"] = json!("p1");
    put(&s, exam_rel("p1h").as_str(), again);
}

/// Review M3.4 M3: a herkansing has the groups of its original, also when one of them was deleted
/// or no longer fits, or when they are of two categories.
#[test]
fn a_herkansing_takes_the_groups_of_its_original_as_they_are() {
    let (_t, s) = setup();
    put_groepen(&s);
    let mut two = groepen_exam("w3", None, &["ga1", "gv"]);
    two["schoolsoort"] = json!(["havo", "vwo"]);
    for (id, original) in [
        ("w1", groepen_exam("w1", None, &["ga1", "weg"])),
        ("w2", groepen_exam("w2", None, &["ga1", "gb"])),
        ("w3", two),
    ] {
        unlocked(|| s.write_json(&exam_rel(id), &original, Expect::Any)).unwrap();
        let resit = format!("{id}h");
        let mut e = original.clone();
        e["id"] = json!(resit);
        e["parent_id"] = json!(id);
        put(&s, exam_rel(&resit).as_str(), e.clone());
        // Another group is refused as before.
        e["id"] = json!(format!("{id}i"));
        e["groepen"] = json!(["ga1", "g4"]);
        locked(s.write_json(&exam_rel(&format!("{id}i")), &e, Expect::Any));
    }
}

/// Review M3.4 m2: an exam that moves does not keep a group that fitted it and no longer does.
#[test]
fn an_exam_that_moves_leaves_no_group_behind() {
    let (_t, s) = setup();
    put_groepen(&s);
    let write = |e: &serde_json::Value| s.write_json(&exam_rel("w1"), e, Expect::Any);
    let mut e = groepen_exam("w1", None, &["ga1", "weg"]);
    unlocked(|| write(&e)).unwrap();
    e["jaarlaag"] = json!("4");
    let msg = locked(write(&e));
    assert!(msg.contains("Groep ga1 past niet"), "{msg}");
    // The id of a deleted group says nothing.
    e["groepen"] = json!(["g4", "weg"]);
    write(&e).unwrap();
}

// ── Students in both vakken of a combination (M3 decision 109) ─────────────────────────────

fn wi_group(id: &str, vak: Option<&str>, ids: &[&str]) -> serde_json::Value {
    let mut g = json!({ "id": id, "name": id, "subject": "wi", "jaarlaag": "5",
        "schoolsoort": ["Vwo"], "student_ids": ids });
    if let Some(vak) = vak {
        g["vak"] = json!(vak);
    }
    g
}

fn save_group(s: &Storage, g: &serde_json::Value) -> Result<()> {
    let path = rel(&format!(
        "2025-2026/groups/{}.json",
        g["id"].as_str().unwrap()
    ));
    s.write_json(&path, g, Expect::Any).map(|_| ())
}

/// The school with wiskunde A and C combined, and two students.
fn combined() -> (tempfile::TempDir, Storage) {
    let (t, s) = setup();
    let mut school = crate::vakken::items::tests::school_json();
    school["secties"]["wi"]["combinaties"] =
        json!({ "schoolsoorten": [], "vakken": [["1024", "1026"]] });
    put(&s, "school.json", school);
    put(
        &s,
        STUDENTS,
        json!({ "students": [
            { "id": "101", "voornaam": "Jan", "tussenvoegsel": "de", "achternaam": "Vries" },
            { "id": "102", "voornaam": "Els", "achternaam": "Bos" }] }),
    );
    save_group(&s, &wi_group("a1", Some("1024"), &["101"])).unwrap();
    save_group(&s, &wi_group("c1", Some("1026"), &["102"])).unwrap();
    (t, s)
}

#[test]
fn a_student_does_not_get_both_vakken_of_a_combination() {
    let (_t, s) = combined();
    let refused = locked(save_group(
        &s,
        &wi_group("c1", Some("1026"), &["102", "101"]),
    ));
    assert_eq!(
        refused,
        "Wiskunde A en Wiskunde C zijn gecombineerd: een leerling kan niet in groepen van beide \
         vakken zitten. Dat zou nu gelden voor Jan de Vries (101). Wijzig de groepen, of laat eerst \
         de combinatie opheffen bij Instellingen › Combinatievakken / -groepen."
    );
    // A new group with students, and one that gets its vak.
    locked(save_group(&s, &wi_group("c2", Some("1026"), &["101"])));
    save_group(&s, &wi_group("x", None, &["101", "102"])).unwrap();
    let both = locked(save_group(
        &s,
        &wi_group("x", Some("1026"), &["101", "102"]),
    ));
    assert!(both.contains("Jan de Vries (101)"), "{both}");
    assert!(!both.contains("Els"), "{both}");
    // Another vak is free, and so are A and C without a combination.
    save_group(&s, &wi_group("b1", Some("1025"), &["101", "102"])).unwrap();
}

#[test]
fn vakken_that_are_not_combined_stay_free() {
    let (_t, s) = setup();
    let mut school = crate::vakken::items::tests::school_json();
    school["secties"]["wi"]["combinaties"] = json!({ "schoolsoorten": [], "vakken": [] });
    put(&s, "school.json", school);
    save_group(&s, &wi_group("a1", Some("1024"), &["101"])).unwrap();
    save_group(&s, &wi_group("c1", Some("1026"), &["101"])).unwrap();
}

/// Data from before the rule: whoever is in both already does not stand in the way.
#[test]
fn a_student_who_is_in_both_blocks_nothing_else() {
    let (_t, s) = combined();
    unlocked(|| save_group(&s, &wi_group("c1", Some("1026"), &["101", "102"]))).unwrap();
    // Another student comes in, the student goes to another group of the same vak, and out.
    save_group(&s, &wi_group("c1", Some("1026"), &["101", "102", "103"])).unwrap();
    save_group(&s, &wi_group("a2", Some("1024"), &["101"])).unwrap();
    save_group(&s, &wi_group("a1", Some("1024"), &[])).unwrap();
    save_group(&s, &wi_group("a2", Some("1024"), &[])).unwrap();
    // Once out, not in again.
    locked(save_group(&s, &wi_group("a2", Some("1024"), &["101"])));
}

/// Review M3.6 m2: what lets no student in needs no other file, and what does fails closed.
#[test]
fn the_combination_rule_reads_other_files_only_for_who_comes_in() {
    let (_t, s) = combined();
    let broken = |path: &str| {
        std::fs::write(s.physical_path(&rel(path)).unwrap(), b"kapot").unwrap();
    };
    broken("2025-2026/groups/a1.json");
    let mut c1 = wi_group("c1", Some("1026"), &["102"]);
    c1["docenten"] = json!(["t1"]);
    save_group(&s, &c1).unwrap();
    let refused = locked(save_group(
        &s,
        &wi_group("c1", Some("1026"), &["102", "101"]),
    ));
    assert!(refused.contains("a1.json is onleesbaar"), "{refused}");
    broken("school.json");
    let refused = locked(save_group(
        &s,
        &wi_group("c1", Some("1026"), &["102", "101"]),
    ));
    assert!(refused.contains("school.json is onleesbaar"), "{refused}");
    save_group(&s, &wi_group("c1", Some("1026"), &[])).unwrap();
}

/// The other jaarlaag counts apart: a student may take A in one and C in the other.
#[test]
fn the_combination_counts_within_one_jaarlaag() {
    let (_t, s) = combined();
    let mut g = wi_group("c4", Some("1026"), &["101"]);
    g["jaarlaag"] = json!(4);
    save_group(&s, &g).unwrap();
}

/// A snapshot from before the rule comes back as it was.
#[test]
fn a_restored_group_may_have_a_student_in_both() {
    let (_t, s) = combined();
    unlocked(|| save_group(&s, &wi_group("c1", Some("1026"), &["101", "102"]))).unwrap();
    let c1 = rel("2025-2026/groups/c1.json");
    let now = time::macros::datetime!(2026-10-31 08:15 UTC);
    let made = crate::snapshots::run_if_due_with(&s, now, "PC-1", &|| true).unwrap();
    let crate::snapshots::Outcome::Written { name, .. } = made else {
        panic!("{made:?}")
    };
    std::fs::write(s.physical_path(&c1).unwrap(), b"kapot").unwrap();
    crate::snapshots::restore_file(&s, &name, &c1, None, std::time::SystemTime::now()).unwrap();
    let back = s.read_json(&c1).unwrap().unwrap();
    assert_eq!(back["student_ids"], json!(["101", "102"]));
}
