// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;

use super::super::catalogue::catalogue;
use super::super::onderwerpen::suggesties;
use super::super::testdata::*;
use super::*;

const NOW: (u16, u16) = (2027, 2029);

fn programma(id: &str) -> &'static Programma {
    let mut all = catalogue().programmas.iter();
    all.find(|p| p.id == id).unwrap()
}

/// Three suggestions of wiskunde B vwo.
fn shipped() -> Suggesties {
    let of = |id: &str, vanaf: Option<u16>, tm: Option<u16>| json!({ "id": id, "onder": C2, "naam": id, "syllabus": [], "vanaf": vanaf, "tm": tm });
    serde_json::from_value(json!({
        "bron": { "vermelding": "", "syllabi": [] },
        "lijsten": [{ "programma": "wiskunde-b-vwo", "onderwerpen": [
            of("wiskunde-b-vwo-044", None, None),
            of("s-nieuw", None, None),
            of("s-later", Some(2032), None),
        ] }]
    }))
    .unwrap()
}

fn of(lijst: &Lijst, s: &Suggesties) -> Vec<Melding> {
    meldingen(lijst, &[programma("wiskunde-b-vwo")], s, "Vwo", NOW)
}

fn nieuw(id: &str) -> Melding {
    Melding::Nieuw { id: id.into() }
}

#[test]
fn nieuw_is_what_the_sectie_did_not_load_or_refuse() {
    let s = shipped();
    // s-later is not for the cohorts of now.
    assert_eq!(of(&lijst(), &s), [nieuw("s-nieuw")]);
    let mut l = lijst();
    l.afgehandeld.entry("s-nieuw".into()).or_default().nieuw = true;
    assert_eq!(of(&l, &s), []);
    // Nothing loaded yet: there is the button to load, not a badge for each.
    let mut l = lijst();
    l.onderwerpen[0].bron = None;
    assert_eq!(of(&l, &s), []);
    // Everything refused once also counts as started.
    l.afgehandeld.entry("s-nieuw".into()).or_default().nieuw = true;
    assert_eq!(of(&l, &s), [nieuw("wiskunde-b-vwo-044")]);
}

#[test]
fn vervalt_until_it_is_handled_for_that_examenjaar() {
    let mut s = shipped();
    let id = "wiskunde-b-vwo-044";
    s.lijsten[0].onderwerpen[0].tm = Some(2028);
    let vervalt = Melding::Vervalt {
        id: id.into(),
        onderwerp: Some("ow-ketting".into()),
        tm: 2028,
    };
    assert_eq!(of(&lijst(), &s), [vervalt, nieuw("s-nieuw")]);
    let mut l = lijst();
    l.afgehandeld.entry(id.into()).or_default().tm = Some(2028);
    assert_eq!(of(&l, &s), [nieuw("s-nieuw")]);
    // Another year in a later catalogue: it is there again.
    s.lijsten[0].onderwerpen[0].tm = Some(2027);
    assert_eq!(of(&l, &s).len(), 2);
    // An archived one asks nothing.
    l.onderwerpen[0].archief = true;
    assert_eq!(of(&l, &s), [nieuw("s-nieuw")]);
}

#[test]
fn a_programme_that_ends_gives_a_badge_per_domein() {
    let p = programma("wiskunde-vmbo");
    let mut l = Lijst::default();
    let all = meldingen(&l, &[p], suggesties(), "Vmbo-kb", NOW);
    let domeinen = p.domeinen("Vmbo-kb");
    assert_eq!(all.len(), domeinen.len());
    assert!(
        matches!(&all[0], Melding::Vervalt { id, onderwerp: None, tm: 2029 } if id == domeinen[0].id)
    );
    l.afgehandeld.entry(domeinen[0].id.into()).or_default().tm = Some(2029);
    let left = meldingen(&l, &[p], suggesties(), "Vmbo-kb", NOW);
    assert_eq!(left, all[1..]);
}
