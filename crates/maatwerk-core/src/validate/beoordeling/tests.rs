// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;
use tempfile::TempDir;

use super::super::{Severity, validate};
use super::*;
use crate::eindtermen::testdata::*;
use crate::storage::Storage;

const TOETS: &str = "2026-2027/exams/e1.json";

fn told(t: &TempDir, path: &str) -> Vec<(Severity, String)> {
    let report = validate(&t.path().join("data")).unwrap();
    let of = report.issues.into_iter().filter(|i| i.path == path);
    of.map(|i| (i.severity, i.message)).collect()
}

/// A toets of klas 2 for havo and vwo with these fields.
fn toets(question: Value, fields: Value) -> Value {
    let mut e = exam("e1", question);
    e["vakken"] = json!(["x-wisob"]);
    e["jaarlaag"] = "2".into();
    e["schoolsoort"] = json!(["Havo", "Vwo"]);
    for (key, value) in fields.as_object().unwrap() {
        e[key] = value.clone();
    }
    e
}

/// What is said about the toets with these fields.
fn of(question: Value, fields: Value) -> Vec<(Severity, String)> {
    let (t, s) = setup();
    put(&s, TOETS, toets(question, fields));
    told(&t, TOETS)
}

/// The one thing that is said, a warning.
fn warning(found: Vec<(Severity, String)>) -> String {
    let [(Severity::Warning, message)] = &found[..] else {
        panic!("{found:?}");
    };
    message.clone()
}

const OBIT: &str = "obit";

#[test]
fn a_good_toets_gives_nothing() {
    let q = |niveau: &str| json!({ "rtti": "", "niveau": niveau });
    let goed = json!({ "punten": 4 });
    for (question, fields) in [
        (json!({}), json!({})),
        (q("I"), json!({ "taxonomie": OBIT })),
        (q("C"), json!({ "taxonomie": "bloom" })),
        // No level chosen.
        (json!({ "rtti": "" }), json!({ "taxonomie": OBIT })),
        (json!({ "rtti": "" }), json!({ "taxonomie": "geen" })),
        (
            json!({}),
            json!({ "norm": { "methode": "cesuur", "percentage": 60, "cijfer": 5.5 } }),
        ),
        (
            json!({}),
            json!({ "norm": { "methode": "goed", "apart": { "havo": goed, "vwo": goed } },
                    "opdrachtenCijfer": [
                        { "id": "c", "onder": 5.5, "voor": "vwo", "opdrachten": [] }] }),
        ),
    ] {
        assert_eq!(of(question, fields.clone()), [], "{fields}");
    }
}

#[test]
fn an_unknown_taxonomie_or_level() {
    let message = warning(of(json!({ "rtti": "" }), json!({ "taxonomie": "solo" })));
    assert!(
        message.starts_with("Onbekende taxonomie \"solo\""),
        "{message}"
    );
    for (question, taxonomie, start) in [
        (
            json!({ "rtti": "", "niveau": "R" }),
            OBIT,
            "Vraag q1: onbekend niveau \"R\" voor OBIT",
        ),
        (
            json!({ "rtti": "", "niveau": 3 }),
            "bloom",
            "Vraag q1: onbekend niveau 3 voor Bloom",
        ),
        (
            json!({ "niveau": "O" }),
            OBIT,
            "Vraag q1: RTTI-categorie R bij",
        ),
        (
            json!({ "rtti": "", "niveau": "O" }),
            "geen",
            "Vraag q1: niveau \"O\" bij",
        ),
    ] {
        let message = warning(of(question, json!({ "taxonomie": taxonomie })));
        assert!(message.starts_with(start), "{message}");
    }
    // A level on a toets with RTTI.
    let message = warning(of(json!({ "niveau": "O" }), json!({})));
    assert!(message.contains("taxonomie RTTI: telt niet"), "{message}");
}

/// M6 decision 75: a damaged norm is an error, with two marks for the damaged one only.
#[test]
fn a_damaged_norm_is_an_error() {
    for (norm, text) in [
        (
            json!({ "methode": "cesuur", "cijfer": 5.5 }),
            "De cijferbepaling is beschadigd: geen cijfer",
        ),
        (json!(5), "De cijferbepaling is beschadigd: geen cijfer"),
        (
            json!({ "methode": "goed", "apart": { "havo": { "punten": 4 }, "vwo": {} } }),
            "De cijferbepaling voor vwo is beschadigd: geen cijfer voor vwo",
        ),
    ] {
        let found = of(json!({}), json!({ "norm": norm }));
        assert_eq!(found, [(Severity::Error, text.to_owned())]);
    }
}

#[test]
fn a_norm_out_of_range_counts_with_a_warning() {
    for (norm, text) in [
        (
            json!({ "methode": "cesuur", "percentage": 97, "cijfer": 5.5 }),
            "cesuur 97% = 5,5",
        ),
        (
            json!({ "methode": "goed", "punten": 2.25 }),
            "goed per punt 2,25",
        ),
        (
            json!({ "methode": "nterm",
                    "apart": { "havo": { "n_term": 3.5 }, "vwo": { "n_term": 1 } } }),
            "voor havo buiten de grenzen: N-term 3,5; telt wel mee",
        ),
    ] {
        let message = warning(of(json!({}), json!({ "norm": norm })));
        assert!(message.contains(text), "{message}");
    }
}

/// M6 decision 68.
#[test]
fn two_marks_where_they_cannot_be() {
    let punten = json!({ "punten": 4 });
    let apart = |a: &str, b: &str| json!({ "methode": "goed", "apart": { a: punten, b: punten } });
    for (fields, ok) in [
        (json!({ "norm": apart("havo", "vwo") }), true),
        (json!({ "norm": apart("vmbo", "havo") }), false),
        (
            json!({ "norm": apart("havo", "vwo"), "schoolsoort": ["Vwo"] }),
            false,
        ),
        (
            json!({ "norm": apart("havo", "vwo"), "jaarlaag": "4", "vakken": ["1025"] }),
            false,
        ),
    ] {
        let found = of(json!({}), fields.clone());
        assert_eq!(found.is_empty(), ok, "{fields}: {found:?}");
        if !ok {
            assert!(warning(found).starts_with("Twee cijfers ("));
        }
    }
}

#[test]
fn a_po_and_a_family() {
    let (t, s) = setup();
    let mut po = toets(
        json!({}),
        json!({ "taxonomie": OBIT, "norm": 1, "kind": "po" }),
    );
    po["questions"] = json!([]);
    put(&s, TOETS, po);
    let found = told(&t, TOETS);
    let has = |text: &str| found.iter().any(|(_, m)| m == text);
    assert!(has("PO met een taxonomie: die telt niet"), "{found:?}");
    assert!(has("PO met een cijferbepaling: die telt niet"), "{found:?}");

    let (t, s) = setup();
    let second = "2026-2027/exams/e2.json";
    let mut poging = toets(json!({ "rtti": "" }), json!({ "taxonomie": OBIT }));
    poging["id"] = "e2".into();
    poging["attempt"] = 2.into();
    poging["parent_id"] = "e1".into();
    // The attempt first: the core refuses it next to an original with RTTI.
    put(&s, second, poging);
    put(&s, "2026-2027/exams/e1.json", toets(json!({}), json!({})));
    let found = told(&t, second);
    let text = "De taxonomie is OBIT, die van het origineel RTTI";
    assert!(found.iter().any(|(_, m)| m == text), "{found:?}");
}

#[test]
fn a_rule_for_a_mark_that_is_not_there() {
    let punten = json!({ "punten": 4 });
    let norm = json!({ "methode": "goed", "apart": { "havo": punten, "vwo": punten } });
    let rule = |voor: Value| json!([{ "id": "c", "onder": 5.5, "voor": voor, "opdrachten": [] }]);
    for (norm, voor) in [(json!(null), json!("mavo")), (norm.clone(), json!("vmbo"))] {
        let fields = json!({ "norm": norm, "opdrachtenCijfer": rule(voor) });
        let message = warning(of(json!({}), fields));
        assert!(
            message.contains("dat cijfer heeft de toets niet"),
            "{message}"
        );
    }
}

/// M6 decision 52.
#[test]
fn a_class_with_a_mix_that_cannot_be() {
    let (t, s) = setup();
    let path = "2026-2027/groups/g1.json";
    let group = |jaarlaag: &str, vak: &str| {
        json!({ "id": "g1", "name": "g1", "subject": "wi", "vak": vak, "jaarlaag": jaarlaag,
                "schoolsoort": ["Havo", "Vwo"], "docenten": [], "student_ids": [] })
    };
    put(&s, path, group("3", "x-wisob"));
    assert_eq!(told(&t, path), []);
    put(&s, path, group("4", "1025"));
    let message = warning(told(&t, path));
    assert_eq!(
        message,
        "Groep met Havo, Vwo in klas 4: die kunnen niet samen in één groep"
    );
}

#[test]
fn overwritten_marks_per_level() {
    let (t, s) = setup();
    put(&s, TOETS, toets(json!({}), json!({})));
    put(
        &s,
        "2026-2027/students-2026-2027.json",
        json!({ "students": [{ "id": "101", "voornaam": "A", "achternaam": "B" }] }),
    );
    let path = "2026-2027/scores/wi/101.json";
    let tell = |s: &Storage, apart: Value| {
        let record = json!({ "student_id": "101", "scores": {}, "overrides": {
            "e1": { "apart": apart } } });
        put(s, path, record);
        told(&t, path)
    };
    let good = json!({ "havo": { "cijfer": 7, "berekend": 5.5 } });
    assert_eq!(tell(&s, good), []);
    for (apart, text) in [
        (json!(7), "van toets e1: apart is geen object, telt niet"),
        (
            json!({ "mavo": { "cijfer": 7 } }),
            "voor mavo: onbekend niveau, telt niet",
        ),
        (
            json!({ "vwo": { "cijfer": "7" } }),
            "voor vwo: geen getal, telt niet",
        ),
        (
            json!({ "vwo": { "cijfer": 10.5 } }),
            "voor vwo: 10,5 ligt buiten 1,0 tot 10,0",
        ),
    ] {
        let message = warning(tell(&s, apart));
        assert!(message.contains(text), "{message}");
    }
}

#[test]
fn the_level_of_a_tag() {
    let (t, s) = setup();
    put(&s, TOETS, toets(json!({}), json!({})));
    let path = "berichten/toets_2026-2027_e1/m1.json";
    let tell = |kind: &str, niveau: &str| {
        let mark = char::from_u32(0xFFFC).unwrap().to_string();
        let message = json!({ "id": "m1", "author": "gebr-w", "text": mark,
            "createdAt": "2026-10-01T08:00:00.000Z",
            "tags": [{ "kind": kind, "id": "q1", "label": "1", "niveau": niveau }] });
        put(&s, path, message);
        told(&t, path)
    };
    assert_eq!(tell("vraag", "I"), []);
    assert_eq!(tell("vraag", "C"), []);
    for (kind, niveau) in [("vraag", "T1"), ("observatie", "I")] {
        assert!(warning(tell(kind, niveau)).starts_with("Tag met onbekend niveau"));
    }
}

#[test]
fn staat_voorop_and_the_texts() {
    let (t, s) = setup();
    let mut school = get(&s, "school.json");
    school["secties"]["wi"]["taxonomie"] = json!({ "1025": "bloom", "1023": "obit" });
    put(&s, "school.json", school.clone());
    let message = warning(told(&t, "school.json"));
    assert!(message.contains("taxonomie voor vak 1023"), "{message}");
    school["secties"]["wi"]["taxonomie"] = json!({ "1025": "rtti" });
    put(&s, "school.json", school);
    let message = warning(told(&t, "school.json"));
    assert!(
        message.contains("onbekende taxonomie \"rtti\""),
        "{message}"
    );

    for (path, ok) in [
        ("templates/obit/1025_4.json", true),
        ("templates/bloom/x-wisob_1.json", true),
        ("templates/obit/9999_4.json", false),
        ("templates/geen/1025_4.json", false),
    ] {
        put(&s, path, json!({ "uitleg": { "O": "Leren" } }));
        assert_eq!(told(&t, path).is_empty(), ok, "{path}");
    }
}
