// SPDX-License-Identifier: AGPL-3.0-or-later

//! The plan on a hand-made 1.2 school. The fixtures `tiny` and `school` are planned by
//! `crates/maatwerk-cli/tests/migrate.rs`.

use std::collections::BTreeMap;

use serde_json::json;

use super::*;
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

fn group(id: &str, subject: &str, jaarlaag: &str, soorten: &[&str], students: &[&str]) -> Value {
    json!({ "id": id, "name": id, "subject": subject, "jaarlaag": jaarlaag,
            "schoolsoort": soorten, "student_ids": students })
}

fn exam(id: &str, subject: &str, jaarlaag: &str, soorten: &[&str], nr: i64, sub: Value) -> Value {
    let mut e = json!({ "id": id, "title": format!("Toets {id}"), "subject": subject,
        "jaarlaag": jaarlaag, "schoolsoort": soorten, "volgnummer": nr, "periode": "1",
        "_meta": { "createdAt": "2025-09-01T08:00:00.000Z" } });
    match sub {
        Value::String(_) => e["subcategory"] = sub,
        Value::Array(_) => e["subcategories"] = sub,
        _ => {}
    }
    e
}

const HAVO: &[&str] = &["Havo"];
const VWO: &[&str] = &["Vwo"];
const GYM: &[&str] = &["Gymnasium"];
const HV: &[&str] = &["Havo", "Vwo"];
const VG: &[&str] = &["Vwo", "Gymnasium"];

/// Wiskunde of a havo/vwo/gymnasium school: H1, HV1, V1 and G1 (these two share their exams);
/// H4wisa, VG4wisa, VG4wisc (A and C share an exam), VG4wisd and 4awi (no variant known).
fn school() -> Folder {
    let groups = vec![
        group("H1", "wi", "1", HAVO, &["h1", "h2"]),
        group("HV1", "wi", "1", HV, &["m1", "m2"]),
        group("V1", "wi", "1", VWO, &["v1", "v2"]),
        group("G1", "wi", "1", GYM, &["g1", "g2"]),
        group("H4wisa1", "wi", "4", HAVO, &["a1"]),
        group("VG4wisa1", "wi", "4", VG, &["b1"]),
        group("VG4wisc2", "wi", "4", VG, &["c1"]),
        group("VG4wisd3", "wi", "4", VG, &["b1"]),
        group("4awi", "wi", "4", HAVO, &["x1"]),
        group("3a nat", "nat", "3", HAVO, &["n1"]),
    ];
    let ob = || json!("onderbouw");
    let exams = vec![
        exam("h1", "wi", "1", HAVO, 101, ob()),
        exam("hv1", "wi", "1", HV, 102, ob()),
        exam("vg1", "wi", "1", VG, 103, ob()),
        exam("h4a", "wi", "4", HAVO, 401, json!("wisa")),
        exam("vg4ac", "wi", "4", VG, 402, json!(["wisa", "wisc"])),
        exam("vg4a", "wi", "4", VG, 403, json!("wisa")),
        exam("vg4d", "wi", "4", VG, 401, json!("wisd")),
        exam("nat3", "nat", "3", HAVO, 301, Value::Null),
    ];
    let scored = [
        ("h1", &["h1", "h2"][..]),
        ("hv1", &["m1", "m2"]),
        ("vg1", &["v1", "v2", "g1", "g2"]),
        ("vg4ac", &["b1", "c1"]),
    ];
    Folder {
        school: json!({
            "naam": "S", "schoolsoort": ["Havo", "Vwo", "Gymnasium"],
            "secties": { "wi": { "voorzitter": "gebr-1", "gast": true } }
        }),
        years: vec![Year {
            name: "2025-2026".into(),
            groups,
            exams,
            scored: scored
                .into_iter()
                .map(|(e, s)| (e.to_owned(), s.iter().map(|x| (*x).to_owned()).collect()))
                .collect(),
        }],
        observaties: vec![
            json!({ "id": "o1", "naam": "Eenheden", "subjects": ["nat", "wisa", "wisob"] }),
            json!({ "id": "o2", "naam": "Oud", "subjects": ["wi"] }),
        ],
        opdrachten: vec![json!({ "id": "p1", "naam": "Breuken", "vakken": ["WisOB"] })],
        rtti: vec!["wi_3.json".into(), "wisa_4.json".into(), "x_1.json".into()],
        unreadable: vec![],
    }
}

fn exam_of<'a>(p: &'a Plan, id: &str) -> &'a ExamPlan {
    p.exams.iter().find(|e| e.id == id).unwrap()
}

#[test]
fn the_vakken_and_secties_of_a_1_2_school() {
    let p = plan(&school());
    assert_eq!(p.errors, Vec::<String>::new());
    let m = &p.school;
    assert_eq!(
        m.secties["wi"].vakken,
        ["x-wisob", "1024", "1025", "1026", "1027"]
    );
    assert_eq!(m.secties["wi"].naam, "Wiskunde");
    assert!(!m.secties["wi"].combinaties_bevestigd);
    assert_eq!(m.secties["nat"].vakken, ["1023"]);
    // No wiskunde C on havo (M3 decision 38); no vmbo codes without vmbo.
    assert_eq!(m.vakken["1026"].schoolsoorten, ["Vwo", "Gymnasium"]);
    assert_eq!(m.vakken["1018"].codes.vmbo, None);
    // The bestuur and the gast stay.
    let written = derive::school_json(&school().school, m);
    assert_eq!(written["secties"]["wi"]["voorzitter"], "gebr-1");
    assert_eq!(written["secties"]["wi"]["gast"], true);
    assert_eq!(written["naam"], "S");
}

#[test]
fn a_vmbo_school_gets_the_vmbo_codes() {
    let f = Folder {
        school: json!({ "schoolsoort": ["Vmbo-gl", "Vmbo-tl", "Havo"] }),
        ..Folder::default()
    };
    let p = plan(&f);
    assert_eq!(p.errors, Vec::<String>::new());
    let bio = &p.school.vakken["1018"];
    assert_eq!(bio.codes.vmbo.as_deref(), Some("0191"));
    assert_eq!(bio.jaarlagen, ["1", "2", "3", "4", "5"]);
    // Wiskunde C is not taught without vwo.
    assert!(!p.school.vakken.contains_key("1026"));
}

#[test]
fn combinations_follow_the_shared_exams() {
    let p = plan(&school());
    let c = &p.school.secties["wi"].combinaties;
    assert_eq!(c.schoolsoorten, [["Vwo", "Gymnasium"]]);
    assert_eq!(c.vakken, [["1024", "1026"]]);
    let hv = p
        .pairs
        .iter()
        .find(|x| x.a == "Havo" && x.b == "Vwo")
        .unwrap();
    assert!(!hv.combined && hv.mixed == 1 && hv.shared == 0, "{hv:?}");
    let vg = p.pairs.iter().find(|x| x.a == "Vwo").unwrap();
    // The exam of HV1 is not one that vwo has without gymnasium.
    assert_eq!((vg.shared, vg.apart), (1, 0), "{vg:?}");
}

#[test]
fn a_mixed_class_alone_combines_vwo_and_gymnasium_but_not_havo_and_vwo() {
    let mut f = school();
    f.years[0].groups = vec![
        group("VG4wisa1", "wi", "4", VG, &["b1"]),
        group("HV1", "wi", "1", HV, &["m1"]),
    ];
    f.years[0].exams.clear();
    let p = plan(&f);
    let c = &p.school.secties["wi"].combinaties;
    assert_eq!(c.schoolsoorten, [["Vwo", "Gymnasium"]]);
}

#[test]
fn groups_get_their_vak() {
    let p = plan(&school());
    let vak = |id: &str| p.groups.iter().find(|g| g.id == id).unwrap().vak.clone();
    assert_eq!(vak("HV1").as_deref(), Some("x-wisob"));
    assert_eq!(vak("VG4wisc2").as_deref(), Some("1026"));
    assert_eq!(vak("3a nat").as_deref(), Some("1023"));
    // M3 decision 63.
    assert_eq!(vak("4awi"), None);
}

#[test]
fn exams_get_vakken_groups_and_numbers_per_category() {
    let p = plan(&school());
    let e = |id| exam_of(&p, id);
    // Not HV1, although it shares havo with the exam (the rule of 1.2).
    assert_eq!(e("h1").groepen, ["H1"]);
    assert_eq!(
        (e("h1").after.as_str(), e("h1").volgnummer),
        ("H101", Some(101))
    );
    assert_eq!(e("hv1").groepen, ["HV1"]);
    assert_eq!(e("hv1").heading, "Havo / vwo 1");
    assert_eq!(
        (e("hv1").before.as_str(), e("hv1").after.as_str()),
        ("102", "HV101")
    );
    assert_eq!(e("vg1").groepen, ["V1", "G1"]);
    assert_eq!(e("vg1").after, "VG101");
    // A group without a vak fits every exam of its jaarlaag (M3 decision 63).
    assert_eq!(e("h4a").groepen, ["H4wisa1", "4awi"]);
    assert_eq!(e("h4a").after, "H4A01");
    // A & C is one category: the A-only exam counts on in it (M3 decision 54).
    assert_eq!(e("vg4ac").groepen, ["VG4wisa1", "VG4wisc2"]);
    assert_eq!(
        (e("vg4ac").before.as_str(), e("vg4ac").after.as_str()),
        ("4AC02", "VG4AC01")
    );
    assert_eq!(e("vg4a").groepen, ["VG4wisa1"]);
    assert_eq!(
        (e("vg4a").after.as_str(), e("vg4a").volgnummer),
        ("VG4A02", Some(402))
    );
    assert_eq!(e("vg4d").vakken, ["1027"]);
    assert_eq!(e("vg4d").after, "VG4D01");
}

#[test]
fn numbers_follow_periode_then_the_old_number_then_the_date() {
    let mut f = school();
    let mut list = vec![
        exam("late", "nat", "3", HAVO, 301, Value::Null),
        exam("second", "nat", "3", HAVO, 305, Value::Null),
        exam("first", "nat", "3", HAVO, 302, Value::Null),
        exam("tie", "nat", "3", HAVO, 305, Value::Null),
        exam("none", "nat", "3", HAVO, 300, Value::Null),
        exam("resit", "nat", "3", HAVO, 999, Value::Null),
    ];
    list[0]["periode"] = json!(2);
    list[3]["_meta"]["createdAt"] = json!("2025-08-01T08:00:00.000Z");
    list[4]["periode"] = Value::Null;
    list[5]["parent_id"] = json!("second");
    list[5]["description"] = json!("HERKANSING");
    f.years[0].exams = list;
    let p = plan(&f);
    let order: Vec<(&str, &str)> = p
        .exams
        .iter()
        .map(|e| (e.id.as_str(), e.after.as_str()))
        .collect();
    assert_eq!(
        order,
        [
            ("first", "H301"),
            ("tie", "H302"),
            ("second", "H303"),
            ("resit", "H303-H"),
            ("late", "H304"),
            ("none", "H305"),
        ]
    );
    let resit = exam_of(&p, "resit");
    assert_eq!(
        (resit.volgnummer, resit.before.as_str()),
        (Some(303), "999-H")
    );
    assert_eq!(resit.groepen, ["3a nat"]);
}

/// M3 decision 62.
#[test]
fn an_exam_across_categories_is_an_error() {
    let mut f = school();
    // Wiskunde A with D: never combined.
    f.years[0]
        .exams
        .push(exam("ad", "wi", "4", VG, 404, json!(["wisa", "wisd"])));
    let p = plan(&f);
    assert_eq!(p.errors.len(), 1, "{:#?}", p.errors);
    assert!(p.errors[0].contains("4AD04") && p.errors[0].contains("Wiskunde A, Wiskunde D"));
    assert_eq!(exam_of(&p, "ad").after, "4AD04", "keeps its number");

    // HV1 took the exam of H1 as well.
    let mut f = school();
    f.years[0]
        .scored
        .get_mut("h1")
        .unwrap()
        .extend(["m1".to_owned(), "m2".to_owned()]);
    let p = plan(&f);
    assert_eq!(p.errors.len(), 1, "{:#?}", p.errors);
    assert!(p.errors[0].contains("havo en havo/vwo") && p.errors[0].contains("H1, HV1"));
}

/// One student who changed class does not make the exam that of both classes.
#[test]
fn a_few_scores_outside_the_groups_are_a_notice() {
    let mut f = school();
    f.years[0].groups[1]["student_ids"] = json!(["m1", "m2", "m3"]);
    f.years[0]
        .scored
        .get_mut("h1")
        .unwrap()
        .insert("m1".to_owned());
    let p = plan(&f);
    assert_eq!(p.errors, Vec::<String>::new());
    assert_eq!(exam_of(&p, "h1").groepen, ["H1"]);
    assert!(
        p.notices
            .iter()
            .any(|n| n.contains("groep HV1, maar 1 van de 3 leerlingen uit die groep heeft")),
        "{:#?}",
        p.notices
    );
}

/// Review M3.1 M1: G1 has no scores yet, and nothing else says vwo and gymnasium go together.
#[test]
fn a_group_without_scores_yet_still_takes_the_shared_exam() {
    let mut f = school();
    f.years[0].groups = vec![
        group("V1", "wi", "1", VWO, &["v1", "v2"]),
        group("G1", "wi", "1", GYM, &["g1", "g2"]),
    ];
    f.years[0].exams = vec![exam("vg1", "wi", "1", VG, 101, json!("onderbouw"))];
    f.years[0].scored = BTreeMap::from([("vg1".to_owned(), BTreeSet::from(["v1".to_owned()]))]);
    let p = plan(&f);
    assert_eq!(p.errors, Vec::<String>::new());
    assert_eq!(
        p.school.secties["wi"].combinaties.schoolsoorten,
        [["Vwo", "Gymnasium"]]
    );
    assert_eq!(exam_of(&p, "vg1").groepen, ["V1", "G1"]);
}

/// Review M3.1 M1: havo and vwo have more exams of their own, so the vwo group is left out of the
/// shared one; the admin gets to know.
#[test]
fn a_group_left_out_without_scores_is_a_notice() {
    let mut f = school();
    f.years[0].groups = vec![
        group("H1", "wi", "1", HAVO, &["h1", "h2"]),
        group("V1", "wi", "1", VWO, &["v1", "v2"]),
    ];
    let ob = || json!("onderbouw");
    f.years[0].exams = vec![
        exam("own1", "wi", "1", HAVO, 101, ob()),
        exam("own2", "wi", "1", HAVO, 102, ob()),
        exam("both", "wi", "1", HV, 103, ob()),
    ];
    f.years[0].scored = BTreeMap::from([("both".to_owned(), BTreeSet::from(["h1".to_owned()]))]);
    f.rtti.clear();
    let p = plan(&f);
    assert_eq!(exam_of(&p, "both").groepen, ["H1"]);
    assert_eq!(p.notices.len(), 1, "{:#?}", p.notices);
    assert!(
        p.notices[0].contains("103") && p.notices[0].contains("niet gekoppeld aan groep V1"),
        "{:#?}",
        p.notices
    );
}

/// The havo/vwo class next to a havo class is no reason for a notice (review M3.1 M1).
#[test]
fn the_school_gives_no_notices_about_left_out_groups() {
    let p = plan(&school());
    assert!(
        !p.notices.iter().any(|n| n.contains("niet gekoppeld")),
        "{:#?}",
        p.notices
    );
}

/// M3 decision 54, review M3.1 m1.
#[test]
fn the_badge_has_the_letters_of_the_groups() {
    let mut f = school();
    f.years[0].groups.retain(|g| g["id"] != "VG4wisc2");
    let p = plan(&f);
    assert_eq!(exam_of(&p, "vg4ac").groepen, ["VG4wisa1"]);
    assert_eq!(exam_of(&p, "vg4ac").after, "VG4A01");
}

/// Review M3.1 m2: HV1 has scores for the resit of the exam of H1 only.
#[test]
fn scores_on_a_resit_count_for_its_exam() {
    let mut f = school();
    let mut resit = exam("h1r", "wi", "1", HAVO, 101, json!("onderbouw"));
    resit["parent_id"] = json!("h1");
    f.years[0].exams.push(resit);
    f.years[0].groups[1]["student_ids"] = json!(["m1", "m2", "m3"]);
    f.years[0]
        .scored
        .insert("h1r".to_owned(), BTreeSet::from(["m1".to_owned()]));
    let p = plan(&f);
    assert!(
        p.notices
            .iter()
            .any(|n| n.contains("groep HV1, maar 1 van de 3 leerlingen uit die groep heeft")),
        "{:#?}",
        p.notices
    );
}

/// Review M3.1 m3.
#[test]
fn a_vak_that_does_not_fit_names_the_group_or_exam() {
    let mut f = school();
    f.years[0]
        .groups
        .push(group("H4wisc", "wi", "4", HAVO, &[]));
    f.years[0]
        .exams
        .push(exam("hc", "wi", "4", HAVO, 404, json!("wisc")));
    let p = plan(&f);
    let c: Vec<&String> = p
        .errors
        .iter()
        .filter(|e| e.contains("wiskunde C"))
        .collect();
    assert_eq!(c.len(), 2, "{:#?}", p.errors);
    assert!(c[0].contains("2025-2026: groep H4wisc"), "{c:#?}");
    assert!(c[1].contains("2025-2026: toets \"Toets hc\""), "{c:#?}");
}

/// M3 decision 82 (review M3.1 M2): 1.2 asks for A-D in jaarlaag 4, the vmbo has none of them.
#[test]
fn wiskunde_in_vmbo_4_becomes_0153() {
    const TL: &[&str] = &["Vmbo-tl"];
    let f = Folder {
        school: json!({ "schoolsoort": ["Vmbo-tl", "Havo"] }),
        years: vec![Year {
            name: "2025-2026".into(),
            groups: vec![
                group("T4wisa1", "wi", "4", TL, &["t1"]),
                group("4bwi", "wi", "4", TL, &["t2"]),
                group("T3", "wi", "3", TL, &["t3"]),
                group("H4wisa1", "wi", "4", HAVO, &["h1"]),
            ],
            exams: vec![
                exam("t4", "wi", "4", TL, 401, json!("wisa")),
                exam("none", "wi", "4", TL, 402, Value::Null),
                exam("h4", "wi", "4", HAVO, 403, json!("wisa")),
            ],
            ..Year::default()
        }],
        rtti: vec!["wi_4.json".into()],
        ..Folder::default()
    };
    let p = plan(&f);
    assert_eq!(p.errors, Vec::<String>::new());
    let vak = &p.school.vakken["0153"];
    assert_eq!(
        (vak.codes.key(), &vak.codes.havo_vwo),
        (Some("0153"), &None)
    );
    assert_eq!(
        (&vak.jaarlagen[..], &vak.schoolsoorten[..]),
        (&["4".to_owned()][..], &["Vmbo-tl".to_owned()][..])
    );
    let vakken: Vec<Option<&str>> = p.groups.iter().map(|g| g.vak.as_deref()).collect();
    assert_eq!(
        vakken,
        [Some("0153"), Some("0153"), Some("x-wisob"), Some("1024")]
    );
    assert_eq!(exam_of(&p, "t4").vakken, ["0153"]);
    assert_eq!(exam_of(&p, "none").groepen, ["T4wisa1", "4bwi"]);
    assert_eq!(exam_of(&p, "h4").vakken, ["1024"]);
    assert_eq!(exam_of(&p, "h4").groepen, ["H4wisa1"]);
    assert!(
        p.rtti
            .contains(&("wi_4.json".to_owned(), "0153_4.json".to_owned()))
    );
}

/// Review M3.1 m4: an item keeps an owner (M3 decision 59).
#[test]
fn an_item_whose_only_vak_is_gone_keeps_its_sectie() {
    let f = Folder {
        school: json!({ "schoolsoort": ["Havo"] }),
        observaties: vec![json!({ "id": "o", "naam": "Matrix", "subjects": ["wisc"] })],
        ..Folder::default()
    };
    let p = plan(&f);
    assert_eq!(p.errors, Vec::<String>::new());
    assert_eq!(p.observaties[0].vakken, p.school.secties["wi"].vakken);
    assert!(
        p.notices
            .iter()
            .any(|n| n.contains("alle vakken van wiskunde")),
        "{:#?}",
        p.notices
    );
    // The name of the vak, not the key of 1.2.
    assert!(p.notices[0].contains("hoorde bij wiskunde C."));
    assert!(!p.notices.iter().any(|n| n.contains("wisc")));
}

#[test]
fn what_cannot_be_read_from_the_data_is_an_error() {
    let mut f = school();
    f.unreadable.push("2025-2026/exams/x.json".into());
    f.years[0].exams = vec![
        exam("novak", "wi", "4", VG, 401, Value::Null),
        exam("vreemd", "gs", "4", VG, 401, Value::Null),
    ];
    f.years[0]
        .groups
        .push(group("H4wisc", "wi", "4", HAVO, &[]));
    f.observaties
        .push(json!({ "id": "o3", "naam": "Kaart", "subjects": ["ak"] }));
    let p = plan(&f);
    for text in [
        "Niet leesbaar: 2025-2026/exams/x.json",
        "\"Toets novak\" (jaarlaag 4) heeft geen vak",
        "\"Toets vreemd\" heeft een onbekend vak",
        "wiskunde C bestaat niet op Havo",
        "Observatie \"Kaart\" heeft een onbekend vak",
    ] {
        assert!(
            p.errors.iter().any(|e| e.contains(text)),
            "{text}: {:#?}",
            p.errors
        );
    }
}

#[test]
fn observaties_opdrachten_and_rtti_files_get_vakcodes() {
    let p = plan(&school());
    assert_eq!(p.observaties[0].vakken, ["1023", "1024", "x-wisob"]);
    assert_eq!(p.observaties[1].vakken, p.school.secties["wi"].vakken);
    assert_eq!(p.opdrachten[0].vakken, ["x-wisob"]);
    let pair = |a: &str, b: &str| (a.to_owned(), b.to_owned());
    assert_eq!(
        p.rtti,
        [
            pair("wi_3.json", "x-wisob_3.json"),
            pair("wisa_4.json", "1024_4.json")
        ]
    );
    assert!(p.notices.iter().any(|n| n.contains("x_1.json")));
}

/// `ui/src/domain/rapport.ts`: a wiskunde B exam without `wisb_4.json` shows `wi_4.json`.
#[test]
fn the_bovenbouw_keeps_the_shared_rtti_texts() {
    let mut f = school();
    f.rtti = vec!["wi_4.json".into(), "wisa_4.json".into()];
    let p = plan(&f);
    let new: Vec<(&str, &str)> = p
        .rtti
        .iter()
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect();
    assert_eq!(
        new,
        [
            ("wi_4.json", "1025_4.json"),
            ("wi_4.json", "1026_4.json"),
            ("wi_4.json", "1027_4.json"),
            ("wisa_4.json", "1024_4.json"),
        ]
    );
}

#[test]
fn a_folder_of_1_3_is_refused() {
    let mut f = school();
    f.school["vakken"] = json!({});
    let p = plan(&f);
    assert_eq!(p.errors.len(), 1);
    assert!(p.exams.is_empty() && p.groups.is_empty());
}

#[test]
fn a_folder_is_read_with_its_scores_and_unreadable_files() {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    put("school.json", json!({ "naam": "S" }));
    put(
        "2025-2026/groups/g.json",
        group("g", "nat", "3", HAVO, &["1"]),
    );
    put(
        "2025-2026/exams/e.json",
        exam("e", "nat", "3", HAVO, 301, Value::Null),
    );
    put(
        "opdrachten/p/opdracht.json",
        json!({ "id": "p", "vakken": ["nat"] }),
    );
    put("templates/rtti/nat_3.json", json!({}));
    put(
        "2025-2026/scores/nat/1.json",
        json!({ "student_id": "1", "scores": { "e": { "q1": "N" }, "leeg": { "q1": null, "q2": "" } },
                "overrides": { "o": { "cijfer": 7 } }, "po": { "p": { "comment": "x" } } }),
    );
    let kapot = RelPath::parse("2025-2026/exams/kapot.json").unwrap();
    s.write_json(&kapot, &json!({}), Expect::Any).unwrap();
    std::fs::write(s.physical_path(&kapot).unwrap(), b"{oops").unwrap();

    let f = Folder::read(&s).unwrap();
    assert_eq!(f.school["naam"], "S");
    assert_eq!(f.unreadable, ["2025-2026/exams/kapot.json"]);
    assert_eq!(f.rtti, ["nat_3.json"]);
    assert_eq!(f.opdrachten.len(), 1);
    let y = &f.years[0];
    assert_eq!((y.groups.len(), y.exams.len()), (1, 1));
    let scored: Vec<&String> = y.scored.keys().collect();
    assert_eq!(scored, ["e", "o", "p"]);
}
