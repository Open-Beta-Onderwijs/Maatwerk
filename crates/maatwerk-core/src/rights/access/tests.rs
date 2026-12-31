// SPDX-License-Identifier: AGPL-3.0-or-later

//! Step 55a.3: the read rules and the default-deny writes (`docs/reference/rights.md`).

use serde_json::{Value, json};

use super::*;
use crate::rights::check_json_write;
use crate::storage::Expect;

const Y: &str = "2025-2026";

/// Docent A (`gebr-a`, nat and bio), voorzitter V of nat (`gebr-v`), docent B of bio
/// (`gebr-b`), the admin; a gast of nat is switched on. Exams, groups and rubrics of nat and bio,
/// observaties of nat, of bio and of both, opdrachten of nat and of bio.
fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    for (id, admin, vakken) in [
        ("admin", true, vec![]),
        ("gebr-a", false, vec!["nat", "bio"]),
        ("gebr-b", false, vec!["bio"]),
        ("gebr-v", false, vec!["nat"]),
    ] {
        put(
            &format!("gebruikers/{id}.json"),
            json!({ "id": id, "isAdmin": admin, "actief": true, "vakken": vakken }),
        );
    }
    put(
        "school.json",
        json!({ "naam": "S", "secties": { "nat": { "voorzitter": "gebr-v", "gast": true } } }),
    );
    put("instellingen.json", json!({ "ai": { "enabled": true } }));
    put(&format!("{Y}/students-{Y}.json"), json!({ "students": [] }));
    for vak in ["nat", "bio"] {
        put(
            &format!("{Y}/exams/t-{vak}.json"),
            json!({ "id": format!("t-{vak}"), "subject": vak }),
        );
        put(
            &format!("{Y}/groups/g-{vak}.json"),
            json!({ "id": format!("g-{vak}"), "name": "4a", "subject": vak,
                    "docenten": ["gebr-a"], "student_ids": ["1"] }),
        );
        put(
            &format!("rubrics/r-{vak}.json"),
            rubric(&format!("r-{vak}"), vak),
        );
        put(
            &format!("observaties/o-{vak}.json"),
            json!({ "id": format!("o-{vak}"), "subjects": [vak] }),
        );
        put(
            &format!("opdrachten/op-{vak}/opdracht.json"),
            json!({ "id": format!("op-{vak}"), "vakken": [vak] }),
        );
    }
    put(
        "observaties/o-both.json",
        json!({ "id": "o-both", "subjects": ["nat", "bio"] }),
    );
    (tmp, s)
}

/// A rubric the storage accepts (`rubrics/tests.rs`).
fn rubric(id: &str, vak: &str) -> Value {
    json!({
        "id": id, "naam": "Verslag", "subject": vak, "schoolsoort": ["Havo"], "jaarlagen": ["4"],
        "obs_ids": [], "categories": [{ "id": "a", "naam": "Theorie", "max": 2,
            "soort": "normaal", "obs_ids": [],
            "niveaus": [{ "min": 0, "max": 1, "uitleg": "x" }, { "min": 2, "max": 2, "uitleg": "y" }] }]
    })
}

fn session(user: &str, role: &str) -> Session {
    Session {
        user_id: user.to_owned(),
        role: Role::parse(role).unwrap(),
    }
}

fn access(s: &Storage, who: Option<&Session>) -> Access {
    Access::of(s, who).unwrap()
}

/// Reads `rel` from disk and asks whether `who` may read it.
fn reads(s: &Storage, who: Option<&Session>, rel: &str) -> bool {
    let value = s.read_json(&RelPath::parse(rel).unwrap()).ok().flatten();
    access(s, who).may_read(s, rel, value.as_ref()).unwrap()
}

fn write(s: &Storage, who: Option<&Session>, rel: &str, new: Option<Value>) -> Result<()> {
    check_json_write(s, who, &RelPath::parse(rel).unwrap(), new.as_ref())
}

fn refused(r: Result<()>) -> bool {
    matches!(r, Err(Error::Forbidden { .. } | Error::GuestReadOnly))
}

/// M3 decision 57: the bestuur changes the combinations of its own sectie and nothing else.
#[test]
fn the_bestuur_changes_only_its_own_combinations() {
    let (_t, s) = setup();
    let boven = |naam: &str, code: &str, letter: &str| {
        json!({ "naam": naam, "codes": { "havoVwo": code }, "jaarlagen": ["4", "5"],
                "schoolsoorten": ["Vwo", "Gymnasium"], "letter": letter })
    };
    let school = json!({
        "naam": "S",
        "vakken": { "1024": boven("Wiskunde A", "1024", "A"), "1026": boven("Wiskunde C", "1026", "C"),
                    "1027": boven("Wiskunde D", "1027", "D"), "1110": boven("Latijn", "1110", "L") },
        "secties": {
            "wi": { "naam": "Wiskunde", "vakken": ["1024", "1026", "1027"], "voorzitter": "gebr-v" },
            "kt": { "naam": "Klassieke talen", "vakken": ["1110"], "secretaris": "gebr-b" }
        }
    });
    let wi = session("gebr-v", "bestuur:wi");
    let kt = session("gebr-b", "bestuur:kt");
    let admin = session("admin", "beheer");
    let change = |pointer: &str, field: &str, value: Value| {
        let mut new = school.clone();
        new.pointer_mut(pointer).unwrap()[field] = value;
        new
    };
    let put = |who: &Session, new: Value| write(&s, Some(who), "school.json", Some(new));
    let combine =
        |a: &str, b: &str| json!({ "schoolsoorten": [["Vwo", "Gymnasium"]], "vakken": [[a, b]] });

    // Before 1.3 there is nothing to combine: `setup` has gebr-v as voorzitter of nat.
    let old = json!({ "naam": "S", "secties": { "nat": { "voorzitter": "gebr-v", "gast": true,
                                                       "combinatiesBevestigd": true } } });
    assert!(refused(put(&session("gebr-v", "bestuur:nat"), old)));

    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &school,
        Expect::Any,
    )
    .unwrap();
    let good = change("/secties/wi", "combinaties", combine("1024", "1026"));
    put(&wi, good.clone()).unwrap();
    put(&admin, good.clone()).unwrap();
    put(
        &wi,
        change("/secties/wi", "combinatiesBevestigd", true.into()),
    )
    .unwrap();
    put(&wi, change("", "_meta", json!({ "rev": 2 }))).unwrap();
    put(
        &kt,
        change(
            "/secties/kt",
            "combinaties",
            json!({ "schoolsoorten": [["Vwo", "Gymnasium"]] }),
        ),
    )
    .unwrap();

    // Another sectie, another field, a docent, a delete.
    assert!(refused(put(&kt, good.clone())));
    assert!(refused(put(&wi, change("", "naam", "X".into()))));
    assert!(refused(put(
        &wi,
        change("/secties/wi", "vakken", json!(["1024"]))
    )));
    assert!(refused(put(
        &wi,
        change("/secties/wi", "voorzitter", "gebr-b".into())
    )));
    assert!(refused(put(
        &wi,
        change("/vakken/1024", "letter", "B".into())
    )));
    assert!(refused(put(&session("gebr-a", "docent:nat"), good)));
    assert!(refused(write(&s, Some(&wi), "school.json", None)));

    // Review M3.1 m5: no way back to a school without vakken, also for the admin.
    let mut without = school.clone();
    without.as_object_mut().unwrap().remove("vakken");
    assert!(put(&admin, without).is_err());

    // M3 decision 61: wiskunde D with A is refused, also for the admin.
    for who in [&wi, &admin] {
        let r = put(
            who,
            change("/secties/wi", "combinaties", combine("1024", "1027")),
        );
        assert!(
            matches!(&r, Err(Error::InvalidArgument { message }) if message.contains("gaan niet samen")),
            "{r:?}"
        );
    }
    assert!(matches!(
        put(&wi, change("/secties/wi", "combinaties", "x".into())),
        Err(Error::InvalidArgument { .. })
    ));

    // A problem that is there already does not stop another change.
    let bad = change("/vakken/1027", "letter", "A".into());
    s.write_json(&RelPath::parse("school.json").unwrap(), &bad, Expect::Any)
        .unwrap();
    let mut renamed = bad;
    renamed["naam"] = "Nieuw".into();
    put(&admin, renamed).unwrap();
}

/// M6 decision 86: "Staat voorop" per vak is of the sectie.
#[test]
fn the_bestuur_chooses_the_taxonomie_of_its_own_vakken() {
    use crate::eindtermen::testdata;
    let (_t, s) = testdata::setup();
    let school = testdata::get(&s, "school.json");
    let change = |sectie: &str, value: Value| {
        let mut new = school.clone();
        new["secties"][sectie]["taxonomie"] = value;
        new
    };
    let put = |who: &Session, new: Value| write(&s, Some(who), "school.json", Some(new));
    let (wi, admin) = (testdata::bestuur(), session("admin", "beheer"));
    for value in ["obit", "bloom", "geen"] {
        put(&wi, change("wi", json!({ "1025": value }))).unwrap();
        put(&admin, change("wi", json!({ "1025": value }))).unwrap();
    }
    assert!(refused(put(&wi, change("nat", json!({ "1023": "obit" })))));
    for who in ["docent:wi", "gast:wi"] {
        let new = change("wi", json!({ "1025": "obit" }));
        assert!(refused(put(&session("gebr-d", who), new)), "{who}");
    }
    // A value that no app reads is refused for everybody; RTTI is the absence of one.
    for bad in [
        json!({ "1025": "rtti" }),
        json!({ "1025": null }),
        json!("obit"),
    ] {
        let r = put(&wi, change("wi", bad));
        assert!(matches!(r, Err(Error::InvalidArgument { .. })), "{r:?}");
    }
}

/// M5 decision 51: how a question with several onderwerpen counts is of the sectie.
#[test]
fn the_bestuur_sets_the_onderwerptelling_of_its_own_sectie() {
    use crate::eindtermen::testdata;
    let (_t, s) = testdata::setup();
    let school = testdata::get(&s, "school.json");
    let change = |sectie: &str, value: &str| {
        let mut new = school.clone();
        new["secties"][sectie]["onderwerpTelling"] = value.into();
        new
    };
    let put = |who: &Session, new: Value| write(&s, Some(who), "school.json", Some(new));
    let (wi, admin) = (testdata::bestuur(), session("admin", "beheer"));
    put(&wi, change("wi", "vol")).unwrap();
    put(&admin, change("nat", "verdeeld")).unwrap();
    assert!(refused(put(&wi, change("nat", "vol"))));
    assert!(refused(put(
        &session("gebr-d", "docent:wi"),
        change("wi", "vol")
    )));
    assert!(refused(put(
        &session("gast-wi", "gast:wi"),
        change("wi", "vol")
    )));
    // A value that no app reads is refused for everybody.
    for who in [&wi, &admin] {
        let r = put(who, change("wi", "half"));
        assert!(matches!(r, Err(Error::InvalidArgument { .. })), "{r:?}");
    }
    // The periodes are the admin's.
    let periodes = |n: i64| {
        let mut new = school.clone();
        new["periodes"] = n.into();
        new
    };
    assert!(refused(put(&wi, periodes(4))));
    put(&admin, periodes(4)).unwrap();
    for n in [1, 2, 5] {
        put(&admin, periodes(n)).unwrap();
    }
    for n in [0, 6] {
        assert!(matches!(
            put(&admin, periodes(n)),
            Err(Error::InvalidArgument { .. })
        ));
    }
}

/// The names of the new files have to fit; one of before 1.5 may be longer.
#[test]
fn a_new_own_vak_has_a_code_of_at_most_40() {
    use crate::eindtermen::testdata;
    let (_t, s) = testdata::setup();
    let admin = session("admin", "beheer");
    let with = |keys: &[String]| {
        let mut school = testdata::get(&s, "school.json");
        for key in keys {
            school["vakken"][key.as_str()] = school["vakken"]["x-wisob"].clone();
        }
        school
    };
    let key = |n: usize| format!("x-{}", "a".repeat(n - 2));
    write(&s, Some(&admin), "school.json", Some(with(&[key(40)]))).unwrap();
    let r = write(&s, Some(&admin), "school.json", Some(with(&[key(41)])));
    assert!(matches!(&r, Err(Error::InvalidArgument { message }) if message.contains("te lang")));
    testdata::put(&s, "school.json", with(&[key(41)]));
    write(
        &s,
        Some(&admin),
        "school.json",
        Some(with(&[key(41), key(40)])),
    )
    .unwrap();
}

/// M5 decisions 50 and 77: a list and a leerlijn, read by their sectie and its gast, written by its
/// bestuur, and by the admin; deleted by nobody.
#[test]
fn eindtermen_and_leerlijn_are_of_the_sectie_of_the_vak() {
    use crate::eindtermen::testdata::{self, LEERLIJN, LIJST, leerlijn_json, lijst_json};
    let (_t, s) = testdata::setup();
    for (path, value) in [(LIJST, lijst_json()), (LEERLIJN, leerlijn_json())] {
        testdata::put(&s, path, value.clone());
        for (user, role, may_read, may_write) in [
            ("admin", "beheer", true, true),
            ("gebr-w", "bestuur:wi", true, true),
            ("gebr-d", "docent:wi", true, false),
            ("gast-wi", "gast:wi", true, false),
            ("gebr-n", "docent:nat", false, false),
            ("gebr-n", "bestuur:nat", false, false),
            // Claims a role that school.json does not give.
            ("gebr-d", "bestuur:wi", true, false),
        ] {
            let who = session(user, role);
            assert_eq!(reads(&s, Some(&who), path), may_read, "{role} {path}");
            let r = write(&s, Some(&who), path, Some(value.clone()));
            assert_eq!(r.is_ok(), may_write, "{role} {path} {r:?}");
            assert!(may_write || refused(r));
            assert!(refused(write(&s, Some(&who), path, None)), "delete {role}");
        }
        assert!(!reads(&s, None, path));
        assert!(refused(write(&s, None, path, Some(value))));
    }
    // Another spelling is nobody's, also not the admin's.
    let admin = session("admin", "beheer");
    for path in [
        "Eindtermen/1025_vwo.json",
        "eindtermen/1025_VWO.json",
        "leerlijn/x.json",
    ] {
        assert!(
            refused(write(&s, Some(&admin), path, Some(lijst_json()))),
            "{path}"
        );
    }
    // The rights go along with the vak.
    let mut school = testdata::get(&s, "school.json");
    let vakken = school["secties"]["wi"]["vakken"].as_array_mut().unwrap();
    vakken.retain(|v| v != "1025");
    school["secties"]["nat"]["vakken"]
        .as_array_mut()
        .unwrap()
        .push("1025".into());
    testdata::put(&s, "school.json", school);
    let n = session("gebr-n", "bestuur:nat");
    assert!(reads(&s, Some(&n), LIJST));
    write(&s, Some(&n), LIJST, Some(lijst_json())).unwrap();
    assert!(!reads(&s, Some(&testdata::bestuur()), LIJST));
}

#[test]
fn paths_are_classified() {
    let cases = [
        ("config.json", Kind::Config),
        ("School.json", Kind::School),
        ("instellingen.json", Kind::Settings),
        ("gebruikers/a.json", Kind::User),
        ("afbeeldingen/gebr-a.jpg", Kind::Photo("gebr-a".into())),
        ("aanwezigheid/a.json", Kind::Presence),
        (&format!("{Y}/students-{Y}.json"), Kind::Students),
        (&format!("{Y}/groups/g.json"), Kind::Group),
        (&format!("{Y}/Exams/t.JSON"), Kind::Exam),
        (&format!("{Y}/scores/nat/1.json"), Kind::Score("nat".into())),
        ("observaties/o.json", Kind::Observatie),
        ("rubrics/r.json", Kind::Rubric),
        (
            "opdrachten/op/opdracht.json",
            Kind::Opdracht {
                id: "op".into(),
                json: true,
            },
        ),
        (
            "opdrachten/op/images/a.png",
            Kind::Opdracht {
                id: "op".into(),
                json: false,
            },
        ),
        ("templates/rtti/1025_5.json", Kind::Rtti("1025".into())),
        ("berichten/t/m.json", Kind::Berichten),
        ("berichten-gelezen/a.json", Kind::Berichten),
        ("sleutels.json", Kind::Other),
        ("snapshots/2026-01-01 1200.zip", Kind::Other),
        ("snapshots/state.json", Kind::Other),
        (&format!("{Y}/students-2024-2025.json"), Kind::Other),
        ("gebruikers/x/y.json", Kind::Other),
        ("a.json", Kind::Other),
    ];
    for (rel, kind) in cases {
        assert_eq!(kind_of(rel), kind, "{rel}");
    }
}

#[test]
fn the_login_screen_reads_only_what_it_needs() {
    let (_t, s) = setup();
    for rel in [
        "config.json",
        "school.json",
        "gebruikers/gebr-a.json",
        "afbeeldingen/gebr-a.jpg",
    ] {
        assert!(reads(&s, None, rel), "{rel}");
    }
    for rel in [
        "instellingen.json",
        "aanwezigheid/gebr-a.json",
        &format!("{Y}/students-{Y}.json"),
        &format!("{Y}/exams/t-nat.json"),
        &format!("{Y}/groups/g-nat.json"),
        &format!("{Y}/scores/nat/1.json"),
        "observaties/o-nat.json",
        "rubrics/r-nat.json",
        "opdrachten/op-nat/opdracht.json",
        "templates/rtti/nat_1.json",
        "sleutels.json",
    ] {
        assert!(!reads(&s, None, rel), "{rel}");
    }
}

#[test]
fn a_docent_reads_the_login_vak_and_what_every_teacher_shares() {
    let (_t, s) = setup();
    let a = session("gebr-a", "docent:nat");
    let a = Some(&a);
    for rel in [
        format!("{Y}/students-{Y}.json"),
        format!("{Y}/exams/t-nat.json"),
        format!("{Y}/groups/g-nat.json"),
        format!("{Y}/scores/nat/1.json"),
        "rubrics/r-nat.json".into(),
        "templates/rtti/nat_1.json".into(),
        "aanwezigheid/gebr-b.json".into(),
        // Observaties and opdrachten of every vak (decision 136, rights.md note 3).
        "observaties/o-bio.json".into(),
        "opdrachten/op-bio/opdracht.json".into(),
        "opdrachten/op-bio/opdracht.typ".into(),
    ] {
        assert!(reads(&s, a, &rel), "{rel}");
    }
    // Decision 218: not bio, although A gives bio too and teaches g-bio.
    for rel in [
        format!("{Y}/exams/t-bio.json"),
        format!("{Y}/groups/g-bio.json"),
        format!("{Y}/scores/bio/1.json"),
        "rubrics/r-bio.json".into(),
        "templates/rtti/bio_1.json".into(),
        "instellingen.json".into(),
        "sleutels.json".into(),
        "snapshots/state.json".into(),
    ] {
        assert!(!reads(&s, a, &rel), "{rel}");
    }
}

#[test]
fn the_admin_reads_every_vak_but_not_the_core_files() {
    let (_t, s) = setup();
    let admin = session("admin", "beheer");
    let admin = Some(&admin);
    for rel in [
        format!("{Y}/exams/t-bio.json"),
        format!("{Y}/scores/bio/1.json"),
        "rubrics/r-bio.json".into(),
        "instellingen.json".into(),
        "templates/rtti/1024_4.json".into(),
    ] {
        assert!(reads(&s, admin, &rel), "{rel}");
    }
    for rel in [
        "sleutels.json",
        "snapshots/state.json",
        "berichten/t/m.json",
    ] {
        assert!(!reads(&s, admin, rel), "{rel}");
    }
}

#[test]
fn a_gast_reads_its_vak_and_only_its_vaks_opdrachten() {
    let (_t, s) = setup();
    let g = session("gast-nat", "gast:nat");
    let g = Some(&g);
    assert!(reads(&s, g, &format!("{Y}/scores/nat/1.json")));
    assert!(reads(&s, g, "opdrachten/op-nat/opdracht.json"));
    assert!(reads(&s, g, "opdrachten/op-nat/opdracht.typ"));
    assert!(!reads(&s, g, &format!("{Y}/scores/bio/1.json")));
    assert!(!reads(&s, g, "opdrachten/op-bio/opdracht.json"));
    assert!(!reads(&s, g, "opdrachten/op-bio/images/a.png"));
    // A folder without opdracht.json belongs to no vak.
    assert!(!reads(&s, g, "opdrachten/op-none/opdracht.typ"));
}

/// M3.2 n5: `school.json` was read again for every opdracht of the list.
#[test]
fn one_list_of_a_gast_is_judged_by_one_school() {
    let (_t, s) = setup();
    let g = session("gast-nat", "gast:nat");
    let rel = "opdrachten/op-nat/opdracht.json";
    let opdracht = json!({ "id": "op-nat", "vakken": ["1023"] });
    let school = |code: &str| {
        let school = json!({ "naam": "S", "vakken": { (code): { "naam": "Natuurkunde" } },
            "secties": { "nat": { "gast": true, "vakken": [code] } } });
        let path = RelPath::parse("school.json").unwrap();
        s.write_json(&path, &school, Expect::Any).unwrap();
    };
    school("1023");
    let list = access(&s, Some(&g));
    assert!(list.may_read(&s, rel, Some(&opdracht)).unwrap());
    school("1024");
    assert!(list.may_read(&s, rel, Some(&opdracht)).unwrap());
    // The next command reads it again.
    let next = access(&s, Some(&g));
    assert!(!next.may_read(&s, rel, Some(&opdracht)).unwrap());
}

#[test]
fn a_deactivated_user_and_a_bare_docent_read_no_vak_data() {
    let (_t, s) = setup();
    let bare = session("gebr-a", "docent");
    assert!(!reads(&s, Some(&bare), &format!("{Y}/exams/t-nat.json")));
    assert!(!reads(&s, Some(&bare), &format!("{Y}/scores/nat/1.json")));
    s.write_json(
        &RelPath::parse("gebruikers/gebr-a.json").unwrap(),
        &json!({ "id": "gebr-a", "actief": false, "vakken": ["nat"] }),
        Expect::Any,
    )
    .unwrap();
    let a = session("gebr-a", "docent:nat");
    assert!(!reads(&s, Some(&a), &format!("{Y}/students-{Y}.json")));
    assert!(reads(&s, Some(&a), "school.json"));
}

#[test]
fn nothing_is_written_before_a_login() {
    let (_t, s) = setup();
    for rel in [
        "school.json".to_owned(),
        format!("{Y}/exams/t-nat.json"),
        format!("{Y}/groups/g-nat.json"),
        format!("{Y}/students-{Y}.json"),
        "observaties/o-nat.json".into(),
        "rubrics/r-nat.json".into(),
        "instellingen.json".into(),
        "afbeeldingen/gebr-a.jpg".into(),
    ] {
        assert!(refused(write(&s, None, &rel, Some(json!({})))), "{rel}");
        assert!(refused(write(&s, None, &rel, None)), "delete {rel}");
    }
}

#[test]
fn the_core_files_are_written_by_nobody_through_the_ui() {
    let (_t, s) = setup();
    let admin = session("admin", "beheer");
    for rel in [
        "config.json",
        "sleutels.json",
        "snapshots/state.json",
        "snapshots/sleutels.json",
        "snapshots/2026-01-01 1200.zip",
        "a.json",
    ] {
        assert!(
            refused(write(&s, Some(&admin), rel, Some(json!({})))),
            "{rel}"
        );
        assert!(refused(write(&s, Some(&admin), rel, None)), "delete {rel}");
    }
}

#[test]
fn school_students_and_settings_are_the_admins() {
    let (_t, s) = setup();
    let admin = session("admin", "beheer");
    let v = session("gebr-v", "bestuur:nat");
    let a = session("gebr-a", "docent:nat");
    let students = format!("{Y}/students-{Y}.json");
    for rel in ["school.json", students.as_str(), "instellingen.json"] {
        write(&s, Some(&admin), rel, Some(json!({ "x": 1 }))).unwrap();
        for who in [&v, &a] {
            assert!(
                refused(write(&s, Some(who), rel, Some(json!({ "x": 2 })))),
                "{rel}"
            );
        }
    }
    // Before 55a.3 a teacher could change every field but `gemiddelden`.
    assert!(refused(write(
        &s,
        Some(&a),
        "instellingen.json",
        Some(json!({ "ai": { "enabled": false } }))
    )));
}

#[test]
fn exams_and_rubrics_of_the_login_vak_only() {
    let (_t, s) = setup();
    let a = session("gebr-a", "docent:nat");
    let a = Some(&a);
    for (kind, dir) in [("t", format!("{Y}/exams")), ("r", "rubrics".to_owned())] {
        let own = format!("{dir}/{kind}-nat.json");
        let other = format!("{dir}/{kind}-bio.json");
        let new = format!("{dir}/{kind}-new.json");
        write(&s, a, &own, Some(json!({ "subject": "nat", "x": 1 }))).unwrap();
        write(&s, a, &new, Some(json!({ "subject": "nat" }))).unwrap();
        write(&s, a, &own, None).unwrap();
        // Another vak's, moving one into another vak, or creating one there.
        assert!(refused(write(
            &s,
            a,
            &other,
            Some(json!({ "subject": "bio", "x": 1 }))
        )));
        assert!(refused(write(
            &s,
            a,
            &other,
            Some(json!({ "subject": "nat" }))
        )));
        assert!(refused(write(
            &s,
            a,
            &own,
            Some(json!({ "subject": "bio" }))
        )));
        assert!(refused(write(
            &s,
            a,
            &new,
            Some(json!({ "subject": "bio" }))
        )));
        assert!(refused(write(&s, a, &other, None)));
    }
    let admin = session("admin", "beheer");
    write(&s, Some(&admin), &format!("{Y}/exams/t-bio.json"), None).unwrap();
}

#[test]
fn groups_the_admin_and_the_bestuur_of_the_vak_for_students_and_teachers() {
    let (_t, s) = setup();
    let rel = format!("{Y}/groups/g-nat.json");
    let old = json!({ "id": "g-nat", "name": "4a", "subject": "nat",
                      "docenten": ["gebr-a"], "student_ids": ["1"] });
    let moved = json!({ "id": "g-nat", "name": "4a", "subject": "nat",
                        "docenten": ["gebr-a", "gebr-v"], "student_ids": ["1", "2"],
                        "_meta": { "rev": 2 } });
    let renamed = json!({ "id": "g-nat", "name": "4b", "subject": "nat",
                          "docenten": ["gebr-a"], "student_ids": ["1"] });
    let v = session("gebr-v", "bestuur:nat");
    write(&s, Some(&v), &rel, Some(moved.clone())).unwrap();
    assert!(refused(write(&s, Some(&v), &rel, Some(renamed.clone()))));
    assert!(refused(write(&s, Some(&v), &rel, None)));
    assert!(refused(write(
        &s,
        Some(&v),
        &format!("{Y}/groups/new.json"),
        Some(old.clone())
    )));
    // Another vak's group, and a docent.
    let bio = format!("{Y}/groups/g-bio.json");
    assert!(refused(write(
        &s,
        Some(&v),
        &bio,
        Some(json!({ "id": "g-bio", "name": "4a", "subject": "bio",
                     "docenten": [], "student_ids": [] }))
    )));
    let a = session("gebr-a", "docent:nat");
    assert!(refused(write(&s, Some(&a), &rel, Some(moved))));
    let admin = session("admin", "beheer");
    write(&s, Some(&admin), &rel, Some(renamed)).unwrap();
    write(&s, Some(&admin), &rel, None).unwrap();
}

#[test]
fn decision_219_shared_observaties() {
    let (_t, s) = setup();
    let a = session("gebr-a", "docent:nat");
    let a = Some(&a);
    // A shared one: changed when nat stays in it, not deleted.
    write(
        &s,
        a,
        "observaties/o-both.json",
        Some(json!({ "subjects": ["nat", "bio"], "naam": "x" })),
    )
    .unwrap();
    assert!(refused(write(
        &s,
        a,
        "observaties/o-both.json",
        Some(json!({ "subjects": ["bio"] }))
    )));
    assert!(refused(write(&s, a, "observaties/o-both.json", None)));
    // Taking nat out is not "keeping the own vak": the admin does that, or the bio teacher.
    let b = session("gebr-b", "docent:bio");
    write(
        &s,
        Some(&b),
        "observaties/o-both.json",
        Some(json!({ "subjects": ["bio"] })),
    )
    .unwrap();
    // Own vak alone: deleted; another vak's: not touched; a new one must name nat.
    write(&s, a, "observaties/o-nat.json", None).unwrap();
    assert!(refused(write(
        &s,
        a,
        "observaties/o-bio.json",
        Some(json!({ "subjects": ["bio", "nat"] }))
    )));
    assert!(refused(write(&s, a, "observaties/o-bio.json", None)));
    write(
        &s,
        a,
        "observaties/o-new.json",
        Some(json!({ "subjects": ["nat"] })),
    )
    .unwrap();
    assert!(refused(write(
        &s,
        a,
        "observaties/o-new2.json",
        Some(json!({ "subjects": ["bio"] }))
    )));
}

#[test]
fn a_sectie_owns_the_observaties_of_its_vakken() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &crate::vakken::items::tests::school_json(),
        Expect::Any,
    )
    .unwrap();
    s.write_json(
        &RelPath::parse("gebruikers/gebr-w.json").unwrap(),
        &json!({ "id": "gebr-w", "actief": true, "vakken": ["wi"] }),
        Expect::Any,
    )
    .unwrap();
    let w = session("gebr-w", "docent:wi");
    write(
        &s,
        Some(&w),
        "observaties/o-wi.json",
        Some(json!({ "subjects": ["1024", "1025"] })),
    )
    .unwrap();
    write(&s, Some(&w), "observaties/o-wi.json", None).unwrap();
}

#[test]
fn photos_own_or_the_admin() {
    let (_t, s) = setup();
    let a = session("gebr-a", "docent:nat");
    write(&s, Some(&a), "afbeeldingen/gebr-a.jpg", Some(json!({}))).unwrap();
    write(&s, Some(&a), "afbeeldingen/gebr-a.jpg", None).unwrap();
    for rel in [
        "afbeeldingen/gebr-b.jpg",
        "afbeeldingen/school-logo.png",
        "afbeeldingen/school-watermerk.svg",
    ] {
        assert!(refused(write(&s, Some(&a), rel, Some(json!({})))), "{rel}");
    }
    let admin = session("admin", "beheer");
    write(&s, Some(&admin), "afbeeldingen/school-logo.png", None).unwrap();
}

#[test]
fn a_gast_a_bare_docent_and_a_deactivated_user_write_nothing() {
    let (_t, s) = setup();
    let rel = format!("{Y}/exams/t-nat.json");
    let g = session("gast-nat", "gast:nat");
    assert!(matches!(
        write(&s, Some(&g), &rel, Some(json!({ "subject": "nat" }))),
        Err(Error::GuestReadOnly)
    ));
    let bare = session("gebr-a", "docent");
    assert!(refused(write(
        &s,
        Some(&bare),
        &rel,
        Some(json!({ "subject": "nat" }))
    )));
    s.write_json(
        &RelPath::parse("gebruikers/gebr-v.json").unwrap(),
        &json!({ "id": "gebr-v", "actief": false, "vakken": ["nat"] }),
        Expect::Any,
    )
    .unwrap();
    let v = session("gebr-v", "bestuur:nat");
    assert!(refused(write(
        &s,
        Some(&v),
        &rel,
        Some(json!({ "subject": "nat" }))
    )));
}

#[test]
fn decision_218_scores_of_the_login_vak_only() {
    let (_t, s) = setup();
    // A teaches student 1 in g-bio, but is logged in for nat.
    let a = session("gebr-a", "docent:nat");
    let rel = format!("{Y}/scores/bio/1.json");
    assert!(refused(write(
        &s,
        Some(&a),
        &rel,
        Some(json!({ "scores": { "t-bio": { "1": 2 } } }))
    )));
    let a_bio = session("gebr-a", "docent:bio");
    write(
        &s,
        Some(&a_bio),
        &rel,
        Some(json!({ "scores": { "t-bio": { "1": 2 } } })),
    )
    .unwrap();
    // The voorzitter of nat writes every nat score file, no bio one.
    let v = session("gebr-v", "bestuur:nat");
    write(
        &s,
        Some(&v),
        &format!("{Y}/scores/nat/9.json"),
        Some(json!({ "scores": {} })),
    )
    .unwrap();
    assert!(refused(write(
        &s,
        Some(&v),
        &rel,
        Some(json!({ "scores": {} }))
    )));
}

/// Writes `bytes` as the file's content, past the storage (a file that does not parse).
fn put_raw(s: &Storage, rel: &str, bytes: &[u8]) {
    let r = RelPath::parse(rel).unwrap();
    let physical = s.codec().physical(&r).unwrap();
    let path = s.data_dir().resolve(&physical).unwrap();
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, s.codec().seal(&r, bytes).unwrap()).unwrap();
}

fn change(rel: &str, kind: ChangeKind) -> Change {
    Change {
        rel_path: rel.to_owned(),
        kind,
        meta: None,
    }
}

fn sees(s: &Storage, who: Option<&Session>, rel: &str, kind: ChangeKind) -> bool {
    access(s, who).may_see_change(s, &change(rel, kind))
}

#[test]
fn m11_events_follow_the_read_rules_per_role_and_kind() {
    let (_t, s) = setup();
    let docent = session("gebr-b", "docent:bio");
    let admin = session("admin", "beheer");
    let gast = session("gast-nat", "gast:nat");
    let (d, a, g) = (Some(&docent), Some(&admin), Some(&gast));
    use ChangeKind::{Added, Changed, Deleted};
    for kind in [Added, Changed] {
        assert!(sees(&s, d, &format!("{Y}/exams/t-bio.json"), kind));
        assert!(!sees(&s, d, &format!("{Y}/exams/t-nat.json"), kind));
        assert!(!sees(&s, d, &format!("{Y}/groups/g-nat.json"), kind));
        assert!(!sees(&s, d, "rubrics/r-nat.json", kind));
        assert!(sees(&s, a, &format!("{Y}/exams/t-nat.json"), kind));
        assert!(sees(&s, d, &format!("{Y}/scores/bio/1.json"), kind));
        assert!(!sees(&s, d, &format!("{Y}/scores/nat/1.json"), kind));
        assert!(sees(&s, d, "opdrachten/op-nat/opdracht.json", kind));
        assert!(sees(&s, g, "opdrachten/op-nat/opdracht.json", kind));
        assert!(!sees(&s, g, "opdrachten/op-bio/opdracht.json", kind));
        assert!(!sees(&s, d, "instellingen.json", kind));
        assert!(!sees(&s, None, &format!("{Y}/exams/t-bio.json"), kind));
        assert!(sees(&s, None, "school.json", kind));
    }
    // A delete has no content left: judged by the path.
    assert!(sees(&s, d, &format!("{Y}/exams/t-nat.json"), Deleted));
    assert!(sees(&s, g, "opdrachten/op-bio/opdracht.json", Deleted));
    assert!(!sees(&s, g, "opdrachten/op-none/opdracht.typ", Deleted));
    assert!(!sees(&s, d, &format!("{Y}/scores/nat/1.json"), Deleted));
    assert!(!sees(&s, None, &format!("{Y}/exams/t-nat.json"), Deleted));
}

#[test]
fn m11_an_unreadable_exam_group_or_rubric_is_not_passed_on() {
    let (_t, s) = setup();
    for rel in [
        format!("{Y}/exams/t-nat.json"),
        format!("{Y}/groups/g-nat.json"),
        "rubrics/r-nat.json".into(),
    ] {
        put_raw(&s, &rel, b"{\"subject\":");
        for (user, role, seen) in [
            ("gebr-b", "docent:bio", false),
            ("gebr-a", "docent:nat", false),
            ("gebr-v", "bestuur:nat", false),
            ("admin", "beheer", true),
        ] {
            let who = session(user, role);
            for kind in [ChangeKind::Added, ChangeKind::Changed] {
                assert_eq!(sees(&s, Some(&who), &rel, kind), seen, "{rel} {user}");
            }
        }
    }
    // A missing file (gone before the event was judged) neither.
    let docent = session("gebr-a", "docent:nat");
    assert!(!sees(
        &s,
        Some(&docent),
        &format!("{Y}/exams/gone.json"),
        ChangeKind::Added
    ));
}

#[test]
fn m11_berichten_events_to_every_login_but_a_gast_read_state_own_only() {
    let (_t, s) = setup();
    let docent = session("gebr-b", "docent:bio");
    let gast = session("gast-nat", "gast:nat");
    let thread = "berichten/exam-2025-2026-t-nat/m1.json";
    assert!(sees(&s, Some(&docent), thread, ChangeKind::Added));
    assert!(!sees(&s, Some(&gast), thread, ChangeKind::Added));
    assert!(!sees(&s, None, thread, ChangeKind::Added));
    assert!(sees(
        &s,
        Some(&docent),
        "berichten-gelezen/gebr-b.json",
        ChangeKind::Changed
    ));
    assert!(!sees(
        &s,
        Some(&docent),
        "berichten-gelezen/gebr-a.json",
        ChangeKind::Changed
    ));
}

#[test]
fn m11_visible_changes_keeps_the_order_of_what_passes() {
    let (_t, s) = setup();
    let docent = session("gebr-b", "docent:bio");
    let batch = vec![
        change(&format!("{Y}/exams/t-bio.json"), ChangeKind::Changed),
        change(&format!("{Y}/exams/t-nat.json"), ChangeKind::Changed),
        change("school.json", ChangeKind::Changed),
    ];
    let kept: Vec<String> = access(&s, Some(&docent))
        .visible_changes(&s, batch)
        .into_iter()
        .map(|c| c.rel_path)
        .collect();
    assert_eq!(
        kept,
        [format!("{Y}/exams/t-bio.json"), "school.json".into()]
    );
}

#[test]
fn m7_unreadable_paths_of_content_kinds_only_for_the_admin() {
    let (_t, s) = setup();
    let paths = || {
        vec![
            format!("{Y}/exams/t-nat.json"),
            format!("{Y}/groups/g-bio.json"),
            "rubrics/r-bio.json".to_owned(),
            format!("{Y}/scores/bio/1.json"),
            format!("{Y}/scores/nat/1.json"),
            "observaties/o-nat.json".to_owned(),
        ]
    };
    let docent = session("gebr-b", "docent:bio");
    let admin = session("admin", "beheer");
    assert_eq!(
        access(&s, Some(&docent))
            .visible_unreadable(&s, paths())
            .unwrap(),
        [
            format!("{Y}/scores/bio/1.json"),
            "observaties/o-nat.json".into()
        ]
    );
    assert_eq!(
        access(&s, Some(&admin))
            .visible_unreadable(&s, paths())
            .unwrap(),
        paths()
    );
    assert!(
        access(&s, None)
            .visible_unreadable(&s, paths())
            .unwrap()
            .is_empty()
    );
}

/// `ok`, or the error code.
fn code(r: Result<()>) -> &'static str {
    r.map_or_else(|e| e.code(), |()| "ok")
}

/// Review 1.0 m12: the rules the shell's handlers ask are the core's, one code (`forbidden`).
#[test]
fn m12_the_command_rules_per_role() {
    let (_t, s) = setup();
    const NO: &str = "forbidden";
    // login, admin, vak nat, every vak's student ids, AI
    for (who, want) in [
        (None, [NO, NO, NO, NO, NO]),
        (Some(("gebr-a", "docent")), ["ok", NO, NO, NO, "ok"]),
        (Some(("gebr-a", "docent:nat")), ["ok", NO, "ok", NO, "ok"]),
        (Some(("gebr-a", "docent:bio")), ["ok", NO, NO, NO, "ok"]),
        (
            Some(("gebr-v", "bestuur:nat")),
            ["ok", NO, "ok", "ok", "ok"],
        ),
        // No voorzitter of nat: the role falls back to docent of nat, who she is not.
        (Some(("gebr-b", "bestuur:nat")), ["ok", NO, NO, NO, "ok"]),
        (Some(("gast-nat", "gast:nat")), ["ok", NO, "ok", NO, NO]),
        // No gast account for bio: no role holds.
        (Some(("gast-bio", "gast:bio")), [NO, NO, NO, NO, NO]),
        (Some(("admin", "beheer")), ["ok"; 5]),
        // The admin rule is the login's role, not the flag; and the flag must back the role.
        (Some(("admin", "docent")), ["ok", NO, NO, NO, "ok"]),
        (Some(("gebr-a", "beheer")), ["ok", NO, NO, NO, "ok"]),
    ] {
        let session = who.map(|(user, role)| session(user, role));
        let a = access(&s, session.as_ref());
        let got = [
            code(a.require_login()),
            code(a.require_admin()),
            code(a.require_vak("nat")),
            code(a.require_bestuur_or_admin()),
            code(a.require_ai()),
        ];
        assert_eq!(got, want, "{who:?}");
    }
}

#[test]
fn m12_opdracht_reads_and_the_own_ai_data() {
    let (_t, s) = setup();
    let teacher = session("gebr-a", "docent:nat");
    let gast = session("gast-nat", "gast:nat");
    let read = |who: Option<&Session>, id: &str| code(access(&s, who).check_opdracht_read(&s, id));
    assert_eq!(read(None, "op-nat"), "forbidden");
    assert_eq!(read(Some(&teacher), "op-bio"), "ok", "decision 136");
    assert_eq!(read(Some(&gast), "op-nat"), "ok");
    assert_eq!(read(Some(&gast), "op-bio"), "forbidden");
    assert_eq!(read(Some(&teacher), "../x"), "invalid_argument");

    // As text (ultrareview 1.0, 5): the same opdrachten, and no JSON record for anyone.
    let text = |who: Option<&Session>, rel: &str| code(access(&s, who).check_text_read(&s, rel));
    assert_eq!(text(None, "opdrachten/op-nat/main.typ"), "forbidden");
    assert_eq!(text(Some(&teacher), "opdrachten/op-bio/main.typ"), "ok");
    assert_eq!(text(Some(&gast), "opdrachten/op-nat/main.typ"), "ok");
    assert_eq!(text(Some(&gast), "opdrachten/op-bio/main.typ"), "forbidden");
    let admin = session("admin", "beheer");
    for rel in [
        "gebruikers/gebr-a.json",
        "opdrachten/op-nat/opdracht.json",
        "config.json",
    ] {
        assert_eq!(text(Some(&admin), rel), "forbidden", "{rel}");
    }

    assert_eq!(code(check_own_ai_data(Some(&teacher), "gebr-a")), "ok");
    assert_eq!(
        code(check_own_ai_data(Some(&teacher), "gebr-b")),
        "forbidden"
    );
    assert_eq!(code(check_own_ai_data(None, "gebr-a")), "forbidden");
    // Decision 233: no AI for a gast, its own id included.
    let err = check_own_ai_data(Some(&gast), "gast-nat").unwrap_err();
    assert_eq!(err.code(), "forbidden");
    assert!(err.to_string().contains("Een gast"), "{err}");
}

/// Review 1.0 m12: `students_with_data`, `rubric_usage` and `save_exam_family` take the session.
#[test]
fn m12_the_list_functions_follow_the_session() {
    let (_t, s) = setup();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    put(
        &format!("{Y}/scores/bio/7.json"),
        json!({ "scores": { "t-bio": { "q1": 1 } } }),
    );
    let students = |who: &Session| {
        crate::locks::students_with_data_for(&s, &access(&s, Some(who)), Y)
            .map(|ids| ids.into_iter().collect::<Vec<_>>())
    };
    // The bestuur of nat also gets the ids of bio: a student with any data stays in the year.
    assert_eq!(students(&session("gebr-v", "bestuur:nat")).unwrap(), ["7"]);
    assert_eq!(students(&session("admin", "beheer")).unwrap(), ["7"]);
    let err = students(&session("gebr-a", "docent:nat")).unwrap_err();
    assert_eq!(err.code(), "forbidden");

    for vak in ["nat", "bio"] {
        put(
            &format!("{Y}/exams/po-{vak}.json"),
            json!({ "id": format!("po-{vak}"), "subject": vak, "kind": "po",
                    "rubric_id": format!("r-{vak}"), "jaarlaag": "4", "schoolsoort": ["Havo"] }),
        );
    }
    let used = |who: Option<&Session>| -> Vec<String> {
        crate::rubrics::usage_for(&s, &access(&s, who))
            .unwrap()
            .into_keys()
            .collect()
    };
    assert_eq!(used(Some(&session("gebr-a", "docent:nat"))), ["r-nat"]);
    assert_eq!(used(Some(&session("admin", "beheer"))), ["r-bio", "r-nat"]);
    assert!(used(None).is_empty());

    let save = |who: Option<&Session>, vak: &str| {
        crate::locks::save_exam_family_as(
            &s,
            who,
            Y,
            &[json!({ "id": format!("new-{vak}"), "subject": vak })],
            std::time::SystemTime::now(),
        )
    };
    let teacher = session("gebr-a", "docent:nat");
    assert_eq!(save(None, "nat").unwrap_err().code(), "forbidden");
    assert_eq!(save(Some(&teacher), "bio").unwrap_err().code(), "forbidden");
    let saved = save(Some(&teacher), "nat").unwrap();
    assert_eq!(saved[0]["_meta"]["updatedBy"], "gebr-a");
}
