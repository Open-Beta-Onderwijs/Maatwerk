// SPDX-License-Identifier: AGPL-3.0-or-later

use std::time::Duration;

use serde_json::json;
use time::macros::{datetime, offset};

use super::*;
use crate::storage::Expect;
use crate::vakken::items::tests::school_json;

const NOW: &str = "2025-2026";
const OLD: &str = "2024-2025";
const NEXT: &str = "2026-2027";

/// 15 January 2026.
fn now() -> SystemTime {
    SystemTime::UNIX_EPOCH + Duration::from_secs(1_768_435_200)
}

fn admin() -> Session {
    Session {
        user_id: "a".into(),
        role: Role::Beheer,
    }
}

fn bestuur(sectie: &str) -> Session {
    Session {
        user_id: "b".into(),
        role: Role::Bestuur(sectie.into()),
    }
}

struct Rig {
    _tmp: tempfile::TempDir,
    s: Storage,
}

impl Rig {
    /// The golden's school; `wi` combines nothing yet.
    fn new() -> Rig {
        let tmp = tempfile::tempdir().unwrap();
        let s = Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
            .unwrap();
        let rig = Rig { _tmp: tmp, s };
        let mut school = school_json();
        school["secties"]["wi"]["combinaties"] = json!({ "schoolsoorten": [], "vakken": [] });
        school["secties"]["wi"]["voorzitter"] = json!("b");
        school["_meta"] = json!({ "rev": 1 });
        rig.put("school.json", school);
        for (id, vakken, admin) in [
            ("a", json!([]), true),
            ("b", json!(["wi", "nat"]), false),
            ("d", json!(["wi"]), false),
        ] {
            rig.put(
                &format!("gebruikers/{id}.json"),
                json!({ "id": id, "actief": true, "isAdmin": admin, "vakken": vakken }),
            );
        }
        rig
    }

    fn put(&self, path: &str, v: Value) {
        self.s
            .write_json(&RelPath::parse(path).unwrap(), &v, Expect::Any)
            .unwrap();
    }

    fn get(&self, path: &str) -> Value {
        self.s
            .read_json(&RelPath::parse(path).unwrap())
            .unwrap()
            .unwrap()
    }

    /// A wiskunde A exam of klas 4 with its own group.
    fn exam(&self, year: &str, id: &str, soort: &str, nr: i64, periode: &str) {
        self.put(
            &format!("{year}/groups/g-{soort}.json"),
            json!({ "id": format!("g-{soort}"), "subject": "wi", "vak": "1024",
                    "jaarlaag": "4", "schoolsoort": [soort] }),
        );
        self.put(
            &format!("{year}/exams/{id}.json"),
            json!({ "id": id, "title": format!("Toets {id}"), "subject": "wi", "jaarlaag": "4",
                    "schoolsoort": [soort], "vakken": ["1024"], "periode": periode,
                    "volgnummer": nr, "groepen": [format!("g-{soort}")],
                    "_meta": { "rev": 3, "createdAt": format!("2025-09-0{}", nr % 100) } }),
        );
    }

    fn resit(&self, id: &str, of: &str) {
        let mut e = self.get(&format!("{NOW}/exams/{of}.json"));
        e["id"] = json!(id);
        e["parent_id"] = json!(of);
        e["description"] = json!("Herkansing");
        self.put(&format!("{NOW}/exams/{id}.json"), e);
    }

    fn number(&self, year: &str, id: &str) -> i64 {
        self.get(&format!("{year}/exams/{id}.json"))["volgnummer"]
            .as_i64()
            .unwrap()
    }

    /// `school.json` with these combined schoolsoorten in `wi`.
    fn school_with(&self, sets: Value) -> Value {
        let mut school = self.get("school.json");
        school["secties"]["wi"]["combinaties"]["schoolsoorten"] = sets;
        school
    }

    fn combine(&self) -> Value {
        self.school_with(json!([["Vwo", "Gymnasium"]]))
    }

    fn plan(&self, school: Option<&Value>) -> Plan {
        plan(&self.s, Some(&bestuur("wi")), school, now()).unwrap()
    }

    fn apply(&self, school: Option<&Value>, controle: &str) -> Result<Outcome> {
        apply(&self.s, Some(&bestuur("wi")), school, controle, now())
    }

    /// Every file of the folder with its content.
    fn all(&self) -> Vec<(String, Vec<u8>)> {
        let root = self.s.data_dir().root();
        crate::storage::walk_all(root)
            .unwrap()
            .into_iter()
            .map(|p| (p.clone(), std::fs::read(root.join(&p)).unwrap()))
            .collect()
    }
}

fn shown(plan: &Plan) -> Vec<String> {
    plan.toetsen
        .iter()
        .map(|r| format!("{} -> {}", r.oud, r.nieuw))
        .collect()
}

/// V401 and G401 would both be VG401.
fn clash() -> Rig {
    let r = Rig::new();
    r.exam(NOW, "v1", "Vwo", 401, "1");
    r.exam(NOW, "v2", "Vwo", 402, "2");
    r.exam(NOW, "g1", "Gymnasium", 401, "1");
    r.exam(NOW, "h1", "Havo", 401, "1");
    r.resit("v1h", "v1");
    r
}

#[test]
fn a_new_combination_numbers_the_merged_exams_in_the_order_of_decision_68() {
    let r = clash();
    let school = r.combine();
    let p = r.plan(Some(&school));
    // Periode first, then the old number, then the date and id.
    assert_eq!(
        shown(&p),
        [
            "G4A01 -> VG4A01",
            "V4A01 -> VG4A02",
            "V4A01-H -> VG4A02-H",
            "V4A02 -> VG4A03"
        ]
    );
    assert_eq!(p.schooljaar, NOW);
    assert!(p.toetsen[0].kop.starts_with("Vwo & gymnasium 4"));
    let done = r.apply(Some(&school), &p.controle).unwrap();
    assert!(done.toegepast);
    assert_eq!(r.number(NOW, "g1"), 401);
    assert_eq!((r.number(NOW, "v1"), r.number(NOW, "v1h")), (402, 402));
    assert_eq!(r.number(NOW, "v2"), 403);
    assert_eq!(r.number(NOW, "h1"), 401, "another category stays");
    // Only the number and `_meta` changed; every link is by id.
    let resit = r.get("2025-2026/exams/v1h.json");
    assert_eq!(resit["parent_id"], "v1");
    assert_eq!(resit["groepen"], json!(["g-Vwo"]));
    assert_eq!(resit["_meta"]["rev"], 4);
    assert_eq!(resit["_meta"]["updatedBy"], "b");
    let stored = r.get("school.json");
    assert_eq!(
        stored["secties"]["wi"]["combinaties"]["schoolsoorten"],
        json!([["Vwo", "Gymnasium"]])
    );
    assert_eq!(stored["_meta"]["rev"], 2);
    assert_eq!(r.plan(None).toetsen, [], "nothing left to repair");
}

#[test]
fn a_combination_taken_away_numbers_both_halves_from_1() {
    let r = clash();
    let school = r.combine();
    r.apply(Some(&school), &r.plan(Some(&school)).controle)
        .unwrap();
    let apart = r.school_with(json!([]));
    let p = r.plan(Some(&apart));
    assert_eq!(
        shown(&p),
        [
            "VG4A01 -> G4A01",
            "VG4A02 -> V4A01",
            "VG4A02-H -> V4A01-H",
            "VG4A03 -> V4A02"
        ]
    );
    assert!(r.apply(Some(&apart), &p.controle).unwrap().toegepast);
    assert_eq!(
        [
            r.number(NOW, "v1"),
            r.number(NOW, "v2"),
            r.number(NOW, "g1")
        ],
        [401, 402, 401]
    );
}

/// Cancel: the dialog asks for the list and never applies it.
#[test]
fn the_list_alone_writes_nothing() {
    let r = clash();
    let before = r.all();
    r.plan(Some(&r.combine()));
    assert_eq!(r.all(), before);
}

#[test]
fn a_change_before_the_confirmation_gives_the_new_list_and_writes_nothing() {
    let r = clash();
    let school = r.combine();
    let old = r.plan(Some(&school));
    r.exam(NOW, "g2", "Gymnasium", 402, "1");
    let before = r.all();
    let out = r.apply(Some(&school), &old.controle).unwrap();
    assert!(!out.toegepast);
    assert_eq!(out.plan.toetsen.len(), old.toetsen.len() + 1);
    assert_eq!(r.all(), before);
    // The new list can be confirmed.
    assert!(
        r.apply(Some(&school), &out.plan.controle)
            .unwrap()
            .toegepast
    );
}

/// Someone saved `school.json` meanwhile: a conflict, and no exam is touched.
#[test]
fn a_school_saved_meanwhile_is_a_conflict() {
    let r = clash();
    let school = r.combine();
    let p = r.plan(Some(&school));
    let mut other = r.get("school.json");
    other["_meta"]["rev"] = json!(2);
    r.put("school.json", other);
    let before = r.all();
    let err = r.apply(Some(&school), &p.controle).unwrap_err();
    assert_eq!(err.code(), "conflict");
    assert_eq!(r.all(), before);
}

#[test]
fn stopped_halfway_the_double_numbers_are_found_and_put_right() {
    for limit in 0..=4 {
        let r = clash();
        let school = r.combine();
        let p = r.plan(Some(&school));
        let session = bestuur("wi");
        apply_first(
            &r.s,
            Some(&session),
            Some(&school),
            &p.controle,
            now(),
            limit,
        )
        .unwrap();
        let repair = r.plan(None);
        if !repair.toetsen.is_empty() {
            assert!(r.apply(None, &repair.controle).unwrap().toegepast);
        }
        let mut numbers = ["v1", "v2", "g1"].map(|id| r.number(NOW, id));
        numbers.sort_unstable();
        assert_eq!(numbers, [401, 402, 403], "stopped after {limit}");
        assert_eq!(r.number(NOW, "v1"), r.number(NOW, "v1h"), "{limit}");
        assert_eq!(r.plan(None).toetsen, [], "stopped after {limit}");
    }
}

/// Windows only: there a read-only file cannot be replaced.
#[cfg(windows)]
#[test]
fn an_exam_that_cannot_be_written_is_reported_and_can_be_finished() {
    let r = clash();
    let school = r.combine();
    let p = r.plan(Some(&school));
    let path =
        r.s.physical_path(&RelPath::parse("2025-2026/exams/v2.json").unwrap())
            .unwrap();
    let writable = std::fs::metadata(&path).unwrap().permissions();
    let mut locked = writable.clone();
    locked.set_readonly(true);
    std::fs::set_permissions(&path, locked).unwrap();
    let err = r.apply(Some(&school), &p.controle).unwrap_err().to_string();
    assert!(err.contains("1 van de 3 toetsen"), "{err}");
    assert!(err.contains("Nummers herstellen"), "{err}");
    std::fs::set_permissions(&path, writable).unwrap();
    // v2 still has 402, as v1 now.
    let repair = r.plan(None);
    assert_eq!(shown(&repair).len(), 1);
    r.apply(None, &repair.controle).unwrap();
    assert_eq!(r.number(NOW, "v2"), 403);
    assert_eq!(r.plan(None).toetsen, []);
}

#[test]
fn other_school_years_keep_their_files() {
    let r = clash();
    for year in [OLD, NEXT] {
        r.exam(year, "v1", "Vwo", 401, "1");
        r.exam(year, "g1", "Gymnasium", 401, "1");
    }
    let school = r.combine();
    let p = r.plan(Some(&school));
    assert_eq!(p.andere_jaren, 4);
    assert_eq!(p.toetsen.len(), 4, "only this year's");
    r.apply(Some(&school), &p.controle).unwrap();
    for year in [OLD, NEXT] {
        for id in ["v1", "g1"] {
            let e = r.get(&format!("{year}/exams/{id}.json"));
            assert_eq!(
                (e["volgnummer"].as_i64(), e["_meta"]["rev"].as_i64()),
                (Some(401), Some(3))
            );
        }
    }
    assert_eq!(r.plan(None).toetsen, [], "nor does the repair touch them");
}

#[test]
fn a_shared_combination_is_refused_before_any_write() {
    let r = clash();
    let school = r.combine();
    r.apply(Some(&school), &r.plan(Some(&school)).controle)
        .unwrap();
    // One without herkansingen: a family changes its groups together.
    let mut e = r.get("2025-2026/exams/v2.json");
    e["groepen"] = json!(["g-Vwo", "g-Gymnasium"]);
    r.put("2025-2026/exams/v2.json", e);
    let before = r.all();
    let apart = r.school_with(json!([]));
    let err = plan(&r.s, Some(&admin()), Some(&apart), now()).unwrap_err();
    assert!(err.to_string().contains("samen gemaakt"), "{err}");
    let err = r.apply(Some(&apart), "x").unwrap_err();
    assert_eq!(err.code(), "edit_locked");
    assert_eq!(r.all(), before);
}

#[test]
fn only_the_bestuur_of_the_sectie_and_the_admin_may() {
    let r = clash();
    let school = r.combine();
    let docent = Session {
        user_id: "d".into(),
        role: Role::Docent(Some("wi".into())),
    };
    for session in [None, Some(&docent), Some(&bestuur("nat"))] {
        let err = plan(&r.s, session, Some(&school), now()).unwrap_err();
        assert_eq!(err.code(), "forbidden", "{session:?}");
        let err = apply(&r.s, session, Some(&school), "x", now()).unwrap_err();
        assert_eq!(err.code(), "forbidden", "{session:?}");
    }
    plan(&r.s, Some(&admin()), Some(&school), now()).unwrap();
    // Another sectie's bestuur neither sees nor repairs these numbers.
    let mut e = r.get("2025-2026/exams/v2.json");
    e["volgnummer"] = json!(401);
    r.put("2025-2026/exams/v2.json", e);
    let theirs = plan(&r.s, Some(&bestuur("nat")), None, now()).unwrap();
    assert_eq!(theirs.toetsen, []);
    assert!(!r.plan(None).toetsen.is_empty());
}

#[test]
fn a_change_of_letters_only_shows_the_badges_and_writes_no_exam() {
    let r = clash();
    let mut school = r.get("school.json");
    school["vakken"]["1024"]["letter"] = json!("Q");
    let session = admin();
    let p = plan(&r.s, Some(&session), Some(&school), now()).unwrap();
    assert!(shown(&p).contains(&"V4A01 -> V4Q01".to_owned()));
    apply(&r.s, Some(&session), Some(&school), &p.controle, now()).unwrap();
    assert_eq!(r.get("2025-2026/exams/v1.json")["_meta"]["rev"], 3);
}

#[test]
fn another_order_of_the_vakken_keeps_the_numbers() {
    let r = Rig::new();
    let mut school = r.get("school.json");
    school["secties"]["wi"]["combinaties"]["vakken"] = json!([["1024", "1026"]]);
    r.put("school.json", school.clone());
    // 402 was removed: a new number would close the gap.
    r.exam(NOW, "v1", "Vwo", 401, "1");
    r.exam(NOW, "v3", "Vwo", 403, "2");
    r.exam(OLD, "o", "Vwo", 401, "1");
    school["secties"]["wi"]["vakken"]
        .as_array_mut()
        .unwrap()
        .reverse();
    let p = plan(&r.s, Some(&admin()), Some(&school), now()).unwrap();
    assert_eq!(shown(&p), Vec::<String>::new());
    assert_eq!(p.andere_jaren, 0);
    r.s.save_entity(
        &RelPath::parse("school.json").unwrap(),
        &school,
        Some(1),
        false,
        Some("a"),
        now(),
    )
    .unwrap();
    assert_eq!(r.number(NOW, "v3"), 403);
}

/// Review M3.3 M1: the badge names only the exam's own vak, so nothing to confirm; a direct write is
/// refused, because the exam does change category.
#[test]
fn a_combination_that_changes_no_visible_number_is_saved() {
    for year in [NOW, OLD] {
        let r = Rig::new();
        r.exam(year, "v1", "Vwo", 401, "1");
        let mut school = r.get("school.json");
        school["secties"]["wi"]["combinaties"]["vakken"] = json!([["1024", "1026"]]);
        let p = r.plan(Some(&school));
        assert_eq!((p.toetsen.len(), p.andere_jaren), (0, 0), "{year}");
        assert!(r.apply(Some(&school), &p.controle).unwrap().toegepast);
        let mut apart = r.get("school.json");
        assert_eq!(
            apart["secties"]["wi"]["combinaties"]["vakken"],
            json!([["1024", "1026"]])
        );
        apart["secties"]["wi"]["combinaties"]["vakken"] = json!([]);
        let p = r.plan(Some(&apart));
        assert_eq!((p.toetsen.len(), p.andere_jaren), (0, 0), "{year}");
        assert!(r.apply(Some(&apart), &p.controle).unwrap().toegepast);
        assert_eq!(r.number(year, "v1"), 401);
    }
}

/// Review M3.3 M2: the voorzitter, a gastaccount, "Accepteren" need no other file.
#[test]
fn an_unreadable_exam_stops_only_a_change_of_vakken_or_combinations() {
    let r = clash();
    let path =
        r.s.physical_path(&RelPath::parse("2024-2025/exams/kapot.json").unwrap())
            .unwrap();
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, b"{ half").unwrap();
    let mut school = r.get("school.json");
    school["secties"]["wi"]["gast"] = json!(false);
    school["secties"]["wi"]["voorzitter"] = json!("d");
    school["secties"]["wi"]["combinatiesBevestigd"] = json!(true);
    let session = admin();
    let p = plan(&r.s, Some(&session), Some(&school), now()).unwrap();
    assert_eq!((p.toetsen.len(), p.andere_jaren), (0, 0));
    let done = apply(&r.s, Some(&session), Some(&school), &p.controle, now()).unwrap();
    assert!(done.toegepast);
    assert_eq!(r.get("school.json")["secties"]["wi"]["voorzitter"], "d");
    let mut combined = r.combine();
    combined["_meta"] = r.get("school.json")["_meta"].clone();
    assert!(plan(&r.s, Some(&session), Some(&combined), now()).is_err());
}

/// Review M3.3 m1: a split that stops halfway may leave gaps, never double numbers for good.
#[test]
fn a_split_stopped_halfway_leaves_no_double_number() {
    for limit in 0..=4 {
        let r = clash();
        let school = r.combine();
        r.apply(Some(&school), &r.plan(Some(&school)).controle)
            .unwrap();
        let apart = r.school_with(json!([]));
        let p = r.plan(Some(&apart));
        let session = bestuur("wi");
        apply_first(
            &r.s,
            Some(&session),
            Some(&apart),
            &p.controle,
            now(),
            limit,
        )
        .unwrap();
        let repair = r.plan(None);
        r.apply(None, &repair.controle).unwrap();
        assert_ne!(r.number(NOW, "v1"), r.number(NOW, "v2"), "{limit}");
        assert_eq!(r.number(NOW, "v1"), r.number(NOW, "v1h"), "{limit}");
        assert_eq!(r.plan(None).toetsen, [], "{limit}");
    }
}

/// Review M3.3 m1: without a double number the message does not send the user to a button that is
/// not there. Windows only, as above.
#[cfg(windows)]
#[test]
fn a_failed_exam_of_a_split_without_double_numbers_needs_no_repair() {
    let r = clash();
    let school = r.combine();
    r.apply(Some(&school), &r.plan(Some(&school)).controle)
        .unwrap();
    let apart = r.school_with(json!([]));
    let p = r.plan(Some(&apart));
    let path =
        r.s.physical_path(&RelPath::parse("2025-2026/exams/v2.json").unwrap())
            .unwrap();
    let writable = std::fs::metadata(&path).unwrap().permissions();
    let mut locked = writable.clone();
    locked.set_readonly(true);
    std::fs::set_permissions(&path, locked).unwrap();
    let err = r.apply(Some(&apart), &p.controle).unwrap_err().to_string();
    std::fs::set_permissions(&path, writable).unwrap();
    assert!(err.contains("geen nummer dubbel"), "{err}");
    assert!(!err.contains("Nummers herstellen"), "{err}");
    assert_eq!((r.number(NOW, "v1"), r.number(NOW, "v2")), (401, 403));
}

/// Review M3.3 m2: a colleague gave the exam another number or vak after the list was checked.
#[test]
fn an_exam_that_changed_meanwhile_keeps_what_is_there() {
    let r = clash();
    let session = bestuur("wi");
    let school = r.combine();
    let d = draft(&r.s, Some(&session), Some(&school), now()).unwrap();
    let w = d
        .writes
        .iter()
        .find(|w| w.rel.as_str().ends_with("/v2.json"))
        .unwrap();
    for (field, value) in [("volgnummer", json!(407)), ("vakken", json!(["1025"]))] {
        let before = r.get("2025-2026/exams/v2.json");
        let mut e = before.clone();
        e[field] = value;
        // As from another PC, so without the edit locks of this one: its group is of the old vak.
        let rel = RelPath::parse("2025-2026/exams/v2.json").unwrap();
        crate::locks::unlocked(|| r.s.write_json(&rel, &e, Expect::Any)).unwrap();
        let there = r.get("2025-2026/exams/v2.json");
        assert!(!w.write(&r.s, &d, Some("b"), now()).unwrap(), "{field}");
        assert_eq!(r.get("2025-2026/exams/v2.json"), there, "{field}");
        r.put("2025-2026/exams/v2.json", before);
    }
    // Another title is no reason: only the number is written, over it.
    let mut e = r.get("2025-2026/exams/v2.json");
    e["title"] = json!("Anders");
    r.put("2025-2026/exams/v2.json", e);
    assert!(w.write(&r.s, &d, Some("b"), now()).unwrap());
    let e = r.get("2025-2026/exams/v2.json");
    assert_eq!(
        (&e["title"], &e["volgnummer"]),
        (&json!("Anders"), &json!(403))
    );
}

#[test]
fn the_school_year_turns_over_on_1_august() {
    let year = |now| school_year_at(now, UtcOffset::UTC);
    assert_eq!(year(datetime!(2026-07-31 23:59:59 UTC)), "2025-2026");
    assert_eq!(year(datetime!(2026-08-01 0:00 UTC)), "2026-2027");
}

/// M3.3 n1: the UI counts in local time, so core does too.
#[test]
fn the_school_year_turns_over_at_midnight_on_the_pc() {
    // 1 August in Dutch summer time; in UTC it is still 31 July until 2:00.
    let year = |now: OffsetDateTime| school_year_at(now.to_offset(UtcOffset::UTC), offset!(+2));
    assert_eq!(year(datetime!(2026-07-31 23:59:59 +2)), "2025-2026");
    assert_eq!(year(datetime!(2026-08-01 0:30 +2)), "2026-2027");
    assert_eq!(year(datetime!(2026-08-01 1:59 +2)), "2026-2027");
    assert_eq!(year(datetime!(2026-08-01 2:00 +2)), "2026-2027");
}
