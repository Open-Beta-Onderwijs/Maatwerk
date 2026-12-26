// SPDX-License-Identifier: AGPL-3.0-or-later

use std::sync::{Arc, Mutex};

use serde_json::json;

use super::super::catalogue::tests::{codes, made_up};
use super::super::testdata::*;
use super::*;
use crate::app_version::required_version;
use crate::storage::{Expect, WriteObserver};

#[test]
fn names_are_read_exactly_and_written_back() {
    for id in ["1025_vwo", "x-wisob_havo", "0173_vmbo-gl"] {
        let naam = LijstNaam::parse(id).unwrap();
        assert_eq!(naam.id(), id);
        assert_eq!(
            naam.path().unwrap().as_str(),
            format!("eindtermen/{id}.json")
        );
    }
    let own = LeerlijnNaam::parse("x-wisob_vwo_eigen").unwrap();
    assert_eq!(own.programma, None);
    assert_eq!(own.id(), "x-wisob_vwo_eigen");
    let official = LeerlijnNaam::of_path(LEERLIJN).unwrap();
    assert_eq!(official.programma.as_deref(), Some("wiskunde-b-vwo"));
    for bad in [
        "eindtermen/1025_VWO.json",
        "Eindtermen/1025_vwo.json",
        "eindtermen/1025_vwo.JSON",
        "eindtermen/1025.json",
        "eindtermen/1025_vwo_x.json",
        "eindtermen/X-a_vwo.json",
        "eindtermen/a/1025_vwo.json",
        "eindtermen/1025_vmbo.json",
        "eindtermen/1025_vwo (1).json",
    ] {
        assert_eq!(LijstNaam::of_path(bad), None, "{bad}");
    }
    assert_eq!(LeerlijnNaam::of_path("leerlijn/1025_vwo.json"), None);
    assert_eq!(LeerlijnNaam::of_path("leerlijn/1025_vwo_Wis.json"), None);
}

/// Every name fits an encrypted folder, or is refused with a message: the longest own code, and
/// every programme with every soort.
#[test]
fn a_name_that_is_too_long_is_refused_with_a_message() {
    for p in &super::super::catalogue::catalogue().programmas {
        for (_, soort) in Soort::ALL {
            let naam = LeerlijnNaam::parse(&format!("1025_{soort}_{}", p.id)).unwrap();
            naam.path().unwrap();
        }
    }
    let max = crate::vakken::model::MAX_OWN_KEY;
    let fits = format!("x-{}", "a".repeat(max - 2));
    LeerlijnNaam::parse(&format!("{fits}_vmbo-gl_eigen"))
        .unwrap()
        .path()
        .unwrap();
    let naam = LeerlijnNaam::parse(&format!("x-{}_vmbo-gl_eigen", "a".repeat(60))).unwrap();
    let err = naam.path().unwrap_err().to_string();
    assert!(err.contains("te lang"), "{err}");
}

/// M5 decision 117: what this app does not know stays in the file.
#[test]
fn unknown_fields_survive() {
    let mut value = lijst_json();
    value["later"] = json!({ "a": 1 });
    value["domeinen"][0]["kleur"] = "x".into();
    value["domeinen"][0]["subdomeinen"][0]["kleur"] = "y".into();
    value["onderwerpen"][0]["uren"] = 3.into();
    value["afgehandeld"] = json!({ "wiskunde-b-vwo-086": { "nieuw": true, "door": "jan" } });
    value["_meta"] = json!({ "rev": 7 });
    let back = serde_json::to_value(Lijst::read(&value).unwrap()).unwrap();
    assert_eq!(back, value);
    let mut value = leerlijn_json();
    value["later"] = 1.into();
    value["hoofdstukken"][0]["boek"] = "x".into();
    let back = serde_json::to_value(Leerlijn::read(&value).unwrap()).unwrap();
    assert_eq!(back, value);
}

#[test]
fn problems_in_a_list_and_a_leerlijn() {
    let of = |rel: &str, base: &Value, pointer: &str, v: Value| {
        let mut value = base.clone();
        *value.pointer_mut(pointer).unwrap() = v;
        problems(rel, &value).unwrap()
    };
    let (l, p) = (lijst_json(), leerlijn_json());
    assert_eq!(problems(LIJST, &l).unwrap(), Vec::<String>::new());
    assert_eq!(problems(LEERLIJN, &p).unwrap(), Vec::<String>::new());
    assert_eq!(problems("observaties/o.json", &l), None);
    for (pointer, v, text) in [
        ("/id", json!("1025_havo"), "id in het bestand"),
        ("/vak", json!("1024"), "vak in het bestand"),
        ("/schoolsoorten", json!(["Havo"]), "schoolsoorten Havo"),
        (
            "/onderwerpen/0/id",
            json!("ow-raak"),
            "Id ow-raak staat er dubbel in",
        ),
        ("/onderwerpen/0/onder", json!("sub-weg"), "dat niet bestaat"),
        (
            "/onderwerpen/0/onder",
            json!("dom-1"),
            "dat subdomeinen heeft",
        ),
        ("/onderwerpen/0/naam", json!(3), "Onleesbare gegevens"),
    ] {
        let found = of(LIJST, &l, pointer, v);
        assert!(found.len() == 1 && found[0].contains(text), "{found:?}");
    }
    for (pointer, v, text) in [
        (
            "/programma",
            json!(null),
            "programma in het bestand is leeg",
        ),
        ("/hoofdstukken/0/id", json!("hs-1"), "dubbel"),
        (
            "/hoofdstukken/0/periodes",
            json!([]),
            "Examentraining: kies",
        ),
        (
            "/hoofdstukken/0/periodes",
            json!([1, 3]),
            "kies één periode",
        ),
        ("/hoofdstukken/0/periodes", json!([0]), "kies één periode"),
    ] {
        let found = of(LEERLIJN, &p, pointer, v);
        assert!(found.len() == 1 && found[0].contains(text), "{found:?}");
    }
    // Only what the app's own catalogue says: never a reason to refuse a save.
    let mut unknown = l.clone();
    unknown["onderwerpen"][0]["onder"] = "van-later".into();
    unknown["onderwerpen"][1]["onder"] = C.into();
    assert!(problems(LIJST, &unknown).unwrap().is_empty());
    assert_eq!(onder_onbekend(&Lijst::read(&unknown).unwrap()).len(), 2);
}

#[test]
fn a_write_may_not_add_a_problem_but_leaves_an_old_one() {
    let (_t, s) = setup();
    let mut bad = lijst_json();
    bad["onderwerpen"][0]["onder"] = "sub-weg".into();
    let err = s.write_json(&rel(LIJST), &bad, Expect::Any).unwrap_err();
    assert_eq!(err.code(), "invalid_argument");
    assert_eq!(min_version(&s), "1.3.0", "a refused write raises nothing");
    // Already on disk (another PC): the rest of the list can still be changed.
    let path = s.physical_path(&rel(LIJST)).unwrap();
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    let sealed = s.codec().seal(&rel(LIJST), bad.to_string().as_bytes());
    std::fs::write(path, sealed.unwrap()).unwrap();
    bad["onderwerpen"][1]["naam"] = "Raaklijn".into();
    put(&s, LIJST, bad);
}

#[derive(Default)]
struct Order(Mutex<Vec<String>>);

impl WriteObserver for Order {
    fn note_write(&self, rel: &RelPath, _content: &[u8]) {
        self.0.lock().unwrap().push(rel.to_string());
    }
    fn note_delete(&self, _rel: &RelPath) {}
}

/// Everything that 1.3 does not know (M5 decision 107).
fn raising() -> Vec<(&'static str, Value)> {
    let mc = json!({ "type": "mc", "opties": 4 });
    vec![
        (LIJST, lijst_json()),
        (LEERLIJN, leerlijn_json()),
        ("2026-2027/exams/mc.json", exam("mc", mc)),
        (
            "2026-2027/exams/ow.json",
            exam("ow", json!({ "onderwerpen": [C2] })),
        ),
        (
            "2026-2027/exams/elf.json",
            exam("elf", json!({ "section": "XI" })),
        ),
        (
            "opdrachten/o1/opdracht.json",
            opdracht("o1", "1025", json!([C2])),
        ),
    ]
}

#[test]
fn each_new_thing_raises_the_version_before_it_is_written() {
    for (path, value) in raising() {
        let (_t, mut s) = setup();
        let order = Arc::new(Order::default());
        s.set_observer(order.clone());
        assert_eq!(required_version(&get(&s, "school.json"), "1.3.0"), None);
        put(&s, path, value.clone());
        assert_eq!(*order.0.lock().unwrap(), ["school.json", path]);
        assert_eq!(min_version(&s), "1.5.0", "{path}");
        // A 1.3 app is read-only from here on; this one is not.
        let school = get(&s, "school.json");
        assert_eq!(required_version(&school, "1.3.0").as_deref(), Some("1.5.0"));
        assert_eq!(required_version(&school, "1.5.0"), None);
        // Once: the next write leaves school.json alone.
        let mut again = value;
        again["later"] = 1.into();
        put(&s, path, again);
        assert_eq!(*order.0.lock().unwrap(), ["school.json", path, path]);
    }
}

/// The app stops between the raise and the file: the folder has a higher version and is
/// otherwise as it was, and the write can simply be done again.
#[test]
fn a_write_that_stops_after_the_raise_leaves_a_sound_folder() {
    for (path, value) in raising() {
        let (t, s) = setup();
        let before = get(&s, "school.json");
        crate::rubrics::guard_write(&s, &rel(path), &value, Expect::Any).unwrap();
        assert_eq!(s.read_json(&rel(path)).unwrap(), None);
        let mut after = get(&s, "school.json");
        assert_eq!(after["minAppVersion"], "1.5.0");
        after["minAppVersion"] = before["minAppVersion"].clone();
        after["_meta"] = before["_meta"].clone();
        assert_eq!(after, before);
        let report = crate::validate::validate(&t.path().join("data")).unwrap();
        assert_eq!(report.errors(), 0, "{:?}", report.issues);
        put(&s, path, value);
        assert_eq!(min_version(&s), "1.5.0");
    }
}

#[test]
fn a_write_that_loses_to_a_colleague_raises_nothing() {
    let (_t, s) = setup();
    let r = s.write_json(&rel(LIJST), &lijst_json(), Expect::Hash("ander"));
    assert_eq!(r.unwrap_err().code(), "conflict");
    assert_eq!(min_version(&s), "1.3.0");
}

/// Review M5.4 m4.
#[test]
fn an_onderwerp_is_not_under_an_onderwerp() {
    let (_t, s) = setup();
    for onder in ["ow-raak", "ow-ketting"] {
        let mut l = lijst_json();
        l["onderwerpen"][1]["onder"] = onder.into();
        let err = s.write_json(&rel(LIJST), &l, Expect::Any).unwrap_err();
        assert_eq!(err.code(), "invalid_argument", "{onder}");
    }
}

/// Review M5.4 M1: the raise cannot be undone, so every refusal comes before it.
#[test]
fn a_save_that_is_refused_raises_nothing() {
    let (_t, s) = setup();
    let path = "2026-2027/exams/e1.json";
    let mut e = exam("e1", json!({}));
    let mut second = e["questions"][0].clone();
    second["id"] = "q2".into();
    e["questions"].as_array_mut().unwrap().push(second);
    put(&s, path, e.clone());
    put(
        &s,
        "2026-2027/scores/wi/101.json",
        json!({ "student_id": "101", "scores": { "e1": { "q1": 1, "q2": 1 } } }),
    );
    let mut new = e;
    new["questions"].as_array_mut().unwrap().pop();
    new["questions"][0]["onderwerpen"] = json!([C2]);
    let err = s.write_json(&rel(path), &new, Expect::Any).unwrap_err();
    assert_eq!(err.code(), "edit_locked");
    assert_eq!(min_version(&s), "1.3.0");
    // An encrypted file that does not open is read-only until it is restored.
    let path = "opdrachten/o1/opdracht.json";
    put(&s, path, opdracht("o1", "1025", json!([])));
    let physical = s.physical_path(&rel(path)).unwrap();
    let mut bytes = std::fs::read(&physical).unwrap();
    bytes[40] ^= 1;
    std::fs::write(&physical, bytes).unwrap();
    let new = opdracht("o1", "1025", json!([C2]));
    let err = s.write_json(&rel(path), &new, Expect::Any).unwrap_err();
    assert_eq!(err.code(), "tampered");
    assert_eq!(min_version(&s), "1.3.0");
}

/// M5.8: a link is written as it is, whatever the lists say (they may still be syncing), also after
/// scores; the attempts of an exam have their own.
#[test]
fn a_link_never_refuses_a_save() {
    let (_t, s) = setup();
    let path = "2026-2027/exams/e1.json";
    put(&s, path, exam("e1", json!({})));
    let mut poging = exam("e2", json!({}));
    poging["parent_id"] = "e1".into();
    poging["attempt"] = 2.into();
    put(&s, "2026-2027/exams/e2.json", poging.clone());
    put(
        &s,
        "2026-2027/scores/wi/101.json",
        json!({ "student_id": "101", "scores": { "e1": { "q1": 1 }, "e2": { "q1": 2 } } }),
    );
    // No list at all, an id of another vak, one that nobody knows.
    let links = json!(["ow-weg", C2, "ow-van-nat"]);
    let mut e = get(&s, path);
    e["questions"][0]["onderwerpen"] = links.clone();
    put(&s, path, e.clone());
    assert_eq!(get(&s, path)["questions"][0]["onderwerpen"], links);
    // The family at once, with other links in the attempt.
    poging["questions"][0]["onderwerpen"] = json!(["ow-anders"]);
    let now = std::time::SystemTime::now();
    let family = [poging, get(&s, path)];
    crate::locks::save_exam_family(&s, "2026-2027", &family, None, now).unwrap();
    let of = |id: &str| {
        get(&s, &format!("2026-2027/exams/{id}.json"))["questions"][0]["onderwerpen"].clone()
    };
    assert_eq!((of("e1"), of("e2")), (links, json!(["ow-anders"])));
    // Taking the last one away.
    let mut e = get(&s, path);
    e["questions"][0]
        .as_object_mut()
        .unwrap()
        .remove("onderwerpen");
    put(&s, path, e);
    assert!(get(&s, path)["questions"][0].get("onderwerpen").is_none());
}

/// With 1.5 on a folder of 1.3: reading and saving what 1.3 also has writes only that.
#[test]
fn an_ordinary_save_writes_nothing_new_and_raises_nothing() {
    let (_t, mut s) = setup();
    let order = Arc::new(Order::default());
    s.set_observer(order.clone());
    let before = get(&s, "school.json");
    let mut plain = vec![
        ("2026-2027/exams/a.json", exam("a", json!({}))),
        // Not an eleventh opgave: the tenth, and opgave V of an exam with letters.
        (
            "2026-2027/exams/b.json",
            exam("b", json!({ "section": "X" })),
        ),
        (
            "2026-2027/exams/c.json",
            exam("c", json!({ "onderwerpen": [], "type": null })),
        ),
        (
            "opdrachten/o1/opdracht.json",
            opdracht("o1", "1025", json!([])),
        ),
    ];
    for (mode, section) in [("alpha", "10"), ("alpha2", "J"), ("seq", "I")] {
        let mut e = exam("d", json!({ "section": section }));
        e["structureMode"] = mode.into();
        plain.push(("2026-2027/exams/d.json", e));
    }
    let paths: Vec<&str> = plain.iter().map(|(p, _)| *p).collect();
    for (path, value) in &plain {
        put(&s, path, value.clone());
        assert_eq!(&get(&s, path)["questions"], &value["questions"]);
    }
    assert_eq!(*order.0.lock().unwrap(), paths);
    assert_eq!(get(&s, "school.json"), before);
    // The two settings of 1.5 do not raise either: 1.3 keeps them.
    let mut school = before;
    school["secties"]["wi"]["onderwerpTelling"] = "vol".into();
    for periodes in [4, 2, 1] {
        school["periodes"] = periodes.into();
        put(&s, "school.json", school.clone());
        assert_eq!(min_version(&s), "1.3.0");
    }
}

#[test]
fn the_eleventh_opgave_in_every_numbering() {
    for (mode, ten, eleven) in [
        (Some("roman"), "X", "XI"),
        (None, "X", "XX"),
        (Some("alpha"), "10", "11"),
        (Some("alpha2"), "J", "K"),
    ] {
        assert!(!above_ten(ten, mode), "{mode:?} {ten}");
        assert!(above_ten(eleven, mode), "{mode:?} {eleven}");
    }
    assert!(!above_ten("", Some("seq")));
}

#[test]
fn gl_and_tl_share_a_list_while_their_programme_is_the_same() {
    let (_t, s) = setup();
    let of = |c: &Catalogue, code: &str, soort: &str| {
        let codes = codes("", code);
        soort_van(&s, c, "0173", &codes, soort, "2026-2027")
            .unwrap()
            .map(|(k, soorten)| (k.key(), soorten.join("+")))
    };
    let c = made_up();
    let shared = Some(("vmbo-gl", "Vmbo-gl+Vmbo-tl".to_owned()));
    // No programme at all.
    assert_eq!(of(&c, "9999", "Vmbo-gl"), shared);
    assert_eq!(of(&c, "9999", "Vmbo-tl"), shared);
    // They differ in one eindterm.
    let only = |s: &str, k| Some((k, s.to_owned()));
    assert_eq!(of(&c, "9002", "Vmbo-gl"), only("Vmbo-gl", "vmbo-gl"));
    assert_eq!(of(&c, "9002", "Vmbo-tl"), only("Vmbo-tl", "vmbo-tl"));
    assert_eq!(of(&c, "9999", "Gymnasium"), only("Vwo+Gymnasium", "vwo"));
    assert_eq!(of(&c, "9999", "Vmbo-kb"), only("Vmbo-kb", "vmbo-kb"));
    assert_eq!(of(&c, "9999", "Mavo"), None);
    // A shared list goes on when the programmes become different, until it is split.
    let list =
        |id: &str, soorten: Value| json!({ "id": id, "vak": "0173", "schoolsoorten": soorten });
    let both = json!(["Vmbo-gl", "Vmbo-tl"]);
    put(
        &s,
        "eindtermen/0173_vmbo-gl.json",
        list("0173_vmbo-gl", both),
    );
    assert_eq!(of(&c, "9002", "Vmbo-tl"), shared);
    // Halfway a split both name tl: that of tl counts.
    put(
        &s,
        "eindtermen/0173_vmbo-tl.json",
        list("0173_vmbo-tl", json!(["Vmbo-tl"])),
    );
    assert_eq!(of(&c, "9999", "Vmbo-tl"), only("Vmbo-tl", "vmbo-tl"));
    assert_eq!(of(&c, "9999", "Vmbo-gl"), only("Vmbo-gl", "vmbo-gl"));
}

#[test]
fn ids_are_new_each_time() {
    let ids: BTreeSet<String> = (0..200).map(|_| new_id("ow").unwrap()).collect();
    assert_eq!(ids.len(), 200);
    let id = ids.first().unwrap();
    let parts: Vec<&str> = id.split('-').collect();
    assert_eq!(
        (parts.len(), parts[0], parts[2].len()),
        (3, "ow", 6),
        "{id}"
    );
}

/// M5 decision 117: encryption and snapshots take the new folders without a change.
#[test]
fn the_new_files_are_sealed_and_in_every_snapshot() {
    let (_t, s) = setup();
    for (path, value) in [(LIJST, lijst_json()), (LEERLIJN, leerlijn_json())] {
        put(&s, path, value);
        let physical = s.physical_path(&rel(path)).unwrap();
        assert!(
            !physical.ends_with(path),
            "the name is sealed: {physical:?}"
        );
        let bytes = std::fs::read(physical).unwrap();
        let shows = |text: &str| bytes.windows(text.len()).any(|w| w == text.as_bytes());
        assert!(!shows("Kettingregel") && !shows("1025"));
    }
    let now = time::macros::datetime!(2026-12-25 08:15 UTC);
    crate::snapshots::run_if_due(&s, now, "PC-1", &|_| true).unwrap();
    for path in [LIJST, LEERLIJN] {
        let found = crate::snapshots::find_intact_copy(&s, &rel(path)).unwrap();
        assert!(found.is_some(), "{path}");
    }
}
