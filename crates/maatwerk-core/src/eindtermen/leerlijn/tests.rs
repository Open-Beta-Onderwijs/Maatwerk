// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;

use super::super::testdata::*;
use super::*;

fn places(lijst: &Lijst, plan: &Leerlijn) -> Vec<(String, String, bool)> {
    plaatsen(lijst, plan)
        .into_iter()
        .map(|p| (p.hoofdstuk, p.item, p.herhaling))
        .collect()
}

fn plan(hoofdstukken: &[(&str, u8, &[&str])]) -> Leerlijn {
    let mut out = leerlijn_json();
    out["hoofdstukken"] = hoofdstukken
        .iter()
        .enumerate()
        .map(|(i, (jaar, p, items))| {
            json!({ "id": format!("hs-{i}"), "jaarlaag": jaar, "periodes": [p], "items": items })
        })
        .collect();
    Leerlijn::read(&out).unwrap()
}

#[test]
fn the_first_place_in_time_is_the_introductie() {
    let row = |h: &str, i: &str, r| (h.to_owned(), i.to_owned(), r);
    // The file has the examentraining of year 6 first; the order is that of the years. All of
    // domein C comes back there because of the kettingregel (C2) in year 4.
    assert_eq!(
        places(&lijst(), &leerlijn()),
        [
            row("hs-1", "ow-ketting", false),
            row("hs-2", "ow-merk", false),
            row("hs-3", C, true),
            row("hs-3", "ow-raak", true),
        ]
    );
}

#[test]
fn what_holds_an_item_and_a_part_of_it_count_as_the_same() {
    let herhaling = |p: &Leerlijn| -> Vec<bool> {
        plaatsen(&lijst(), p)
            .into_iter()
            .map(|p| p.herhaling)
            .collect()
    };
    for (earlier, later, expected) in [
        ("ow-ketting", "ow-ketting", true),
        (C2, "ow-ketting", true),
        (C, "ow-ketting", true),
        ("ow-ketting", C, true),
        ("ow-ketting", C2, true),
        ("ow-ketting", "ow-raak", false),
        (C1, C2, false),
        (B, C, false),
        ("dom-1", "ow-merk", true),
        ("ow-merk", "sub-2", false),
    ] {
        let one = plan(&[("4", 1, &[earlier]), ("4", 2, &[later])]);
        assert_eq!(herhaling(&one), [false, expected], "{earlier} {later}");
        // The place within one hoofdstuk counts too.
        assert_eq!(
            herhaling(&plan(&[("4", 1, &[earlier, later])])),
            [false, expected]
        );
    }
    // Two in one jaarlaag and periode: the order of the list.
    let p = plan(&[
        ("5", 1, &["ow-raak"]),
        ("4", 2, &["ow-raak"]),
        ("4", 2, &["ow-raak"]),
    ]);
    let order: Vec<_> = places(&lijst(), &p)
        .into_iter()
        .map(|x| (x.0, x.2))
        .collect();
    let row = |h: &str, r| (h.to_owned(), r);
    assert_eq!(
        order,
        [row("hs-1", false), row("hs-2", true), row("hs-0", true)]
    );
}

#[test]
fn unknown_and_archived_items_are_not_drawn_and_do_not_count() {
    let mut l = lijst();
    l.onderwerpen[0].archief = true;
    l.domeinen[0].archief = true;
    let p = plan(&[("4", 1, &["ow-ketting", "ow-weg", "ow-merk", "sub-1", C])]);
    let row = places(&l, &p);
    assert_eq!(row, [("hs-0".to_owned(), C.to_owned(), false)]);
}

/// Review M5.4 m4: it ended the app.
#[test]
fn an_onderwerp_under_itself_is_not_drawn() {
    let mut l = lijst();
    l.onderwerpen[0].onder = "ow-ketting".into();
    l.onderwerpen[1].onder = "ow-merk".into();
    let p = plan(&[("4", 1, &["ow-ketting", "ow-raak", "ow-merk"])]);
    let row = places(&l, &p);
    assert_eq!(row, [("hs-0".to_owned(), "ow-merk".to_owned(), false)]);
}

#[test]
fn not_planned_yet_goes_by_onderwerp_and_else_by_subdomein() {
    let l = lijst();
    let of = |p: &Leerlijn| niet_ingepland(&l, p, "Vwo");
    let empty = of(&plan(&[]));
    // C1 and C2 show by their onderwerpen, B1 (none) by itself, the own ones last.
    assert!(empty.contains(&B1.to_owned()));
    assert!(!empty.contains(&C1.to_owned()) && !empty.contains(&B.to_owned()));
    assert_eq!(empty[empty.len() - 2..], ["ow-merk", "sub-2"]);
    let at = |id: &str| empty.iter().position(|x| x == id).unwrap();
    assert!(at(B1) < at("ow-raak") && at("ow-raak") < at("ow-ketting"));
    // A planned domein plans what is under it, a planned onderwerp only itself.
    let some = of(&plan(&[("4", 1, &[C]), ("4", 2, &["ow-merk"])]));
    let rest: Vec<_> = empty
        .iter()
        .filter(|x| !some.contains(x))
        .cloned()
        .collect();
    assert!(rest.contains(&"ow-raak".to_owned()) && rest.contains(&"ow-merk".to_owned()));
    assert!(some.contains(&"sub-2".to_owned()) && some.contains(&B1.to_owned()));
}

#[test]
fn a_vak_without_a_programme_has_only_its_own_domeinen() {
    let mut p = plan(&[]);
    p.programma = None;
    assert_eq!(niet_ingepland(&lijst(), &p, "Vwo"), ["ow-merk", "sub-2"]);
}
