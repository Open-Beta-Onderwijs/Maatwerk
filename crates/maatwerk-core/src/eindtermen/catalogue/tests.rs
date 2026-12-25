// SPDX-License-Identifier: AGPL-3.0-or-later

use std::collections::HashSet;

use super::*;

pub(in crate::eindtermen) fn codes(havo_vwo: &str, vmbo: &str) -> Codes {
    let some = |s: &str| (!s.is_empty()).then(|| s.to_owned());
    Codes {
        havo_vwo: some(havo_vwo),
        vmbo: some(vmbo),
    }
}

fn id(c: &Catalogue, codes: &Codes, schoolsoort: &str, jaar: u16) -> Option<String> {
    c.programma(codes, schoolsoort, jaar).map(|p| p.id.clone())
}

/// A made-up vak with an old programme (last examenjaar 2031) and a new one, for vwo; and one
/// for gl and tl in which an eindterm differs.
pub(in crate::eindtermen) fn made_up() -> Catalogue {
    let item = |id: &str, extra: &str| {
        format!(
            r#"{{"id":"{id}","code":"1","tekst":"De kandidaat kan {id}.","examen":"SE"{extra}}}"#
        )
    };
    let programma = |id: &str, code: &str, soorten: &str, jaren: &str, eindtermen: &str| {
        format!(
            r#"{{"id":"{id}","naam":"{id}","vakcodes":["{code}"],"soorten":{soorten},{jaren},
            "domeinen":[{{"id":"{id}-a","code":"A","naam":"A","examen":{{"gl":"CE","tl":null}},
            "eindtermen":[{eindtermen}]}}]}}"#
        )
    };
    let bron = serde_json::to_string(&catalogue().bron).unwrap();
    let list = [
        programma(
            "oud",
            "9001",
            r#"["vwo"]"#,
            r#""vanaf":null,"tm":2031"#,
            &item("oud-1", ""),
        ),
        programma(
            "nieuw",
            "9001",
            r#"["vwo"]"#,
            r#""vanaf":2032,"tm":null"#,
            &item("nieuw-1", ""),
        ),
        programma(
            "gltl",
            "9002",
            r#"["gl","tl"]"#,
            r#""vanaf":null,"tm":null"#,
            &format!(
                "{},{}",
                item("beide", ""),
                item("alleen-tl", r#","soorten":["tl"]"#)
            ),
        ),
    ];
    parse(&format!(
        r#"{{"bron":{bron},"programmas":[{}]}}"#,
        list.join(",")
    ))
    .unwrap()
}

#[test]
fn shipped_catalogue_parses_with_its_source() {
    let c = catalogue();
    assert_eq!(c.programmas.len(), 105);
    assert_eq!(c.bron.licentie, "CC-BY-4.0");
    assert_eq!(c.bron.release, "2026.9");
    assert!(c.bron.maker.starts_with("SLO"));
}

#[test]
fn every_programme_has_content_and_ce_se_for_its_schoolsoorten() {
    fn check<'a>(p: &str, items: &[Domein<'a>], ids: &mut HashSet<&'a str>) {
        for d in items {
            assert!(!d.code.is_empty() && !d.naam.is_empty(), "{p}: {d:?}");
            assert!(d.examen.is_some(), "{p} {}: no CE/SE", d.code);
            assert!(ids.insert(d.id), "{p} {}: id twice", d.code);
            check(p, &d.subdomeinen, ids);
            for e in &d.eindtermen {
                assert!(!e.tekst.is_empty(), "{p} {}: empty eindterm", d.code);
                assert!(e.examen.is_some(), "{p} {}: no CE/SE", e.tekst);
                assert!(ids.insert(e.id), "{p} {}: id twice", e.tekst);
            }
        }
    }
    for p in &catalogue().programmas {
        for s in &p.soorten {
            for schoolsoort in column_schoolsoorten(s) {
                let domeinen = p.domeinen(schoolsoort);
                assert!(!domeinen.is_empty(), "{} {schoolsoort}", p.id);
                check(&p.id, &domeinen, &mut HashSet::new());
            }
        }
    }
}

#[test]
fn a_vakcode_has_at_most_one_programme_per_examenjaar() {
    let c = catalogue();
    for (i, a) in c.programmas.iter().enumerate() {
        for b in &c.programmas[i + 1..] {
            assert_ne!(a.id, b.id);
            let shares = a.vakcodes.iter().any(|x| b.vakcodes.contains(x))
                && a.soorten.iter().any(|x| b.soorten.contains(x));
            let apart = a.tm.zip(b.vanaf).is_some_and(|(t, v)| t < v)
                || b.tm.zip(a.vanaf).is_some_and(|(t, v)| t < v);
            assert!(!shares || apart, "{} and {}", a.id, b.id);
        }
    }
}

#[test]
fn examenjaar_is_the_end_year_plus_the_years_left() {
    // The example of M5 decision 43.
    assert_eq!(examenjaar("2029-2030", "4", "Vwo"), Some(2032));
    assert_eq!(examenjaar("2029-2030", "4", "Gymnasium"), Some(2032));
    assert_eq!(examenjaar("2029-2030", "4", "Havo"), Some(2031));
    assert_eq!(examenjaar("2027-2028", "3", "Vmbo-kb"), Some(2029));
    assert_eq!(examenjaar("2029-2030", "6", "Vwo"), Some(2030));
    assert_eq!(examenjaar("2029-2030", "1", "Vwo"), Some(2035));
}

#[test]
fn examenjaar_of_what_does_not_exist_is_none() {
    assert_eq!(examenjaar("2029-2030", "6", "Havo"), None);
    assert_eq!(examenjaar("2029-2030", "0", "Havo"), None);
    assert_eq!(examenjaar("2029-2030", "", "Havo"), None);
    assert_eq!(examenjaar("2029-2031", "4", "Havo"), None);
    assert_eq!(examenjaar("2029", "4", "Havo"), None);
    assert_eq!(examenjaar("2029-2030", "4", "Mavo"), None);
    assert_eq!(examenjaar("65534-65535", "1", "Vwo"), None);
}

#[test]
fn the_first_cohorts_of_the_new_programmes_have_a_programme_now() {
    let c = catalogue();
    let wisa = codes("1024", "");
    let na = codes("1023", "0173");
    let havo = examenjaar("2029-2030", "4", "Havo").unwrap();
    let vwo = examenjaar("2029-2030", "4", "Vwo").unwrap();
    assert_eq!(id(c, &wisa, "Havo", havo).unwrap(), "wiskunde-a-havo");
    assert_eq!(id(c, &wisa, "Vwo", vwo).unwrap(), "wiskunde-a-vwo");
    assert_eq!(id(c, &na, "Gymnasium", vwo).unwrap(), "natuurkunde-vwo");
    // The vmbo code of the same vak.
    assert_eq!(id(c, &na, "Vmbo-kb", 2029).unwrap(), "nask1-vmbo");
}

#[test]
fn wiskunde_vmbo_ends_with_the_bezemklas_of_2029() {
    let c = catalogue();
    let oud = codes("", "0153");
    assert_eq!(id(c, &oud, "Vmbo-tl", 2029).unwrap(), "wiskunde-vmbo");
    assert_eq!(id(c, &oud, "Vmbo-tl", 2030), None);
    // "Wiskunde (nieuwe stijl)" comes in the first update after M5.2 (M5 decision 81).
    assert_eq!(id(c, &codes("", "1156"), "Vmbo-tl", 2029), None);
}

#[test]
fn a_vak_without_a_programme_gives_none() {
    let c = catalogue();
    assert_eq!(id(c, &Codes::default(), "Vwo", 2032), None);
    assert_eq!(id(c, &codes("1060", ""), "Vwo", 2032), None);
    // Only a havo/vwo code, on the vmbo; and wiskunde C on the havo.
    assert_eq!(id(c, &codes("1023", ""), "Vmbo-tl", 2032), None);
    assert_eq!(id(c, &codes("1026", ""), "Havo", 2032), None);
    assert_eq!(id(c, &codes("1023", ""), "Mavo", 2032), None);
}

#[test]
fn two_programmes_side_by_side_follow_the_cohort() {
    let c = made_up();
    let vak = codes("9001", "");
    let of = |schooljaar, jaarlaag| {
        id(
            &c,
            &vak,
            "Vwo",
            examenjaar(schooljaar, jaarlaag, "Vwo").unwrap(),
        )
        .unwrap()
    };
    // In one schooljaar vwo 5 still has the old programme and vwo 4 the new one.
    assert_eq!(of("2029-2030", "5"), "oud");
    assert_eq!(of("2029-2030", "4"), "nieuw");
    assert_eq!(of("2030-2031", "5"), "nieuw");
}

#[test]
fn domeinen_are_those_of_the_schoolsoort() {
    let c = made_up();
    let p = &c.programmas[2];
    let gl = p.domeinen("Vmbo-gl");
    let tl = p.domeinen("Vmbo-tl");
    assert_eq!(gl[0].examen, Some(Examen::Ce));
    assert_eq!(tl[0].examen, None);
    assert_eq!(gl[0].eindtermen.len(), 1);
    assert_eq!(tl[0].eindtermen[1].id, "alleen-tl");
    assert!(p.domeinen("Vmbo-bb").is_empty());
    assert!(p.domeinen("Vwo").is_empty());
}

#[test]
fn same_programma_compares_item_for_item() {
    let c = catalogue();
    let na = codes("1023", "0173");
    assert!(c.same_programma(&na, "Vwo", "Gymnasium", 2032));
    assert!(c.same_programma(&na, "Vmbo-gl", "Vmbo-tl", 2029));
    assert!(!c.same_programma(&na, "Vmbo-kb", "Vmbo-tl", 2029));
    assert!(!c.same_programma(&na, "Havo", "Vwo", 2032));
    assert!(!c.same_programma(&Codes::default(), "Vwo", "Vwo", 2032));
    // One programme, but tl has an eindterm more.
    assert!(!made_up().same_programma(&codes("", "9002"), "Vmbo-gl", "Vmbo-tl", 2029));
}

#[test]
fn gl_and_tl_have_the_same_programme_for_every_vak() {
    let c = catalogue();
    for p in &c.programmas {
        for code in &p.vakcodes {
            if p.soorten.iter().any(|s| s == "gl") {
                let vak = codes("", code);
                assert!(
                    c.same_programma(&vak, "Vmbo-gl", "Vmbo-tl", 2028),
                    "{}",
                    p.id
                );
            }
        }
    }
}
