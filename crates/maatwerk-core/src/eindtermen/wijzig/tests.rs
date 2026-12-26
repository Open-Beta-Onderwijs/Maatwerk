// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;

use super::super::testdata::*;
use super::*;
use super::{leerlijn, lijst};

fn vraag(vak: &str, schoolsoort: &str) -> Vraag {
    Vraag {
        vak: vak.into(),
        schoolsoort: schoolsoort.into(),
        schooljaar: "2026-2027".into(),
    }
}

fn doe(
    s: &Storage,
    who: Option<&Session>,
    v: &Vraag,
    a: Actie,
) -> Result<(LijstStand, Option<Verwijderd>)> {
    wijzig(s, who, v, &a, SystemTime::now())
}

fn laad_actie(ids: &[&str]) -> Actie {
    Actie::Laad {
        programma: "wiskunde-b-vwo".into(),
        gekozen: ids.iter().map(|s| (*s).to_owned()).collect(),
    }
}

fn access(s: &Storage, who: &Session) -> Access {
    Access::of(s, Some(who)).unwrap()
}

#[test]
fn the_catalogue_of_a_vak_by_its_codes_and_cohorts() {
    let (_t, s) = setup();
    let c = catalogus(&s, &vraag("1025", "Gymnasium")).unwrap();
    assert_eq!(c.programmas.len(), 1);
    let p = &c.programmas[0];
    assert_eq!(
        (p.id, p.jaarlagen.join(",")),
        ("wiskunde-b-vwo", "4,5,6".into())
    );
    assert_eq!(p.suggesties.len(), 86);
    assert!(p.domeinen.iter().any(|d| d.id == C));
    assert!(!c.vermelding.is_empty());
    // An own vak has no programme, a vak that is not there an error.
    assert!(
        catalogus(&s, &vraag("x-wisob", "Vwo"))
            .unwrap()
            .programmas
            .is_empty()
    );
    assert!(catalogus(&s, &vraag("9999", "Vwo")).is_err());
    assert!(catalogus(&s, &vraag("1025", "Mavo")).is_err());
}

/// Opening the screens on a folder of 1.3 writes nothing.
#[test]
fn reading_an_empty_school_writes_nothing() {
    let (_t, s) = setup();
    let w = bestuur();
    let v = vraag("1025", "Vwo");
    let stand = lijst(&s, &access(&s, &w), &v).unwrap();
    assert_eq!(
        (stand.id.as_str(), stand.data, stand.hash),
        ("1025_vwo", None, None)
    );
    assert!(stand.meldingen.is_empty());
    let plan = leerlijn(&s, &access(&s, &w), &v, Some("wiskunde-b-vwo".into())).unwrap();
    assert_eq!(
        (plan.id.as_str(), plan.data),
        ("1025_vwo_wiskunde-b-vwo", None)
    );
    assert!(plan.niet_ingepland.contains(&C2.to_owned()));
    gebruik_van(&s, &access(&s, &w), &v).unwrap();
    assert!(s.read_json(&rel(LIJST)).unwrap().is_none());
    assert_eq!(min_version(&s), "1.3.0");
}

#[test]
fn only_the_bestuur_of_the_sectie_and_the_admin_change_a_list() {
    let (_t, s) = setup();
    let v = vraag("1025", "Vwo");
    let one = || laad_actie(&["wiskunde-b-vwo-044"]);
    for (user, role, code) in [
        ("gebr-d", "docent:wi", "forbidden"),
        ("gebr-n", "bestuur:nat", "forbidden"),
        ("gebr-d", "bestuur:wi", "forbidden"),
        ("gast-wi", "gast:wi", "read_only"),
    ] {
        let err = doe(&s, Some(&session(user, role)), &v, one()).unwrap_err();
        assert_eq!(err.code(), code, "{role}");
    }
    assert_eq!(doe(&s, None, &v, one()).unwrap_err().code(), "forbidden");
    // Whether a vak exists is not told either (review M5.4 n1).
    let weg = vraag("9999", "Vwo");
    let n = session("gebr-n", "bestuur:nat");
    for who in [None, Some(&n)] {
        assert_eq!(doe(&s, who, &weg, one()).unwrap_err().code(), "forbidden");
    }
    assert_eq!(min_version(&s), "1.3.0");
    let (stand, _) = doe(&s, Some(&bestuur()), &v, one()).unwrap();
    let data = stand.data.unwrap();
    assert_eq!(data["onderwerpen"][0]["bron"], "wiskunde-b-vwo-044");
    assert_eq!(data["_meta"]["updatedBy"], "gebr-w");
    assert_eq!(data["afgehandeld"].as_object().unwrap().len(), 85);
    assert_eq!(min_version(&s), "1.5.0");
    doe(&s, Some(&session("admin", "beheer")), &v, one()).unwrap();
}

#[test]
fn who_reads_a_list() {
    let (_t, s) = setup();
    let v = vraag("1025", "Vwo");
    for (user, role, ok) in [
        ("gebr-d", "docent:wi", true),
        ("gast-wi", "gast:wi", true),
        ("gebr-w", "bestuur:wi", true),
        ("admin", "beheer", true),
        ("gebr-n", "bestuur:nat", false),
    ] {
        let a = access(&s, &session(user, role));
        assert_eq!(lijst(&s, &a, &v).is_ok(), ok, "{role}");
        assert_eq!(leerlijn(&s, &a, &v, None).is_ok(), ok, "{role}");
        assert_eq!(gebruik_van(&s, &a, &v).is_ok(), ok, "{role}");
    }
    let nobody = Access::of(&s, None).unwrap();
    assert!(lijst(&s, &nobody, &v).is_err());
}

#[test]
fn an_unknown_suggestion_or_programme_is_refused() {
    let (_t, s) = setup();
    let v = vraag("1025", "Vwo");
    assert!(
        doe(
            &s,
            Some(&bestuur()),
            &v,
            laad_actie(&["wiskunde-b-vwo-999"])
        )
        .is_err()
    );
    let other = Actie::Laad {
        programma: "natuurkunde-vwo".into(),
        gekozen: vec![],
    };
    assert!(doe(&s, Some(&bestuur()), &v, other).is_err());
    assert!(leerlijn(&s, &access(&s, &bestuur()), &v, Some("../x".into())).is_err());
}

#[test]
fn copying_between_the_lists_of_the_sectie() {
    let (_t, s) = setup();
    put(&s, LIJST, lijst_json());
    let to = vraag("1025", "Havo");
    let copy = |vak: &str, soort: &str, onder: Option<&str>| Actie::Kopieer {
        vak: vak.into(),
        schoolsoort: soort.into(),
        wat: vec![TeKopieren {
            id: "ow-ketting".into(),
            onder: onder.map(str::to_owned),
        }],
    };
    let havo = catalogus(&s, &to).unwrap().programmas[0].domeinen[1].subdomeinen[0].id;
    let w = bestuur();
    // The place of vwo does not exist in havo; that of havo does.
    assert!(doe(&s, Some(&w), &to, copy("1025", "Vwo", Some(C2))).is_err());
    let (stand, _) = doe(&s, Some(&w), &to, copy("1025", "Vwo", Some(havo))).unwrap();
    let o = &stand.data.unwrap()["onderwerpen"][0];
    assert_eq!(
        (&o["herkomst"], &o["onder"]),
        (&json!("ow-ketting"), &json!(havo))
    );
    // From itself, from an empty list, from a vak of another sectie.
    assert!(doe(&s, Some(&w), &to, copy("1025", "Havo", None)).is_err());
    assert!(doe(&s, Some(&w), &to, copy("1027", "Vwo", None)).is_err());
    let err = doe(&s, Some(&w), &to, copy("1023", "Vwo", None)).unwrap_err();
    assert_eq!(err.code(), "forbidden");
}

#[test]
fn removing_says_what_happened() {
    let (_t, s) = setup();
    put(&s, LIJST, lijst_json());
    let e = exam("e1", json!({ "onderwerpen": ["ow-raak"] }));
    put(&s, "2025-2026/exams/e1.json", e);
    let v = vraag("1025", "Vwo");
    let weg = |id: &str| doe(&s, Some(&bestuur()), &v, Actie::Verwijder { id: id.into() });
    assert_eq!(weg("ow-raak").unwrap().1, Some(Verwijderd::Archief));
    assert_eq!(weg("ow-ketting").unwrap().1, Some(Verwijderd::Weg));
    assert!(
        weg("ow-ketting")
            .unwrap_err()
            .to_string()
            .contains("collega")
    );
    assert_eq!(get(&s, LIJST)["onderwerpen"].as_array().unwrap().len(), 2);
}

/// M5 decision 119: not "Nieuw" again, but it can be loaded by hand.
#[test]
fn a_deleted_suggestion_stays_away_until_it_is_loaded_again() {
    let (_t, s) = setup();
    put(&s, LIJST, lijst_json());
    let v = vraag("1025", "Vwo");
    let bron = "wiskunde-b-vwo-044";
    let id = "ow-ketting".into();
    let w = bestuur();
    let nieuw = |stand: &LijstStand| {
        let badge = Melding::Nieuw { id: bron.into() };
        stand.meldingen.contains(&badge)
    };
    // Another suggestion of the programme is in the list, so there are badges at all.
    doe(&s, Some(&w), &v, laad_actie(&["wiskunde-b-vwo-001"])).unwrap();
    let (stand, removed) = doe(&s, Some(&w), &v, Actie::Verwijder { id }).unwrap();
    assert_eq!((removed, nieuw(&stand)), (Some(Verwijderd::Weg), false));
    let (stand, _) = doe(&s, Some(&w), &v, laad_actie(&[bron])).unwrap();
    let data = stand.data.unwrap();
    let list = data["onderwerpen"].as_array().unwrap();
    assert_eq!(list.iter().filter(|o| o["bron"] == bron).count(), 1);
    assert!(data["afgehandeld"].get(bron).is_none());
}

/// The unknown fields of a later version survive a change by this one.
#[test]
fn a_change_keeps_unknown_fields() {
    let (_t, s) = setup();
    let mut l = lijst_json();
    l["later"] = json!([1, 2]);
    l["onderwerpen"][1]["uren"] = 3.into();
    put(&s, LIJST, l);
    doe(
        &s,
        Some(&bestuur()),
        &vraag("1025", "Vwo"),
        Actie::Verwijder { id: "sub-2".into() },
    )
    .unwrap();
    let back = get(&s, LIJST);
    assert_eq!(
        (&back["later"], &back["onderwerpen"][1]["uren"]),
        (&json!([1, 2]), &json!(3))
    );
}

const GL: &str = "eindtermen/0173_vmbo-gl.json";
const TL: &str = "eindtermen/0173_vmbo-tl.json";

fn shared(s: &Storage) {
    put(
        s,
        GL,
        json!({ "id": "0173_vmbo-gl", "vak": "0173", "schoolsoorten": ["Vmbo-gl", "Vmbo-tl"],
                "domeinen": [{ "id": "dom-v", "naam": "Vaardig" }],
                "onderwerpen": [{ "id": "ow-v", "onder": "dom-v", "naam": "Meten" }] }),
    );
    put(
        s,
        "leerlijn/0173_vmbo-gl_eigen.json",
        json!({ "id": "0173_vmbo-gl_eigen", "vak": "0173", "programma": null,
                "schoolsoorten": ["Vmbo-gl", "Vmbo-tl"], "hoofdstukken": [
                { "id": "hs-v", "jaarlaag": "3", "periodes": [1], "items": ["ow-v"] }] }),
    );
}

#[test]
fn splitting_gives_tl_its_own_list_and_leerlijn() {
    let (_t, s) = setup();
    shared(&s);
    let n = session("gebr-n", "bestuur:nat");
    let v = vraag("0173", "Vmbo-tl");
    assert_eq!(lijst(&s, &access(&s, &n), &v).unwrap().id, "0173_vmbo-gl");
    let (stand, _) = doe(&s, Some(&n), &v, Actie::Splits).unwrap();
    assert_eq!(stand.id, "0173_vmbo-tl");
    for (path, soort) in [
        (GL, "Vmbo-gl"),
        (TL, "Vmbo-tl"),
        ("leerlijn/0173_vmbo-gl_eigen.json", "Vmbo-gl"),
        ("leerlijn/0173_vmbo-tl_eigen.json", "Vmbo-tl"),
    ] {
        assert_eq!(get(&s, path)["schoolsoorten"], json!([soort]), "{path}");
    }
    let item = &get(&s, "leerlijn/0173_vmbo-tl_eigen.json")["hoofdstukken"][0]["items"][0];
    assert_eq!(item, &get(&s, TL)["onderwerpen"][0]["id"]);
    assert_eq!(get(&s, GL)["onderwerpen"][0]["id"], "ow-v");
    assert!(doe(&s, Some(&n), &v, Actie::Splits).is_err(), "once");
}

/// Review M5.4 m7: a plan of whole subdomeinen needs no onderwerpen, so there may be no list yet.
#[test]
fn a_shared_leerlijn_without_a_list_stays_shared_until_it_is_split() {
    let (_t, s) = setup();
    let path = "leerlijn/0173_vmbo-gl_eigen.json";
    let both = json!(["Vmbo-gl", "Vmbo-tl"]);
    put(
        &s,
        path,
        json!({ "id": "0173_vmbo-gl_eigen", "vak": "0173", "programma": null, "schoolsoorten": both,
                "hoofdstukken": [{ "id": "hs-v", "jaarlaag": "3", "periodes": [1], "items": [C1] }] }),
    );
    // A catalogue that gives gl and tl different programmes.
    let c = super::super::catalogue::tests::made_up();
    let codes = super::super::catalogue::tests::codes("", "9002");
    let of = || {
        soort_van(&s, &c, "0173", &codes, "Vmbo-tl", "2026-2027")
            .unwrap()
            .unwrap()
            .0
    };
    assert_eq!(of(), Soort::VmboGl);
    let n = session("gebr-n", "bestuur:nat");
    let (stand, _) = doe(&s, Some(&n), &vraag("0173", "Vmbo-tl"), Actie::Splits).unwrap();
    assert_eq!(stand.id, "0173_vmbo-tl");
    assert_eq!(of(), Soort::VmboTl);
    assert_eq!(get(&s, path)["schoolsoorten"], json!(["Vmbo-gl"]));
    assert_eq!(get(&s, GL)["id"], "0173_vmbo-gl");
    let tl = get(&s, "leerlijn/0173_vmbo-tl_eigen.json");
    assert_eq!(tl["hoofdstukken"][0]["items"], json!([C1]));
}

/// Stopped after the list of tl: splitting again finishes it and keeps what is there.
#[test]
fn a_split_that_stopped_halfway_is_finished() {
    let (_t, s) = setup();
    shared(&s);
    let gl = Lijst::read(&get(&s, GL)).unwrap();
    let tl = splits_lijst(&gl, "0173_vmbo-tl".into()).unwrap();
    put(&s, TL, serde_json::to_value(&tl).unwrap());
    let n = session("gebr-n", "bestuur:nat");
    doe(&s, Some(&n), &vraag("0173", "Vmbo-gl"), Actie::Splits).unwrap();
    assert_eq!(get(&s, TL)["onderwerpen"][0]["id"], tl.onderwerpen[0].id);
    assert_eq!(get(&s, GL)["schoolsoorten"], json!(["Vmbo-gl"]));
    let item = &get(&s, "leerlijn/0173_vmbo-tl_eigen.json")["hoofdstukken"][0]["items"][0];
    assert_eq!(item, &json!(tl.onderwerpen[0].id));
}

/// Review M5.4 M2: exams and opdrachten of before the split name the ids of gl.
#[test]
fn after_a_split_the_earlier_links_count_for_tl_too() {
    let (_t, s) = setup();
    shared(&s);
    let mut e = exam("e1", json!({ "onderwerpen": ["ow-v"] }));
    (e["subject"], e["vakken"]) = (json!("nat"), json!(["0173"]));
    put(&s, "2025-2026/exams/e1.json", e.clone());
    let n = session("gebr-n", "bestuur:nat");
    let v = vraag("0173", "Vmbo-tl");
    doe(&s, Some(&n), &v, Actie::Splits).unwrap();
    let id = get(&s, TL)["onderwerpen"][0]["id"].clone();
    let id = id.as_str().unwrap();
    // A question for both names both ids: it is one question.
    e["id"] = "e2".into();
    e["questions"][0]["onderwerpen"] = json!(["ow-v", id]);
    put(&s, "2026-2027/exams/e2.json", e);
    let used = gebruik_van(&s, &access(&s, &n), &v).unwrap();
    let g = &used.per_id[id];
    assert_eq!((g.toetsen, g.vragen, g.leerlijn.len()), (2, 2, 1));
    let plekken = plekken_van(&s, &access(&s, &n), &v, id).unwrap();
    assert_eq!(plekken.toetsen.len(), 2);
    let gl = gebruik_van(&s, &access(&s, &n), &vraag("0173", "Vmbo-gl")).unwrap();
    assert_eq!(gl.per_id["ow-v"].toetsen, 2);
    // Neither a write nor a removal takes it away.
    let mut without = get(&s, TL);
    without["onderwerpen"] = json!([]);
    let err = s
        .write_json(&rel(TL), &without, crate::storage::Expect::Any)
        .unwrap_err();
    assert_eq!(err.code(), "edit_locked");
    let weg = Actie::Verwijder { id: id.into() };
    assert_eq!(
        doe(&s, Some(&n), &v, weg).unwrap().1,
        Some(Verwijderd::Archief)
    );
}

/// M5 decision 141: names of what the reader may open, of the rest only how many.
#[test]
fn the_names_of_what_uses_an_onderwerp_follow_the_rights() {
    let (_t, s) = setup();
    put(&s, LIJST, lijst_json());
    let mut e = exam("e1", json!({ "onderwerpen": ["ow-raak"] }));
    let mut second = e["questions"][0].clone();
    second["id"] = "q2".into();
    second["onderwerpen"] = json!(["ow-merk"]);
    e["questions"].as_array_mut().unwrap().push(second);
    put(&s, "2025-2026/exams/e1.json", e);
    let mut other = exam("geheim", json!({ "onderwerpen": ["ow-raak"] }));
    (other["subject"], other["vakken"]) = (json!("nat"), json!(["1023"]));
    put(&s, "2026-2027/exams/geheim.json", other);
    let mut o = opdracht("o1", "1025", json!(["ow-raak"]));
    o["versie"] = "A".into();
    put(&s, "opdrachten/o1/opdracht.json", o);
    put(
        &s,
        "opdrachten/o2/opdracht.json",
        opdracht("o2", "1023", json!(["ow-raak"])),
    );
    // What does not open is neither named nor counted: nobody knows what it links (review M5.8 n4).
    for kapot in [
        "2025-2026/exams/kapot.json",
        "opdrachten/kapot/opdracht.json",
    ] {
        put(&s, kapot, json!({}));
        let path = s.physical_path(&rel(kapot)).unwrap();
        std::fs::write(path, br#"{ "onderwerpen": ["ow-raak"], "questions""#).unwrap();
    }
    let v = vraag("1025", "Vwo");
    let of = |user: &str, role: &str| {
        let a = access(&s, &session(user, role));
        plekken_van(&s, &a, &v, "ow-raak").unwrap()
    };
    let names = |p: &Plekken| {
        let toetsen = p.toetsen.iter().map(|t| t.toets["title"].clone());
        let opdrachten = p.opdrachten.iter().map(|o| o["naam"].clone());
        (toetsen.collect::<Value>(), opdrachten.collect::<Value>())
    };

    // A docent opens every opdracht (rights.md), and the toetsen of the own sectie.
    let docent = of("gebr-d", "docent:wi");
    assert_eq!(names(&docent), (json!(["e1"]), json!(["o1", "o2"])));
    assert_eq!((docent.dichte_toetsen, docent.dichte_opdrachten), (1, 0));
    assert_eq!(docent.toetsen[0].schooljaar, "2025-2026");
    assert_eq!(docent.toetsen[0].vragen, ["q1"]);
    // Nothing of the file but what the names need.
    assert_eq!(
        docent.toetsen[0].toets,
        json!({ "id": "e1", "title": "e1", "structureMode": "roman",
                "questions": [{ "id": "q1", "section": "I", "number": 1 },
                              { "id": "q2", "section": "I", "number": 1 }] })
    );
    assert_eq!(
        docent.opdrachten[0],
        json!({ "id": "o1", "naam": "o1", "versie": "A" })
    );

    let gast = of("gast-wi", "gast:wi");
    assert_eq!(names(&gast), (json!(["e1"]), json!(["o1"])));
    assert_eq!((gast.dichte_toetsen, gast.dichte_opdrachten), (1, 1));

    let admin = of("admin", "beheer");
    assert_eq!(
        names(&admin),
        (json!(["geheim", "e1"]), json!(["o1", "o2"]))
    );
    assert_eq!((admin.dichte_toetsen, admin.dichte_opdrachten), (0, 0));

    // The list itself stays with its sectie, and only what is in it can be asked.
    let nat = access(&s, &session("gebr-n", "bestuur:nat"));
    let err = plekken_van(&s, &nat, &v, "ow-raak").unwrap_err();
    assert_eq!(err.code(), "forbidden");
    let wi = access(&s, &bestuur());
    assert!(plekken_van(&s, &wi, &v, "ow-elders").is_err());
}

/// Only what is used has an entry (review M5.4 n5).
#[test]
fn an_item_in_the_plan_of_another_list_only_is_not_used_here() {
    let (_t, s) = setup();
    let mut plan = leerlijn_json();
    plan["id"] = "1025_havo_x".into();
    plan["schoolsoorten"] = json!(["Havo"]);
    plan["programma"] = "x".into();
    put(&s, "leerlijn/1025_havo_x.json", plan);
    let used = gebruik_van(&s, &access(&s, &bestuur()), &vraag("1025", "Vwo")).unwrap();
    assert!(used.per_id.is_empty(), "{used:?}");
}

#[test]
fn names_for_another_sectie_and_nothing_else() {
    let (_t, s) = setup();
    put(&s, LIJST, lijst_json());
    let mut o = opdracht("samen", "1025", json!(["ow-raak", "ow-weg", C2]));
    o["vakken"] = json!(["1025", "1023"]);
    put(&s, "opdrachten/samen/opdracht.json", o);
    put(
        &s,
        "opdrachten/wi/opdracht.json",
        opdracht("wi", "1025", json!(["ow-raak"])),
    );
    let n = access(&s, &session("gebr-n", "docent:nat"));
    let ids = |list: &[&str]| list.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    // An opdracht of both secties: its names, although the list itself stays closed.
    let got = namen(&s, &n, &ids(&["samen", "weg"])).unwrap();
    assert_eq!(got.len(), 1);
    let names: Vec<_> = got[0].onderwerpen.iter().map(|o| o.naam.as_str()).collect();
    assert_eq!((names[0], names.len()), ("Raaklijnen", 2));
    assert!(lijst(&s, &n, &vraag("1025", "Vwo")).is_err());
    let nobody = Access::of(&s, None).unwrap();
    assert!(namen(&s, &nobody, &ids(&["samen"])).is_err());
    assert!(namen(&s, &n, &ids(&["../x"])).is_err());
    // One that may not be opened or does not open is left out, as one that is gone; the others
    // keep their names (review M5.4 m5).
    let path = "opdrachten/kapot/opdracht.json";
    put(&s, path, opdracht("kapot", "1025", json!(["ow-raak"])));
    std::fs::write(s.physical_path(&rel(path)).unwrap(), b"half").unwrap();
    let gast = access(&s, &session("gast-wi", "gast:wi"));
    let mut bio = opdracht("bio", "1027", json!(["ow-raak"]));
    bio["vakken"] = json!(["1023"]);
    put(&s, "opdrachten/bio/opdracht.json", bio);
    let got = namen(&s, &gast, &ids(&["kapot", "bio", "wi"])).unwrap();
    let got: Vec<_> = got.iter().map(|o| o.opdracht.as_str()).collect();
    assert_eq!(got, ["wi"]);
}

/// New ids as `$ow-1`, `$dom-1`, … in the order they appear in the lists and leerlijnen.
#[derive(Default)]
struct NewIds(Vec<(String, String)>);

impl NewIds {
    fn learn(&mut self, data: &Value) {
        let mut found = Vec::new();
        let items = |v: &Value, key: &str| v[key].as_array().cloned().unwrap_or_default();
        for d in items(data, "domeinen") {
            found.push(d["id"].clone());
            found.extend(items(&d, "subdomeinen").iter().map(|s| s["id"].clone()));
        }
        for key in ["onderwerpen", "hoofdstukken"] {
            found.extend(items(data, key).iter().map(|o| o["id"].clone()));
        }
        for id in found.iter().filter_map(Value::as_str) {
            let parts: Vec<&str> = id.split('-').collect();
            let [prefix, time, random] = parts[..] else {
                continue;
            };
            if time.len() != 8 || random.len() != 6 || self.0.iter().any(|(real, _)| real == id) {
                continue;
            }
            let start = format!("${prefix}-");
            let n = self.0.iter().filter(|(_, n)| n.starts_with(&start)).count() + 1;
            self.0.push((id.to_owned(), format!("{start}{n}")));
        }
    }

    fn hide(&self, v: &Value) -> Value {
        let text = self
            .0
            .iter()
            .fold(v.to_string(), |t, (real, name)| t.replace(real, name));
        serde_json::from_str(&text).unwrap()
    }

    fn fill(&self, v: &Value) -> Value {
        let text = self.0.iter().fold(v.to_string(), |t, (real, name)| {
            t.replace(&format!("\"{name}\""), &format!("\"{real}\""))
        });
        serde_json::from_str(&text).unwrap()
    }
}

/// Without what differs per run; of the catalogue only which items there are.
fn plain(mut v: Value) -> Value {
    let ids = |list: &Value| -> Vec<Value> {
        let list = list.as_array().unwrap();
        list.iter().map(|x| x["id"].clone()).collect()
    };
    if let Some(programmas) = v.get_mut("programmas").and_then(Value::as_array_mut) {
        for p in programmas {
            // The first of each whole, for its fields.
            let first = json!([p["domeinen"][0], p["suggesties"][0]]);
            p["domeinen"] = json!(ids(&p["domeinen"]));
            p["suggesties"] = json!(ids(&p["suggesties"]).len());
            p["eerste"] = first;
        }
    }
    let stand = if v.get("stand").is_some() {
        &mut v["stand"]
    } else {
        &mut v
    };
    if stand.get("hash").is_some() {
        stand["hash"] = json!(stand["hash"].is_string());
    }
    if let Some(data) = stand.get_mut("data").and_then(Value::as_object_mut) {
        data.remove("_meta");
    }
    v
}

/// The mock backend of the UI has these rules a second time; both run the same steps and must
/// give the same (`ui/src/bridge/mock/mock-eindtermen.test.ts`). After a change here that is
/// meant: `MAATWERK_UPDATE_EINDTERMEN=1`.
#[test]
fn the_steps_shared_with_the_mock() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/eindtermen");
    let read = |name: &str| -> Value {
        serde_json::from_str(&std::fs::read_to_string(dir.join(name)).unwrap()).unwrap()
    };
    let shared = read("stappen.json");
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    let user = json!({ "id": "admin", "isAdmin": true, "actief": true, "vakken": [] });
    put(&s, "gebruikers/admin.json", user);
    put(&s, "school.json", shared["files"]["school.json"].clone());
    for (path, value) in shared["files"].as_object().unwrap() {
        if path != "school.json" {
            put(&s, path, value.clone());
        }
    }
    let admin = session("admin", "beheer");
    let access = access(&s, &admin);
    let mut new_ids = NewIds::default();
    let mut out = Vec::new();
    for step in shared["stappen"].as_array().unwrap() {
        let step = new_ids.fill(step);
        let vraag = || Vraag::deserialize(&step["vraag"]).unwrap();
        let json = |v: serde_json::Result<Value>| v.unwrap();
        let result = match step["soort"].as_str().unwrap() {
            "catalogus" => catalogus(&s, &vraag()).map(|v| json(serde_json::to_value(v))),
            "lijst" => lijst(&s, &access, &vraag()).map(|v| json(serde_json::to_value(v))),
            "leerlijn" => {
                let programma = step["programma"].as_str().map(str::to_owned);
                leerlijn(&s, &access, &vraag(), programma).map(|v| json(serde_json::to_value(v)))
            }
            "gebruik" => gebruik_van(&s, &access, &vraag()).map(|v| json(serde_json::to_value(v))),
            "namen" => namen(&s, &access, &text_list(step.get("opdrachten")))
                .map(|v| json(serde_json::to_value(v))),
            "wijzig" => {
                let actie = Actie::deserialize(&step["actie"]).unwrap();
                doe(&s, Some(&admin), &vraag(), actie)
                    .map(|(stand, weg)| json!({ "stand": stand, "verwijderd": weg }))
            }
            other => panic!("{other}"),
        };
        out.push(match result {
            Ok(v) => {
                new_ids.learn(&v.get("stand").unwrap_or(&v)["data"]);
                new_ids.hide(&plain(v))
            }
            Err(Error::InvalidArgument { message }) => json!({ "fout": message }),
            Err(e) => panic!("{step}: {e}"),
        });
    }
    let out = Value::Array(out);
    if std::env::var_os("MAATWERK_UPDATE_EINDTERMEN").is_some() {
        let text = serde_json::to_string_pretty(&out).unwrap() + "\n";
        std::fs::write(dir.join("uitkomst.json"), text).unwrap();
        return;
    }
    let expected = read("uitkomst.json");
    let expected = expected.as_array().unwrap();
    assert_eq!(expected.len(), out.as_array().unwrap().len());
    for (i, (want, got)) in expected.iter().zip(out.as_array().unwrap()).enumerate() {
        assert_eq!(want, got, "step {i}: {}", shared["stappen"][i]);
    }
}
