// SPDX-License-Identifier: AGPL-3.0-or-later

//! Gegevenscontrole for the lists of eindtermen, the leerlijnen and the links to them (1.5, M5
//! decisions 104-117). Errors: content that cannot be right in itself. Warnings: what points
//! nowhere, which can also be a file that is still syncing.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::{Found, IssueKind};
use crate::eindtermen::bestand::{
    LEERLIJN_DIR, LIJST_DIR, Leerlijn, LeerlijnNaam, Lijst, LijstNaam, onder_onbekend, problems,
};
use crate::eindtermen::catalogue::{catalogue, items};
use crate::eindtermen::gebruik::links;
use crate::ids::{text_list, text_or_number};
use crate::paths::is_year_name;
use crate::vakken::model::{SchoolVakken, instelling_problems, periodes};

/// Whether `rel` is a file of the two folders.
pub(super) fn is_place(rel: &str) -> bool {
    LijstNaam::of_path(rel).is_some() || LeerlijnNaam::of_path(rel).is_some()
}

/// `None` for the model: a school without vakken yet.
pub(super) fn check(json: &BTreeMap<&str, Value>, model: Option<&SchoolVakken>, out: &mut Found) {
    let school = json.get("school.json");
    for problem in school.map(instelling_problems).unwrap_or_default() {
        out.warn(
            IssueKind::Shape,
            "school.json",
            format!("{problem}; telt als niet ingevuld"),
        );
    }
    let periodes = school.map_or(5, periodes);
    // Per own id: the vak of its list.
    let mut own: BTreeMap<String, String> = BTreeMap::new();
    let mut lists: BTreeMap<String, &str> = BTreeMap::new();
    for (&rel, value) in json.iter().filter(|(rel, _)| in_dir(rel, LIJST_DIR)) {
        check_problems(rel, value, out);
        let (Some(naam), Ok(lijst)) = (LijstNaam::of_path(rel), Lijst::read(value)) else {
            continue;
        };
        check_vak(rel, &naam.vak, model, out);
        for problem in onder_onbekend(&lijst) {
            out.error(IssueKind::Reference, rel, problem);
        }
        for id in lijst.ids() {
            match lists.get(id) {
                Some(other) if *other != rel => out.error(
                    IssueKind::Shape,
                    rel,
                    format!("Id {id} staat ook in {other}"),
                ),
                _ => {
                    lists.insert(id.to_owned(), rel);
                    own.insert(id.to_owned(), naam.vak.clone());
                }
            }
        }
        check_doubles(rel, &lijst, out);
    }
    let known = |id: &str| own.contains_key(id) || items().contains_key(id);
    for (&rel, value) in json.iter().filter(|(rel, _)| in_dir(rel, LEERLIJN_DIR)) {
        check_problems(rel, value, out);
        let (Some(naam), Ok(plan)) = (LeerlijnNaam::of_path(rel), Leerlijn::read(value)) else {
            continue;
        };
        check_vak(rel, &naam.lijst.vak, model, out);
        if let Some(p) = &naam.programma
            && catalogue().programmas.iter().all(|x| x.id != *p)
        {
            out.missing(rel, format!("Examenprogramma {p} bestaat niet"));
        }
        let ids = plan
            .hoofdstukken
            .iter()
            .flat_map(|h| h.items.iter().cloned());
        check_unknown(rel, ids.collect(), known, out);
        let above = plan
            .hoofdstukken
            .iter()
            .filter(|h| h.periodes.iter().any(|p| *p > periodes))
            .count();
        if above > 0 {
            out.warn(
                IssueKind::Shape,
                rel,
                format!("{above} hoofdstuk(ken) in een periode boven {periodes}, het aantal van de school"),
            );
        }
    }
    // Whether an id belongs to one of these vakken; an unknown one is told of apart.
    let of_vakken = |id: &str, vakken: &[String]| match (own.get(id), items().get(id), model) {
        (Some(vak), _, _) => vakken.contains(vak),
        (None, Some(item), Some(m)) => vakken.iter().any(|v| {
            let vak = m.vakken.get(v);
            vak.is_none_or(|vak| item.programma.is_van(&vak.codes))
        }),
        _ => true,
    };
    let check_links = |rel: &str, value: &Value, ids: BTreeSet<String>, out: &mut Found| {
        let vakken = text_list(value.get("vakken"));
        let elsewhere = ids.iter().filter(|id| !of_vakken(id, &vakken)).count();
        if !vakken.is_empty() && elsewhere > 0 {
            out.warn(
                IssueKind::Reference,
                rel,
                format!("{elsewhere} onderwerp(en) van een ander vak"),
            );
        }
        check_unknown(rel, ids, known, out);
    };
    for (&rel, value) in json {
        let (dir, rest) = rel.split_once('/').unwrap_or(("", rel));
        if dir == "opdrachten" && rest.ends_with("/opdracht.json") {
            check_links(rel, value, links(value), out);
        } else if is_year_name(dir) && rest.starts_with("exams/") {
            let questions = value.get("questions").and_then(Value::as_array);
            let mut ids = BTreeSet::new();
            for (i, q) in questions.into_iter().flatten().enumerate() {
                ids.extend(links(q));
                if let Some(problem) = type_problem(q) {
                    out.error(IssueKind::Shape, rel, format!("Vraag {}: {problem}", i + 1));
                }
            }
            check_links(rel, value, ids, out);
            let periode = value.get("periode").and_then(text_or_number);
            if let Some(p) = periode.and_then(|p| p.parse::<u32>().ok())
                && p > u32::from(periodes)
            {
                out.warn(
                    IssueKind::Shape,
                    rel,
                    format!("Periode {p} is boven {periodes}, het aantal van de school"),
                );
            }
        }
    }
}

fn in_dir(rel: &str, dir: &str) -> bool {
    rel.strip_prefix(dir).is_some_and(|r| r.starts_with('/'))
}

/// The errors in the file itself; an id that is not that of the name was told already.
fn check_problems(rel: &str, value: &Value, out: &mut Found) {
    for problem in problems(rel, value).unwrap_or_default() {
        if !out.0.iter().any(|i| i.path == rel && i.message == problem) {
            out.error(IssueKind::Shape, rel, problem);
        }
    }
}

fn check_vak(rel: &str, vak: &str, model: Option<&SchoolVakken>, out: &mut Found) {
    if model.is_some_and(|m| !m.vakken.contains_key(vak)) {
        out.missing(rel, format!("Vak {vak} bestaat niet"));
    }
}

/// One line per file: a list that has not come in yet would give one for every link.
fn check_unknown(rel: &str, ids: BTreeSet<String>, known: impl Fn(&str) -> bool, out: &mut Found) {
    let unknown: Vec<String> = ids.into_iter().filter(|id| !known(id)).collect();
    if let Some(first) = unknown.first() {
        let text = match unknown.len() {
            1 => format!("Onbekend onderwerp {first}"),
            n => format!("{n} onbekende onderwerpen, waaronder {first}"),
        };
        out.missing(rel, text);
    }
}

/// A suggestion that is loaded twice, and two onderwerpen that are "the same" in one programme.
fn check_doubles(rel: &str, lijst: &Lijst, out: &mut Found) {
    let mut bronnen = BTreeSet::new();
    let mut sleutels: BTreeMap<_, &str> = BTreeMap::new();
    for o in &lijst.onderwerpen {
        let programma = items().get(o.onder.as_str()).map(|i| &i.programma.id);
        let twice = |what: &str| format!("Onderwerp {} staat er dubbel in ({what})", o.naam);
        if o.bron.as_ref().is_some_and(|b| !bronnen.insert(b)) {
            out.warn(IssueKind::Shape, rel, twice("zelfde voorstel"));
        }
        // Two with the same id were told already.
        let first = *(sleutels.entry((programma, o.sleutel()))).or_insert(&o.id);
        if first != o.id {
            out.warn(IssueKind::Shape, rel, twice("zelfde herkomst"));
        }
    }
}

/// `type` and `opties` of a question (M5 decision 106).
fn type_problem(q: &Value) -> Option<String> {
    let get = |key: &str| q.get(key).filter(|v| !v.is_null());
    match (get("type"), get("opties")) {
        (None, None) => None,
        (None, Some(_)) => Some("opties zonder type".into()),
        (Some(t), _) if t.as_str() != Some("mc") => Some(format!("onbekend type {t}")),
        (Some(_), opties) => match opties.and_then(Value::as_u64) {
            Some(2..=6) => None,
            _ => Some("een meerkeuzevraag heeft 2 tot 6 opties".into()),
        },
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::{Severity, validate};
    use crate::eindtermen::testdata::*;
    use crate::storage::Storage;

    /// The messages about `path`, errors first.
    fn told(t: &tempfile::TempDir, path: &str) -> Vec<(Severity, String)> {
        let report = validate(&t.path().join("data")).unwrap();
        let of = report.issues.into_iter().filter(|i| i.path == path);
        of.map(|i| (i.severity, i.message)).collect()
    }

    /// Writes a file as another program would: past the guards, sealed.
    fn raw(s: &Storage, path: &str, value: &serde_json::Value) {
        let (value, _) = crate::integrity::stamped_text(value);
        let physical = s.physical_path(&rel(path)).unwrap();
        std::fs::create_dir_all(physical.parent().unwrap()).unwrap();
        let sealed = s.codec().seal(&rel(path), value.to_string().as_bytes());
        std::fs::write(physical, sealed.unwrap()).unwrap();
    }

    fn filled() -> (tempfile::TempDir, Storage) {
        let (t, s) = setup();
        put(&s, LIJST, lijst_json());
        put(&s, LEERLIJN, leerlijn_json());
        (t, s)
    }

    #[test]
    fn a_good_list_leerlijn_and_links_give_nothing() {
        let (t, s) = filled();
        let q = json!({ "type": "mc", "opties": 4, "onderwerpen": ["ow-raak", C2] });
        put(&s, "2026-2027/exams/e1.json", exam("e1", q));
        for path in [LIJST, LEERLIJN, "school.json", "2026-2027/exams/e1.json"] {
            assert_eq!(told(&t, path), [], "{path}");
        }
    }

    #[test]
    fn errors_in_a_list() {
        let (t, s) = filled();
        let mut l = lijst_json();
        l["id"] = "1025_havo".into();
        l["onderwerpen"][0]["onder"] = "weg".into();
        l["onderwerpen"][1]["onder"] = "sub-weg".into();
        raw(&s, LIJST, &l);
        let found = told(&t, LIJST);
        assert!(found.iter().all(|(s, _)| *s == Severity::Error));
        let has = |text: &str| found.iter().filter(|(_, m)| m.contains(text)).count();
        assert_eq!(
            (found.len(), has("id in het bestand"), has("niet bestaat")),
            (3, 1, 2),
            "{found:?}"
        );
        // The same ids in the list of havo.
        let mut havo = lijst_json();
        havo["id"] = "1025_havo".into();
        havo["schoolsoorten"] = json!(["Havo"]);
        raw(&s, LIJST, &lijst_json());
        raw(&s, "eindtermen/1025_havo.json", &havo);
        let double = told(&t, LIJST);
        assert_eq!(double.len(), 6, "{double:?}");
        assert!(
            double[0]
                .1
                .contains("staat ook in eindtermen/1025_havo.json")
        );
    }

    #[test]
    fn what_points_nowhere_is_a_warning() {
        let (t, s) = filled();
        let mut p = leerlijn_json();
        p["hoofdstukken"][0]["items"] = json!(["ow-a", "ow-b"]);
        p["hoofdstukken"][1]["periodes"] = json!([5, 6]);
        put(&s, LEERLIJN, p);
        let found: Vec<_> = told(&t, LEERLIJN).into_iter().map(|(_, m)| m).collect();
        assert_eq!(found.len(), 2, "{found:?}");
        assert!(
            found
                .iter()
                .any(|m| m.contains("2 onbekende onderwerpen, waaronder ow-a"))
        );
        assert!(
            found
                .iter()
                .any(|m| m.contains("1 hoofdstuk(ken) in een periode boven 5"))
        );

        let path = "2026-2027/exams/e1.json";
        let mut e = exam("e1", json!({ "onderwerpen": ["ow-raak", "ow-weg", C2] }));
        e["vakken"] = json!(["1027"]);
        e["periode"] = 5.into();
        put(&s, path, e);
        let mut school = get(&s, "school.json");
        school["periodes"] = 4.into();
        put(&s, "school.json", school);
        let found: Vec<_> = told(&t, path)
            .into_iter()
            .map(|(s, m)| format!("{s:?} {m}"))
            .collect();
        for text in [
            "Warning 2 onderwerp(en) van een ander vak",
            "Warning Onbekend onderwerp ow-weg",
            "Warning Periode 5 is boven 4",
        ] {
            assert!(
                found.iter().any(|m| m.starts_with(text)),
                "{text}: {found:?}"
            );
        }
        // An opdracht without a vak may keep its onderwerpen.
        let mut o = opdracht("o1", "1025", json!(["ow-raak"]));
        o["vakken"] = json!([]);
        put(&s, "opdrachten/o1/opdracht.json", o);
        let found = told(&t, "opdrachten/o1/opdracht.json");
        assert!(
            found.iter().all(|(_, m)| !m.contains("onderwerp")),
            "{found:?}"
        );
    }

    #[test]
    fn doubles_a_vak_that_is_gone_and_bad_settings() {
        let (t, s) = filled();
        let mut l = lijst_json();
        l["onderwerpen"][1]["onder"] = C2.into();
        l["onderwerpen"][1]["bron"] = "wiskunde-b-vwo-044".into();
        l["onderwerpen"][1]["herkomst"] = "ow-ketting".into();
        put(&s, LIJST, l);
        let found = told(&t, LIJST);
        assert_eq!(found.len(), 2, "{found:?}");
        assert!(
            found
                .iter()
                .all(|(s, m)| *s == Severity::Warning && m.contains("dubbel"))
        );

        // The copy before the one it was copied from (review M5.4 n4).
        let mut l = lijst_json();
        l["onderwerpen"][1]["onder"] = C2.into();
        l["onderwerpen"][0]["herkomst"] = "ow-raak".into();
        put(&s, LIJST, l);
        let found = told(&t, LIJST);
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0].1.contains("zelfde herkomst"));

        let mut school = get(&s, "school.json");
        school["vakken"].as_object_mut().unwrap().remove("1025");
        school["periodes"] = 9.into();
        school["secties"]["wi"]["onderwerpTelling"] = "half".into();
        raw(&s, "school.json", &school);
        for path in [LIJST, LEERLIJN] {
            assert!(
                told(&t, path)
                    .iter()
                    .any(|(_, m)| m == "Vak 1025 bestaat niet")
            );
        }
        let found = told(&t, "school.json");
        for text in ["Het aantal periodes", "onbekende onderwerptelling"] {
            assert!(found.iter().any(|(_, m)| m.contains(text)), "{found:?}");
        }
    }

    #[test]
    fn type_and_opties_belong_together() {
        let (t, s) = filled();
        for (q, ok) in [
            (json!({ "type": "mc", "opties": 2 }), true),
            (json!({ "type": "mc", "opties": 6 }), true),
            (json!({ "type": "mc", "opties": 7 }), false),
            (json!({ "type": "mc" }), false),
            (json!({ "opties": 4 }), false),
            (json!({ "type": "waaronwaar", "opties": 2 }), false),
        ] {
            put(&s, "2026-2027/exams/e1.json", exam("e1", q.clone()));
            let found = told(&t, "2026-2027/exams/e1.json");
            assert_eq!(
                found.iter().all(|(s, _)| *s != Severity::Error),
                ok,
                "{q} {found:?}"
            );
        }
    }

    #[test]
    fn a_file_under_another_name_is_a_stray() {
        let (t, s) = filled();
        raw(&s, "eindtermen/1025_VWO-2.json", &lijst_json());
        let found = told(&t, "eindtermen/1025_VWO-2.json");
        assert!(found[0].1.contains("niet gebruikt"), "{found:?}");
    }
}
