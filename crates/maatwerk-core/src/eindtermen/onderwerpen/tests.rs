// SPDX-License-Identifier: AGPL-3.0-or-later

use std::collections::HashSet;

use super::*;
use crate::eindtermen::catalogue::{Domein, Examen, catalogue};

/// Where onderwerpen can hang (M5 decision 37): the subdomeinen, and the domeinen without any.
fn plaatsen(programma: &str) -> Vec<Domein<'static>> {
    let p = catalogue()
        .programmas
        .iter()
        .find(|p| p.id == programma)
        .unwrap_or_else(|| panic!("{programma} is not in the catalogue"));
    let schoolsoort = if p.soorten == ["havo"] { "Havo" } else { "Vwo" };
    p.domeinen(schoolsoort)
        .into_iter()
        .flat_map(|d| match d.subdomeinen.is_empty() {
            true => vec![d],
            false => d.subdomeinen,
        })
        .collect()
}

#[test]
fn names_its_source() {
    let bron = &suggesties().bron;
    assert_eq!(bron.syllabi, [2027, 2028]);
    assert_eq!(
        bron.vermelding,
        "De namen van de onderwerpen zijn van Maatwerk. De nummers verwijzen naar de syllabi \
         centraal examen 2027 en 2028 van het College voor Toetsen en Examens (examenblad.nl). \
         Het CvTE is niet betrokken bij Maatwerk."
    );
}

#[test]
fn every_suggestion_has_a_place_and_an_id_of_its_own() {
    let mut ids = HashSet::new();
    for lijst in &suggesties().lijsten {
        let plaatsen = plaatsen(&lijst.programma);
        for o in &lijst.onderwerpen {
            assert!(ids.insert(&o.id), "{} twice", o.id);
            assert!(o.id.starts_with(&lijst.programma), "{}", o.id);
            assert!((1..=40).contains(&o.naam.chars().count()), "{}", o.naam);
            let plaats = plaatsen.iter().find(|d| d.id == o.onder);
            let code = plaats.unwrap_or_else(|| panic!("{}: no place", o.id)).code;
            for item in &o.syllabus {
                assert_eq!(item.split_once('.').map(|(c, _)| c), Some(code), "{}", o.id);
            }
        }
    }
}

#[test]
fn every_part_of_the_centraal_examen_but_the_skills_has_suggestions() {
    for lijst in &suggesties().lijsten {
        for d in plaatsen(&lijst.programma) {
            let has = lijst.onderwerpen.iter().any(|o| o.onder == d.id);
            let needed = d.examen != Some(Examen::Se) && !d.code.starts_with('A');
            assert!(has || !needed, "{} {}", lijst.programma, d.code);
        }
    }
}

#[test]
fn a_programme_without_a_list_has_no_suggestions() {
    assert!(suggesties().voor("nederlands-vwo").is_empty());
    for lijst in &suggesties().lijsten {
        assert_eq!(suggesties().voor(&lijst.programma), lijst.onderwerpen);
    }
}
