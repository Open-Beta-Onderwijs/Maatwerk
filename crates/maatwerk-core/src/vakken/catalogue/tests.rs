// SPDX-License-Identifier: AGPL-3.0-or-later

use std::collections::HashSet;

use super::*;

#[test]
fn shipped_catalogue_parses_with_its_source() {
    let c = catalogue();
    assert_eq!(c.bron.bwb, "BWBR0048579");
    assert_eq!(c.bron.geldig_vanaf, "2026-10-22");
    assert!(
        c.bron
            .url
            .starts_with("https://wetten.overheid.nl/BWBR0048579/")
    );
    assert!(c.havo_vwo.len() > 50, "havo/vwo: {}", c.havo_vwo.len());
    assert!(c.vmbo.len() > 50, "vmbo: {}", c.vmbo.len());
}

#[test]
fn codes_are_four_digits_and_unique_per_table() {
    let c = catalogue();
    for (name, list) in [("havo/vwo", &c.havo_vwo), ("vmbo", &c.vmbo)] {
        let mut seen = HashSet::new();
        for v in list {
            assert!(
                v.code.len() == 4 && v.code.bytes().all(|b| b.is_ascii_digit()),
                "{name}: {}",
                v.code
            );
            assert!(seen.insert(&v.code), "{name}: {} twice", v.code);
            assert!(!v.soorten.is_empty(), "{name}: {} has no column", v.code);
            for col in v.soorten.keys() {
                assert!(
                    !column_schoolsoorten(col).is_empty(),
                    "{name}: column {col}"
                );
            }
        }
    }
}

#[test]
fn the_vakken_maatwerk_uses_today() {
    let c = catalogue();
    let name = |code| c.find(code).map(|v| v.naam.as_str());
    // The four secties of 1.2 and wiskunde A-D (M3 decisions 34, 37).
    assert_eq!(name("1018"), Some("biologie"));
    assert_eq!(name("1023"), Some("natuurkunde"));
    assert_eq!(name("1028"), Some("scheikunde"));
    assert_eq!(name("1024"), Some("wiskunde A"));
    assert_eq!(name("1025"), Some("wiskunde B"));
    assert_eq!(name("1026"), Some("wiskunde C"));
    assert_eq!(name("1027"), Some("wiskunde D"));
    // The vmbo code of biologie is an attribute of the havo/vwo vak (M3 decision 34).
    assert_eq!(
        c.get(Tabel::Vmbo, "0191").map(|v| v.naam.as_str()),
        Some("biologie")
    );
}

#[test]
fn schoolsoorten_follow_the_columns() {
    let c = catalogue();
    let wis_c = c.find("1026").unwrap();
    // No wiskunde C on havo (M3 decision 38); the vwo column counts for Gymnasium (decision 34).
    assert_eq!(wis_c.schoolsoorten(), ["Vwo", "Gymnasium"]);
    assert!(!wis_c.offered_on("havo"));
    assert!(wis_c.offered_on("gymnasium"));
    assert_eq!(
        c.find("1027").unwrap().schoolsoorten(),
        ["Havo", "Vwo", "Gymnasium"]
    );
    // Latijnse taal en cultuur: vwo only.
    assert_eq!(
        c.find("1110").unwrap().schoolsoorten(),
        ["Vwo", "Gymnasium"]
    );
    assert_eq!(
        c.get(Tabel::Vmbo, "0191").unwrap().schoolsoorten(),
        ["Vmbo-bb", "Vmbo-kb", "Vmbo-gl", "Vmbo-tl"]
    );
    assert_eq!(c.find("0191").unwrap().tabel, Tabel::Vmbo);
}

#[test]
fn exam_years_hide_vakken_past_their_last_exam() {
    let c = catalogue();
    // Vmbo wiskunde: t/m 2028, bezemklas 2029; its successor starts in 2029.
    let wi = c.get(Tabel::Vmbo, "0153").unwrap();
    assert_eq!(wi.last_exam_year(), Some(2029));
    assert!(wi.is_current(2029));
    assert!(!wi.is_current(2030));
    let wins = c.get(Tabel::Vmbo, "1156").unwrap();
    assert_eq!(wins.soorten["tl"].vanaf, Some(2029));
    assert_eq!(wins.last_exam_year(), None);
    assert!(wins.is_current(2027));
    // Latijnse taal en literatuur ended in 2017 (bezemklas 2018).
    let latl = c.find("1010").unwrap();
    assert_eq!(latl.last_exam_year(), Some(2018));
    assert!(!latl.is_current(2027));
    // A rekentoets with "n.v.t." as its bezemklas ends at "t/m".
    assert_eq!(c.find("1121").unwrap().last_exam_year(), Some(2019));
}

#[test]
fn beproevingen_licence_and_beroepsgerichte_vakken_are_extra() {
    let c = catalogue();
    assert!(c.find("1169").unwrap().beproeving);
    assert!(c.find("1169").unwrap().is_extra());
    let villa = c.find("0305").unwrap();
    assert_eq!(villa.groep, Groep::OcwLicentie);
    assert!(villa.is_extra());
    let mut beroeps = c.vmbo.iter().filter(|v| v.groep == Groep::Beroepsgericht);
    assert!(beroeps.clone().count() > 0);
    assert!(beroeps.all(CatalogueVak::is_extra));
    assert!(!c.find("1018").unwrap().is_extra());
    assert!(!c.get(Tabel::Vmbo, "0191").unwrap().is_extra());
}

#[test]
fn wiskunde_d_cannot_be_combined_with_a_b_or_c() {
    let c = catalogue();
    for other in ["1024", "1025", "1026"] {
        assert!(!c.combinable("1027", other));
        assert!(!c.combinable(other, "1027"));
    }
    assert!(c.combinable("1024", "1026"));
    assert!(c.combinable("1018", "1023"));
    let pairs: Vec<_> = c.not_combinable_pairs().collect();
    assert_eq!(pairs.len(), 3);
    for (a, b) in pairs {
        assert!(c.find(a).is_some() && c.find(b).is_some(), "{a} {b}");
    }
}

/// `ui/src/bridge/mock/mock-school.test.ts` holds the mock to the same rows.
#[test]
fn the_view_names_what_the_dialog_shows() {
    let view = catalogue().view();
    let row = |list: &[VakRow], code: &str| list.iter().find(|v| v.code == code).unwrap().clone();
    let bio = row(&view.havo_vwo, "1018");
    assert_eq!(bio.schoolsoorten, ["Havo", "Vwo", "Gymnasium"]);
    assert_eq!(
        (bio.vanaf, bio.laatste_examenjaar, bio.extra),
        (None, None, false)
    );
    assert_eq!(row(&view.havo_vwo, "1010").laatste_examenjaar, Some(2018));
    assert!(row(&view.havo_vwo, "1169").extra);
    assert!(row(&view.vmbo, "0191").schoolsoorten.contains(&"Vmbo-tl"));
    assert_eq!(view.niet_combineerbaar.len(), 3);
    let json = serde_json::to_value(&view).unwrap();
    assert_eq!(json["bron"]["geldigVanaf"], "2026-10-22");
    assert!(json["havoVwo"][0].get("laatsteExamenjaar").is_some());
}
