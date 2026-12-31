// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::{Value, json};

use super::*;
use crate::storage::Expect;

const Y: &str = "2025-2026";

/// Teachers A (`gebr-a`) and B (`gebr-b`) of nat, voorzitter V (`gebr-v`), secretaris S
/// (`gebr-s`), the admin. Groups: 4a (A: students 1, 2), 4b (B: 3, 4), 4c (no teacher: 5).
/// A test `t1` (obs o1, o2) and a PO `p1` with projectgroepen g1 = {1, 3}, g2 = {4}, g3 = {5}.
fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    for (id, admin) in [
        ("admin", true),
        ("gebr-a", false),
        ("gebr-b", false),
        ("gebr-v", false),
        ("gebr-s", false),
    ] {
        put(
            &format!("gebruikers/{id}.json"),
            json!({ "id": id, "isAdmin": admin, "actief": true, "vakken": ["nat"] }),
        );
    }
    put(
        "school.json",
        json!({ "naam": "S", "secties": { "nat": { "voorzitter": "gebr-v", "secretaris": "gebr-s" } } }),
    );
    for (id, docent, students) in [
        ("4a", Some("gebr-a"), vec!["1", "2"]),
        ("4b", Some("gebr-b"), vec!["3", "4"]),
        ("4c", None, vec!["5"]),
    ] {
        put(
            &format!("{Y}/groups/{id}.json"),
            json!({ "id": id, "subject": "nat", "docenten": docent.into_iter().collect::<Vec<_>>(),
                    "student_ids": students }),
        );
    }
    // A group of another vak taught by A that holds student 3: no right for nat.
    put(
        &format!("{Y}/groups/4b-bio.json"),
        json!({ "id": "4b-bio", "subject": "bio", "docenten": ["gebr-a"], "student_ids": ["3"] }),
    );
    put(
        &format!("{Y}/exams/t1.json"),
        json!({ "id": "t1", "kind": "toets", "subject": "nat", "obs_ids": ["o1", "o2"] }),
    );
    put(
        &format!("{Y}/exams/p1.json"),
        json!({ "id": "p1", "kind": "po", "subject": "nat", "projectgroepen": [
            { "id": "g1", "student_ids": ["1", "3"] },
            { "id": "g2", "student_ids": ["4"] },
            { "id": "g3", "student_ids": ["5"] } ] }),
    );
    (tmp, s)
}

fn session(user: &str, role: Role) -> Session {
    Session {
        user_id: user.to_owned(),
        role,
    }
}

fn score_rel(student: &str) -> RelPath {
    RelPath::parse(&format!("{Y}/scores/nat/{student}.json")).unwrap()
}

fn put_scores(s: &Storage, student: &str, v: Value) {
    s.write_json(&score_rel(student), &v, Expect::Any).unwrap();
}

fn check(s: &Storage, who: &Session, student: &str, new: Value) -> Result<()> {
    check_json_write(s, Some(who), &score_rel(student), Some(&new))
}

fn is_forbidden(r: Result<()>) -> bool {
    matches!(r, Err(Error::Forbidden { .. }))
}

#[test]
fn roles_parse() {
    assert_eq!(Role::parse("docent").unwrap(), Role::Docent(None));
    assert_eq!(Role::parse("beheer").unwrap(), Role::Beheer);
    assert_eq!(
        Role::parse("bestuur:nat").unwrap(),
        Role::Bestuur("nat".into())
    );
    assert_eq!(Role::parse("gast:bio").unwrap(), Role::Gast("bio".into()));
    for bad in ["", "gast", "bestuur:", "bestuur:../x", "voorzitter:nat"] {
        assert!(Role::parse(bad).is_err(), "{bad}");
    }
}

#[test]
fn score_paths_are_recognised() {
    assert_eq!(
        score_file("2025-2026/scores/nat/900001.json"),
        Some(("2025-2026", "nat", "900001"))
    );
    assert_eq!(
        score_file("2025-2026/Scores/nat/9.JSON"),
        Some(("2025-2026", "nat", "9"))
    );
    for other in [
        "2025-2026/exams/t1.json",
        "2025-2026/scores/nat.json",
        "2025-2026/scores/nat/a/b.json",
        "school.json",
        // Review 1.0 M3: a cut inside a multi-byte character is no score file, not a panic.
        "2025-2026/scores/nat/éééé",
        "2025-2026/scores/nat/aééé",
    ] {
        assert_eq!(score_file(other), None, "{other}");
        assert!(!matches!(kind_of(other), Kind::Score(_)), "{other}");
    }
    assert_eq!(
        score_file("2025-2026/scores/nat/é.json"),
        Some(("2025-2026", "nat", "é"))
    );
}

#[test]
fn a_teacher_changes_only_scores_of_own_students() {
    let (_t, s) = setup();
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    let new = json!({ "student_id": "x", "scores": { "t1": { "q1": 3 } } });
    assert!(check(&s, &a, "1", new.clone()).is_ok());
    assert!(is_forbidden(check(&s, &a, "3", new.clone())));
    assert!(
        is_forbidden(check(&s, &a, "5", new.clone())),
        "a group without teacher"
    );
    let b = session("gebr-b", Role::Docent(Some("nat".into())));
    assert!(check(&s, &b, "3", new.clone()).is_ok());
    assert!(is_forbidden(check(&s, &b, "1", new)));
}

#[test]
fn overrides_observaties_and_other_keys_are_locked_too() {
    let (_t, s) = setup();
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    for new in [
        json!({ "overrides": { "t1": { "cijfer": 7.0, "berekend": null } } }),
        json!({ "observations": { "t1": ["o1"] } }),
        json!({ "extra": 1 }),
    ] {
        assert!(is_forbidden(check(&s, &a, "3", new.clone())), "{new}");
        assert!(check(&s, &a, "1", new).is_ok());
    }
}

#[test]
fn bookkeeping_and_unchanged_writes_pass() {
    let (_t, s) = setup();
    put_scores(
        &s,
        "3",
        json!({ "student_id": "3", "scores": { "t1": { "q1": 2 } } }),
    );
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    let same = json!({ "student_id": "3", "scores": { "t1": { "q1": 2 } },
                       "_meta": { "updatedBy": "gebr-a" } });
    assert!(check(&s, &a, "3", same).is_ok());
}

#[test]
fn voorzitter_secretaris_and_admin_change_every_score_of_the_vak() {
    let (_t, s) = setup();
    let new = json!({ "scores": { "t1": { "q1": 1 } } });
    for who in [
        session("gebr-v", Role::Bestuur("nat".into())),
        session("gebr-s", Role::Bestuur("nat".into())),
        session("admin", Role::Beheer),
    ] {
        for student in ["1", "3", "5"] {
            assert!(check(&s, &who, student, new.clone()).is_ok(), "{who:?}");
        }
    }
    // Logged in as a plain teacher, the voorzitter has only their groups (none here).
    let v = session("gebr-v", Role::Docent(Some("nat".into())));
    assert!(is_forbidden(check(&s, &v, "1", new.clone())));
    // Bestuur of another vak gives nothing for nat.
    let other = session("gebr-v", Role::Bestuur("bio".into()));
    assert!(is_forbidden(check(&s, &other, "1", new)));
}

#[test]
fn a_removed_secretaris_loses_the_right_at_once() {
    let (_t, s) = setup();
    let sec = session("gebr-s", Role::Bestuur("nat".into()));
    let new = json!({ "scores": { "t1": { "q1": 1 } } });
    assert!(check(&s, &sec, "3", new.clone()).is_ok());
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &json!({ "secties": { "nat": { "voorzitter": "gebr-v" } } }),
        Expect::Any,
    )
    .unwrap();
    assert!(is_forbidden(check(&s, &sec, "3", new)));
    assert_eq!(
        effective_role(&s, &sec).unwrap(),
        Some(Role::Docent(Some("nat".into()))),
        "falls back to docent"
    );
}

#[test]
fn a_deactivated_user_and_no_session_write_no_scores() {
    let (_t, s) = setup();
    let new = json!({ "scores": { "t1": { "q1": 1 } } });
    assert!(is_forbidden(check_json_write(
        &s,
        None,
        &score_rel("1"),
        Some(&new)
    )));
    s.write_json(
        &RelPath::parse("gebruikers/gebr-a.json").unwrap(),
        &json!({ "id": "gebr-a", "actief": false }),
        Expect::Any,
    )
    .unwrap();
    assert!(is_forbidden(check(
        &s,
        &session("gebr-a", Role::Docent(Some("nat".into()))),
        "1",
        new
    )));
}

#[test]
fn presence_files_are_not_written_through_the_json_commands() {
    let (_t, s) = setup();
    let rel = RelPath::parse("aanwezigheid/gebr-b.json").unwrap();
    let gast = session("gast-nat", Role::Gast("nat".into()));
    let admin = session("admin", Role::Beheer);
    for who in [&gast, &admin] {
        assert!(is_forbidden(check_json_write(
            &s,
            Some(who),
            &rel,
            Some(&json!({}))
        )));
        assert!(is_forbidden(check_json_write(&s, Some(who), &rel, None)));
    }
}

#[test]
fn security_m1_an_exam_needs_a_session_now() {
    // Before step 55a.3 every file without a rule of its own was open, also before a login.
    let (_t, s) = setup();
    let rel = RelPath::parse(&format!("{Y}/exams/t1.json")).unwrap();
    assert!(is_forbidden(check_json_write(
        &s,
        None,
        &rel,
        Some(&json!({}))
    )));
}

#[test]
fn deleting_a_score_file_needs_the_right() {
    let (_t, s) = setup();
    put_scores(&s, "3", json!({ "scores": { "t1": { "q1": 2 } } }));
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&a),
        &score_rel("3"),
        None
    )));
    let b = session("gebr-b", Role::Docent(Some("nat".into())));
    assert!(check_json_write(&s, Some(&b), &score_rel("3"), None).is_ok());
}

/// Review 35-36 m6: an unreadable score file must not count as empty (a delete by a teacher who
/// does not teach the student would then pass): the check fails closed.
#[test]
fn an_unreadable_score_file_fails_closed() {
    let (_t, s) = setup();
    s.write_text(&score_rel("3"), "{ niet geldig", Expect::Any)
        .unwrap();
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    assert!(check_json_write(&s, Some(&a), &score_rel("3"), None).is_err());
    assert!(check(&s, &a, "3", json!({})).is_err());
    // Missing is not unreadable: a new file is checked against nothing.
    let b = session("gebr-b", Role::Docent(Some("nat".into())));
    assert!(check(&s, &b, "4", json!({ "scores": { "t1": { "q1": 1 } } })).is_ok());
}

#[test]
fn removing_observaties_the_exam_dropped_is_an_exam_edit() {
    let (_t, s) = setup();
    put_scores(&s, "3", json!({ "observations": { "t1": ["o1", "o9"] } }));
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    // o9 is no longer on the exam: anyone editing the exam may drop it.
    assert!(check(&s, &a, "3", json!({ "observations": { "t1": ["o1"] } })).is_ok());
    // o1 is still on the exam: unticking it is a score change.
    assert!(is_forbidden(check(
        &s,
        &a,
        "3",
        json!({ "observations": { "t1": ["o9"] } })
    )));
    assert!(is_forbidden(check(
        &s,
        &a,
        "3",
        json!({ "observations": { "t1": ["o1", "o9", "o2"] } })
    )));
}

#[test]
fn entries_of_a_deleted_exam_may_only_be_removed() {
    let (_t, s) = setup();
    put_scores(&s, "3", json!({ "scores": { "gone": { "q1": 2 } } }));
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    assert!(check(&s, &a, "3", json!({ "scores": {} })).is_ok());
    assert!(is_forbidden(check(
        &s,
        &a,
        "3",
        json!({ "scores": { "gone": { "q1": 3 } } })
    )));
}

#[test]
fn a_projectgroep_with_an_own_student_may_be_graded() {
    let (_t, s) = setup();
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    // Student 3 (B's) shares g1 with student 1 (A's).
    // `ownLines: []` where the file had none is no change of own lines.
    let graded = json!({ "scores": { "p1": { "c1": 4 } },
                         "po": { "p1": { "projectgroep": "g1", "comment": "goed", "ownLines": [] } } });
    assert!(check(&s, &a, "3", graded).is_ok());
    // g2 holds only B's student 4.
    let g2 = json!({ "scores": { "p1": { "c1": 4 } }, "po": { "p1": { "projectgroep": "g2" } } });
    assert!(is_forbidden(check(&s, &a, "4", g2)));
}

#[test]
fn own_lines_only_by_the_students_teacher() {
    let (_t, s) = setup();
    put_scores(
        &s,
        "3",
        json!({ "po": { "p1": { "projectgroep": "g1", "ownLines": [] } } }),
    );
    let line = json!({ "po": { "p1": { "projectgroep": "g1",
                                       "ownLines": [{ "label": "x", "value": 1 }] } } });
    assert!(is_forbidden(check(
        &s,
        &session("gebr-a", Role::Docent(Some("nat".into()))),
        "3",
        line.clone()
    )));
    assert!(
        check(
            &s,
            &session("gebr-b", Role::Docent(Some("nat".into()))),
            "3",
            line.clone()
        )
        .is_ok()
    );
    assert!(
        check(
            &s,
            &session("gebr-s", Role::Bestuur("nat".into())),
            "3",
            line
        )
        .is_ok()
    );
}

/// p2: projectgroep h1 = {3, 4} (both B's), already graded through student 3.
fn with_p2(s: &Storage) {
    s.write_json(
        &RelPath::parse(&format!("{Y}/exams/p2.json")).unwrap(),
        &json!({ "id": "p2", "kind": "po", "subject": "nat",
                 "projectgroepen": [{ "id": "h1", "student_ids": ["3", "4"] }] }),
        Expect::Any,
    )
    .unwrap();
    put_scores(
        s,
        "3",
        json!({ "scores": { "p2": { "c1": 2 } },
                "po": { "p2": { "projectgroep": "h1", "comment": "ok", "categoryObs": {} } } }),
    );
}

#[test]
fn moving_into_a_projectgroep_takes_its_grading() {
    let (_t, s) = setup();
    with_p2(&s);
    // Student 4 (B's) was in another group; a PO edit by A moved them into h1 (no own student).
    let lines = json!([{ "label": "x", "value": 1 }]);
    put_scores(
        &s,
        "4",
        json!({ "po": { "p2": { "projectgroep": "old", "ownLines": lines } } }),
    );
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    let moved = json!({ "scores": { "p2": { "c1": 2 } },
                        "po": { "p2": { "projectgroep": "h1", "comment": "ok", "ownLines": lines } } });
    assert!(check(&s, &a, "4", moved.clone()).is_ok());
    // Not the group's grading: refused.
    let other = json!({ "scores": { "p2": { "c1": 5 } },
                        "po": { "p2": { "projectgroep": "h1", "comment": "ok", "ownLines": lines } } });
    assert!(is_forbidden(check(&s, &a, "4", other)));
    // Clearing (the new group has no grading) is a move too.
    assert!(
        check(
            &s,
            &a,
            "4",
            json!({ "po": { "p2": { "projectgroep": "h1", "ownLines": lines } } })
        )
        .is_ok()
    );
    // Once in h1, grading it again is not a move.
    put_scores(&s, "4", moved);
    let regrade = json!({ "scores": { "p2": { "c1": 3 } },
                          "po": { "p2": { "projectgroep": "h1", "comment": "ok", "ownLines": lines } } });
    assert!(is_forbidden(check(&s, &a, "4", regrade)));
}

#[test]
fn a_first_grading_of_a_foreign_projectgroep_is_no_move() {
    let (_t, s) = setup();
    // g2 = {4}, B's only; student 4 has nothing for p1 yet.
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    let first =
        json!({ "scores": { "p1": { "c1": 4 } }, "po": { "p1": { "projectgroep": "g2" } } });
    assert!(is_forbidden(check(&s, &a, "4", first)));
}

#[test]
fn a_student_outside_every_projectgroep_may_only_lose_the_po() {
    let (_t, s) = setup();
    // Student 2 is A's but take B: student 2 is in no projectgroep of p1.
    put_scores(
        &s,
        "2",
        json!({ "scores": { "p1": { "c1": 2 } }, "po": { "p1": { "projectgroep": "g9" } } }),
    );
    let b = session("gebr-b", Role::Docent(Some("nat".into())));
    assert!(check(&s, &b, "2", json!({ "scores": {}, "po": {} })).is_ok());
    assert!(is_forbidden(check(
        &s,
        &b,
        "2",
        json!({ "scores": { "p1": { "c1": 3 } } })
    )));
}

#[test]
fn role_allowed_checks_school_json_and_the_user() {
    let (_t, s) = setup();
    assert!(role_allowed(&s, "gebr-v", &Role::Bestuur("nat".into())).unwrap());
    assert!(role_allowed(&s, "gebr-s", &Role::Bestuur("nat".into())).unwrap());
    assert!(!role_allowed(&s, "gebr-a", &Role::Bestuur("nat".into())).unwrap());
    assert!(!role_allowed(&s, "gebr-v", &Role::Bestuur("bio".into())).unwrap());
    assert!(role_allowed(&s, "admin", &Role::Beheer).unwrap());
    assert!(!role_allowed(&s, "gebr-a", &Role::Beheer).unwrap());
    assert!(!role_allowed(&s, "nobody", &Role::Docent(None)).unwrap());
}

#[test]
fn review_m3_a_grading_without_projectgroep_is_not_cleared_by_another_teacher() {
    let (_t, s) = setup();
    // Student 4 (B's, alone in g2) has PO scores but no `po.projectgroep`.
    put_scores(&s, "4", json!({ "scores": { "p1": { "c1": 3 } } }));
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    assert!(is_forbidden(check(&s, &a, "4", json!({ "scores": {} }))));
    // Nothing there yet: an empty write is no change of grading.
    put_scores(
        &s,
        "4",
        json!({ "po": { "p1": { "projectgroep": "old" } } }),
    );
    assert!(
        check(
            &s,
            &a,
            "4",
            json!({ "po": { "p1": { "projectgroep": "g2" } } })
        )
        .is_ok()
    );
}

#[test]
fn only_the_admin_adds_removes_or_changes_a_gebruiker() {
    let (_t, s) = setup();
    let rel = RelPath::parse("gebruikers/gebr-a.json").unwrap();
    let new_rel = RelPath::parse("gebruikers/gebr-new.json").unwrap();
    let old = s.read_json(&rel).unwrap().unwrap();
    let admin = session("admin", Role::Beheer);
    let teacher = session("gebr-a", Role::Docent(Some("nat".into())));
    let voorzitter = session("gebr-v", Role::Bestuur("nat".into()));
    let fake = session("gebr-a", Role::Beheer);

    // What the Gebruikers import writes: names, afkorting, vakken, actief; a new gebruiker.
    let mut imported = old.clone();
    imported["achternaam"] = json!("Vries");
    imported["afkorting"] = json!("VR");
    imported["vakken"] = json!(["nat", "schk"]);
    let mut deactivated = old.clone();
    deactivated["actief"] = json!(false);
    let fresh = json!({ "id": "gebr-new", "voornaam": "Nieuw", "actief": true });
    for (r, v) in [(&rel, &imported), (&rel, &deactivated), (&new_rel, &fresh)] {
        assert!(check_json_write(&s, Some(&admin), r, Some(v)).is_ok());
        for who in [&teacher, &voorzitter, &fake] {
            assert!(is_forbidden(check_json_write(&s, Some(who), r, Some(v))));
        }
        assert!(is_forbidden(check_json_write(&s, None, r, Some(v))));
    }
    assert!(check_json_write(&s, Some(&admin), &rel, None).is_ok());
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&teacher),
        &rel,
        None
    )));

    // A teacher's own preferences and photo stay open, as before.
    let mut own = old.clone();
    own["preferences"] = json!({ "theme": "dark" });
    own["foto"] = json!("afbeeldingen/gebr-a.jpg");
    assert!(check_json_write(&s, Some(&teacher), &rel, Some(&own)).is_ok());
    // Review 44c M2: but not someone else's file, and not without a login.
    let other = RelPath::parse("gebruikers/gebr-b.json").unwrap();
    let mut theirs = s.read_json(&other).unwrap().unwrap();
    theirs["preferences"] = json!({ "theme": "dark" });
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&teacher),
        &other,
        Some(&theirs)
    )));
    assert!(is_forbidden(check_json_write(&s, None, &rel, Some(&own))));
    assert!(check_json_write(&s, Some(&admin), &other, Some(&theirs)).is_ok());
}

/// Review 44c M2: clearing or setting a PIN through a plain write would let anyone choose the
/// admin's first PIN. Only the core's PIN flows touch these fields, not even the admin's write.
#[test]
fn nobody_changes_the_pin_fields_through_a_write() {
    let (_t, s) = setup();
    let rel = RelPath::parse("gebruikers/admin.json").unwrap();
    let mut with_pin = s.read_json(&rel).unwrap().unwrap();
    with_pin["pinHash"] = json!("hash");
    with_pin["recoveryCodeHashes"] = json!(["a"]);
    with_pin["pinTemporary"] = json!("hash"); // M2.1
    s.write_json(&rel, &with_pin, Expect::Any).unwrap();
    let admin = session("admin", Role::Beheer);
    let teacher = session("gebr-a", Role::Docent(Some("nat".into())));
    for field in PIN_USER_FIELDS {
        for value in [Value::Null, json!("other")] {
            let mut next = with_pin.clone();
            next[field] = value;
            for who in [Some(&admin), Some(&teacher), None] {
                assert!(is_forbidden(check_json_write(&s, who, &rel, Some(&next))));
            }
        }
        let mut dropped = with_pin.clone();
        dropped.as_object_mut().unwrap().remove(field);
        assert!(is_forbidden(check_json_write(
            &s,
            Some(&admin),
            &rel,
            Some(&dropped)
        )));
    }
    // A new gebruiker with a PIN of its own is refused too; the admin's edit that keeps it passes.
    let new_rel = RelPath::parse("gebruikers/gebr-x.json").unwrap();
    let preset = json!({ "id": "gebr-x", "voornaam": "X", "pinHash": "h" });
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&admin),
        &new_rel,
        Some(&preset)
    )));
    let mut renamed = with_pin.clone();
    renamed["voornaam"] = json!("Beheer");
    assert!(check_json_write(&s, Some(&admin), &rel, Some(&renamed)).is_ok());
}

#[test]
fn only_the_admin_changes_the_settings_and_the_cijfergemiddelden() {
    let (_t, s) = setup();
    let rel = RelPath::parse("instellingen.json").unwrap();
    s.write_json(&rel, &json!({ "editor": { "timeout": 30 } }), Expect::Any)
        .unwrap();
    let k0 = json!({ "editor": { "timeout": 30 },
                     "gemiddelden": { "r": { "methode": "afkappen", "decimalen": 0 } } });
    let admin = session("admin", Role::Beheer);
    let teacher = session("gebr-a", Role::Docent(Some("nat".into())));
    let voorzitter = session("gebr-v", Role::Bestuur("nat".into()));
    assert!(check_json_write(&s, Some(&admin), &rel, Some(&k0)).is_ok());
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&teacher),
        &rel,
        Some(&k0)
    )));
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&voorzitter),
        &rel,
        Some(&k0)
    )));
    assert!(is_forbidden(check_json_write(&s, None, &rel, Some(&k0))));
    // A non-admin claiming the role is refused too.
    let fake = session("gebr-a", Role::Beheer);
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&fake),
        &rel,
        Some(&k0)
    )));
    // Step 55a.3: the other settings, and a write that keeps the field, are the admin's too
    // (before, only `gemiddelden` was guarded).
    let other = json!({ "editor": { "timeout": 60 } });
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&teacher),
        &rel,
        Some(&other)
    )));
    assert!(check_json_write(&s, Some(&admin), &rel, Some(&other)).is_ok());
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&teacher),
        &rel,
        None
    )));
    assert!(check_json_write(&s, Some(&admin), &rel, None).is_ok());
}

#[test]
fn rtti_template_paths_name_their_vak() {
    assert_eq!(
        rtti_template_vak("templates/rtti/nat_3.json").as_deref(),
        Some("nat")
    );
    assert_eq!(
        rtti_template_vak("Templates/RTTI/X-WISOB_1.JSON").as_deref(),
        Some("x-wisob")
    );
    assert_eq!(
        rtti_template_vak("templates/rtti/wi_1.json").as_deref(),
        Some("wi")
    );
    // The texts of OBIT and Bloom have the same rights (M6 decision 85).
    for path in ["templates/obit/nat_3.json", "Templates/Bloom/nat_3.json"] {
        assert_eq!(rtti_template_vak(path).as_deref(), Some("nat"));
    }
    assert_eq!(rtti_template_vak("templates/geen/nat_3.json"), None);
    assert_eq!(rtti_template_vak("templates/rtti/nat.json"), None);
    assert_eq!(rtti_template_vak("templates/rtti/_3.json"), None);
    assert_eq!(rtti_template_vak("templates/rtti/sub/nat_3.json"), None);
    assert_eq!(rtti_template_vak("templates/other/nat_3.json"), None);
    assert_eq!(rtti_template_vak("templates/rtti/nat_3.txt"), None);
}

#[test]
fn only_the_sectiebestuur_of_the_vak_and_the_admin_change_the_rtti_uitleg() {
    let (_t, s) = setup();
    let nat = RelPath::parse("templates/rtti/nat_3.json").unwrap();
    let wi = RelPath::parse("templates/rtti/1025_5.json").unwrap();
    let text = json!({ "uitleg": { "R": "Leren" } });
    let ok = |who: &Session, rel: &RelPath| check_json_write(&s, Some(who), rel, Some(&text));
    assert!(ok(&session("admin", Role::Beheer), &nat).is_ok());
    assert!(ok(&session("admin", Role::Beheer), &wi).is_ok());
    assert!(ok(&session("gebr-v", Role::Bestuur("nat".into())), &nat).is_ok());
    assert!(ok(&session("gebr-s", Role::Bestuur("nat".into())), &nat).is_ok());
    // Another vak's bestuur, a teacher, a claimed role and no session are refused.
    assert!(is_forbidden(ok(
        &session("gebr-v", Role::Bestuur("nat".into())),
        &wi
    )));
    assert!(is_forbidden(ok(
        &session("gebr-a", Role::Docent(Some("nat".into()))),
        &nat
    )));
    assert!(is_forbidden(ok(
        &session("gebr-a", Role::Bestuur("nat".into())),
        &nat
    )));
    assert!(is_forbidden(check_json_write(&s, None, &nat, Some(&text))));
    assert!(matches!(
        ok(&session("gast-nat", Role::Gast("nat".into())), &nat),
        Err(Error::GuestReadOnly)
    ));
    // A delete needs the right too.
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&session("gebr-a", Role::Docent(Some("nat".into())))),
        &nat,
        None
    )));
    assert!(check_json_write(&s, Some(&session("admin", Role::Beheer)), &nat, None).is_ok());
    assert!(
        check_json_write(
            &s,
            Some(&session("gebr-v", Role::Bestuur("nat".into()))),
            &nat,
            None
        )
        .is_ok()
    );
}

#[test]
fn a_bestuur_writes_the_rtti_uitleg_of_every_vak_of_its_sectie() {
    let (_t, s) = setup();
    let mut school = crate::vakken::items::tests::school_json();
    school["secties"]["wi"]["voorzitter"] = json!("gebr-b");
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &school,
        Expect::Any,
    )
    .unwrap();
    let b = session("gebr-b", Role::Bestuur("wi".into()));
    let text = json!({ "uitleg": {} });
    for file in ["x-wisob_2", "1024_4", "1027_6"] {
        for dir in ["rtti", "obit", "bloom"] {
            let rel = RelPath::parse(&format!("templates/{dir}/{file}.json")).unwrap();
            assert!(
                check_json_write(&s, Some(&b), &rel, Some(&text)).is_ok(),
                "{dir} {file}"
            );
            let docent = session("gebr-d", Role::Docent(Some("wi".into())));
            assert!(is_forbidden(check_json_write(
                &s,
                Some(&docent),
                &rel,
                Some(&text)
            )));
        }
    }
    let nat = RelPath::parse("templates/rtti/1023_4.json").unwrap();
    assert!(is_forbidden(check_json_write(
        &s,
        Some(&b),
        &nat,
        Some(&text)
    )));
}

// ── Opdrachten per vak (step 50, decision 136) ─────────────────────────────────

fn opd_rel(id: &str) -> RelPath {
    RelPath::parse(&format!("opdrachten/{id}/opdracht.json")).unwrap()
}

fn put_opdracht(s: &Storage, id: &str, vakken: &[&str]) {
    s.write_json(
        &opd_rel(id),
        &json!({ "id": id, "naam": id, "vakken": vakken }),
        Expect::Any,
    )
    .unwrap();
}

fn opd(vakken: &[&str]) -> Value {
    json!({ "id": "x", "naam": "x", "vakken": vakken })
}

#[test]
fn the_login_vak_of_a_docent_parses_and_must_be_theirs() {
    let (_t, s) = setup();
    assert_eq!(
        Role::parse("docent:nat").unwrap(),
        Role::Docent(Some("nat".into()))
    );
    assert!(Role::parse("docent:").is_err());
    assert!(role_allowed(&s, "gebr-a", &Role::Docent(Some("nat".into()))).unwrap());
    assert!(role_allowed(&s, "gebr-a", &Role::Docent(Some("NAT".into()))).unwrap());
    assert!(!role_allowed(&s, "gebr-a", &Role::Docent(Some("bio".into()))).unwrap());
    assert_eq!(
        session("gebr-a", Role::Docent(Some("nat".into()))).vak(),
        Some("nat")
    );
    assert_eq!(session("admin", Role::Beheer).vak(), None);
}

#[test]
fn a_docent_saves_and_deletes_only_opdrachten_of_the_login_vak() {
    let (_t, s) = setup();
    put_opdracht(&s, "own", &["nat"]);
    put_opdracht(&s, "other", &["bio"]);
    put_opdracht(&s, "shared", &["bio", "nat"]);
    put_opdracht(&s, "novak", &[]);
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    let write = |who: &Session, id: &str, new: Option<&Value>| {
        check_json_write(&s, Some(who), &opd_rel(id), new)
    };
    // Own vak: change, delete, create.
    assert!(write(&a, "own", Some(&opd(&["nat"]))).is_ok());
    assert!(write(&a, "own", None).is_ok());
    assert!(write(&a, "shared", Some(&opd(&["bio", "nat"]))).is_ok());
    assert!(write(&a, "new", Some(&opd(&["nat"]))).is_ok());
    // Another vak's opdracht, one without a vak, or moving one out of the own vak: refused.
    assert!(is_forbidden(write(
        &a,
        "other",
        Some(&opd(&["bio", "nat"]))
    )));
    assert!(is_forbidden(write(&a, "other", None)));
    assert!(is_forbidden(write(&a, "novak", Some(&opd(&["nat"])))));
    assert!(is_forbidden(write(&a, "own", Some(&opd(&["bio"])))));
    assert!(is_forbidden(write(&a, "new", Some(&opd(&[])))));
    // A docent session without a login vak changes no opdracht.
    let old = session("gebr-a", Role::Docent(None));
    assert!(is_forbidden(write(&old, "own", Some(&opd(&["nat"])))));
    // The vak's bestuur as the docent; the admin everything; no session nothing.
    let v = session("gebr-v", Role::Bestuur("nat".into()));
    assert!(write(&v, "own", None).is_ok());
    assert!(is_forbidden(write(&v, "other", None)));
    let admin = session("admin", Role::Beheer);
    assert!(write(&admin, "other", None).is_ok());
    assert!(write(&admin, "novak", Some(&opd(&[]))).is_ok());
    assert!(is_forbidden(check_json_write(
        &s,
        None,
        &opd_rel("own"),
        None
    )));
}

#[test]
fn the_folder_of_another_vaks_opdracht_is_refused_too() {
    let (_t, s) = setup();
    put_opdracht(&s, "own", &["nat"]);
    put_opdracht(&s, "other", &["bio"]);
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    assert!(check_opdracht_folder(&s, Some(&a), "own").is_ok());
    // A new folder (no opdracht.json yet) is the teacher's own.
    assert!(check_opdracht_folder(&s, Some(&a), "fresh").is_ok());
    assert!(is_forbidden(check_opdracht_folder(&s, Some(&a), "other")));
    let typ = RelPath::parse("opdrachten/other/opdracht.typ").unwrap();
    assert_eq!(opdracht_of(typ.as_str()), Some("other"));
    assert_eq!(opdracht_of("opdrachten/other"), None);
    assert_eq!(opdracht_of("templates/x/y.json"), None);
    assert!(check_opdracht_folder(&s, Some(&session("admin", Role::Beheer)), "other").is_ok());
}

/// The user's example (2026-12-09): T1 teaches 4wisD1 and 4wisB1, T2 4wisB2; S1 is in 4wisD1 and
/// 4wisB2. T1 changes S1's scores of a wisD exam, not of a wisB exam. Lenient (user): an exam
/// without vakken, or a group whose vak is unknown, counts as before.
fn wiskunde_setup(s: &Storage) {
    // `wold` has no vakken: past the guards.
    let put = |rel: &str, v: Value| {
        crate::locks::unlocked(|| s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any))
            .unwrap();
    };
    for id in ["t1", "t2"] {
        put(
            &format!("gebruikers/{id}.json"),
            json!({ "id": id, "isAdmin": false, "actief": true, "vakken": ["wi"] }),
        );
    }
    // The vak of "4awi" is unknown.
    for (id, name, sub, docent, students) in [
        ("g-d1", "4wisD1", Some("1027"), "t1", vec!["s1"]),
        ("g-b1", "4wisB1", Some("1025"), "t1", vec!["s2"]),
        ("g-b2", "4wisB2", Some("1025"), "t2", vec!["s1", "s3"]),
        ("g-x", "4awi", None, "t2", vec!["s4"]),
    ] {
        let mut g = json!({ "id": id, "name": name, "subject": "wi", "jaarlaag": "4",
                            "docenten": [docent], "student_ids": students });
        if let Some(sub) = sub {
            g["vak"] = json!(sub);
        }
        put(&format!("{Y}/groups/{id}.json"), g);
    }
    for (id, kind, sub) in [
        ("wb", "toets", Some("1025")),
        ("wd", "toets", Some("1027")),
        ("wold", "toets", None),
        ("pb", "po", Some("1025")),
    ] {
        let mut e = json!({ "id": id, "kind": kind, "subject": "wi", "jaarlaag": "4" });
        if let Some(sub) = sub {
            e["vakken"] = json!([sub]);
        }
        if kind == "po" {
            e["projectgroepen"] = json!([{ "id": "pg", "student_ids": ["s1", "s3"] }]);
        }
        put(&format!("{Y}/exams/{id}.json"), e);
    }
    // Decision 188: a test of wisB and wisD.
    put(
        &format!("{Y}/exams/wbd.json"),
        json!({ "id": "wbd", "kind": "toets", "subject": "wi", "jaarlaag": "4",
                "vakken": ["1027", "1025"] }),
    );
}

fn check_wi(s: &Storage, who: &Session, student: &str, new: Value) -> Result<()> {
    let rel = RelPath::parse(&format!("{Y}/scores/wi/{student}.json")).unwrap();
    check_json_write(s, Some(who), &rel, Some(&new))
}

#[test]
fn wiskunde_the_lock_follows_the_exams_vakken() {
    let (_t, s) = setup();
    wiskunde_setup(&s);
    let t1 = session("t1", Role::Docent(Some("wi".into())));
    let t2 = session("t2", Role::Docent(Some("wi".into())));
    let score = |exam: &str| json!({ "scores": { exam: { "q1": 3 } } });
    // S1: T1 teaches them in wisD only.
    assert!(check_wi(&s, &t1, "s1", score("wd")).is_ok());
    assert!(is_forbidden(check_wi(&s, &t1, "s1", score("wb"))));
    assert!(check_wi(&s, &t2, "s1", score("wb")).is_ok());
    assert!(is_forbidden(check_wi(&s, &t2, "s1", score("wd"))));
    // S2 in T1's 4wisB1.
    assert!(check_wi(&s, &t1, "s2", score("wb")).is_ok());
    // A PO of wisB: the projectgroep with S1 and S3 is all T2's there.
    let graded = json!({ "scores": { "pb": { "c1": 4 } },
                         "po": { "pb": { "projectgroep": "pg" } } });
    assert!(is_forbidden(check_wi(&s, &t1, "s1", graded.clone())));
    assert!(check_wi(&s, &t2, "s1", graded).is_ok());
    // Lenient: an exam without vakken counts any own wiskunde group.
    assert!(check_wi(&s, &t1, "s1", score("wold")).is_ok());
    // A group whose vak is unknown fits every exam (lenient, user 2026-12-09, review 53
    // M2): T2's "4awi" keeps S4 in the wisB and wisD exams, as before step 53.
    assert!(check_wi(&s, &t2, "s4", score("wold")).is_ok());
    assert!(check_wi(&s, &t2, "s4", score("wb")).is_ok());
    assert!(check_wi(&s, &t2, "s4", score("wd")).is_ok());
    assert!(is_forbidden(check_wi(&s, &t1, "s4", score("wb"))));
    // A test of wisB and wisD: S1 is T1's in wisD and T2's in wisB, so both; S2 (T1's wisB1)
    // too; S3 only T2's.
    assert!(check_wi(&s, &t1, "s1", score("wbd")).is_ok());
    assert!(check_wi(&s, &t2, "s1", score("wbd")).is_ok());
    assert!(check_wi(&s, &t1, "s2", score("wbd")).is_ok());
    assert!(is_forbidden(check_wi(&s, &t1, "s3", score("wbd"))));
    // Both changes at once: the wisB part is refused.
    let both = json!({ "scores": { "wd": { "q1": 3 }, "wb": { "q1": 2 } } });
    assert!(is_forbidden(check_wi(&s, &t1, "s1", both)));
}

/// M3 decision 47: only the teachers of the groups that take the exam.
#[test]
fn the_lock_follows_the_exams_groepen() {
    let (_t, s) = setup();
    wiskunde_setup(&s);
    let t1 = session("t1", Role::Docent(Some("wi".into())));
    let t2 = session("t2", Role::Docent(Some("wi".into())));
    let rel = RelPath::parse(&format!("{Y}/exams/wb.json")).unwrap();
    let mut exam = s.read_json(&rel).unwrap().unwrap();
    exam["groepen"] = json!(["g-b2"]);
    crate::locks::unlocked(|| s.write_json(&rel, &exam, Expect::Any)).unwrap();
    let score = json!({ "scores": { "wb": { "q1": 3 } } });
    // T1's 4wisB1 fits the exam but does not take it; so does T2's 4awi.
    assert!(is_forbidden(check_wi(&s, &t1, "s2", score.clone())));
    assert!(is_forbidden(check_wi(&s, &t2, "s4", score.clone())));
    assert!(check_wi(&s, &t2, "s1", score).is_ok());
}

/// Review 53 m2: the refusal says "for this exam" when the student is in an own group that does
/// not fit it; plain "not in your groups" otherwise.
#[test]
fn wiskunde_the_refusal_names_the_exam_when_the_student_is_in_an_own_group() {
    let (_t, s) = setup();
    wiskunde_setup(&s);
    let t1 = session("t1", Role::Docent(Some("wi".into())));
    let score = |exam: &str| json!({ "scores": { exam: { "q1": 3 } } });
    let text = |r: Result<()>| r.unwrap_err().to_string();
    assert!(text(check_wi(&s, &t1, "s1", score("wb"))).contains("je groepen voor deze toets"));
    let other = text(check_wi(&s, &t1, "s3", score("wb")));
    assert!(other.contains("niet in een van je groepen."), "{other}");
}

/// Review 53 m1: an exam file that cannot be read fails closed (as the score file), instead of
/// counting every own group.
#[test]
fn wiskunde_an_unreadable_exam_fails_closed() {
    let (t, s) = setup();
    wiskunde_setup(&s);
    std::fs::write(t.path().join(format!("data/{Y}/exams/wb.json")), "{ kapot").unwrap();
    let t1 = session("t1", Role::Docent(Some("wi".into())));
    let r = check_wi(&s, &t1, "s1", json!({ "scores": { "wb": { "q1": 3 } } }));
    assert!(r.is_err());
    // A missing exam: any own group, as before.
    assert!(check_wi(&s, &t1, "s1", json!({ "scores": { "weg": { "q1": 3 } } })).is_ok());
}

/// Review 1.0 n41: `7` and `7.0` are the same number, as in `ui/src/domain/rights.ts`
/// (`same`): no change that needs the right to the student's scores. A text is not a number.
#[test]
fn n41_an_equal_number_is_no_change() {
    let (_t, s) = setup();
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    put_scores(
        &s,
        "3",
        json!({ "student_id": "3", "scores": { "t1": { "q1": 7.0, "q2": [1, { "x": 2 }] } },
                "overrides": { "t1": { "cijfer": 6 } }, "extra": 3 }),
    );
    let with = |q1: Value| {
        json!({ "student_id": "3", "scores": { "t1": { "q2": [1.0, { "x": 2.0 }], "q1": q1 } },
                "overrides": { "t1": { "cijfer": 6.0 } }, "extra": 3.0 })
    };
    assert!(check(&s, &a, "3", with(json!(7))).is_ok());
    for other in [json!(7.5), json!("7"), json!(null)] {
        assert!(
            is_forbidden(check(&s, &a, "3", with(other.clone()))),
            "{other}"
        );
    }
    // The own lines and the grading of a projectgroep compare the same way.
    put_scores(
        &s,
        "3",
        json!({ "scores": { "p1": { "c1": 2 } },
                "po": { "p1": { "projectgroep": "g1", "ownLines": [{ "label": "x", "value": 1 }] } } }),
    );
    let graded = json!({ "scores": { "p1": { "c1": 4 } },
        "po": { "p1": { "projectgroep": "g1", "ownLines": [{ "label": "x", "value": 1.0 }] } } });
    assert!(check(&s, &a, "3", graded).is_ok());
}

/// Review 1.0 m14: an id is a text; a number in a list of ids (0.47 left none) names nothing.
#[test]
fn m14_a_number_in_a_list_is_no_id() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse(&format!("{Y}/groups/4d.json")).unwrap(),
        &json!({ "id": "4d", "subject": "nat", "docenten": ["gebr-a"], "student_ids": [6] }),
        Expect::Any,
    )
    .unwrap();
    let a = session("gebr-a", Role::Docent(Some("nat".into())));
    let new = json!({ "scores": { "t1": { "q1": 3 } } });
    assert!(is_forbidden(check(&s, &a, "6", new)));
}
