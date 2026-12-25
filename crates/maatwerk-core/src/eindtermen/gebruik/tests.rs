// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;

use super::super::testdata::*;
use super::*;
use crate::storage::Expect;

/// A list, its leerlijn, two exams in two years and an opdracht.
fn filled() -> (tempfile::TempDir, Storage) {
    let (t, s) = setup();
    put(&s, LIJST, lijst_json());
    put(&s, LEERLIJN, leerlijn_json());
    let mut e = exam("e1", json!({ "onderwerpen": ["ow-raak", "ow-raak", C2] }));
    let mut second = e["questions"][0].clone();
    second["id"] = "q2".into();
    e["questions"].as_array_mut().unwrap().push(second);
    put(&s, "2025-2026/exams/e1.json", e);
    let e = exam("e2", json!({ "onderwerpen": ["ow-raak"] }));
    put(&s, "2026-2027/exams/e2.json", e);
    let o = opdracht("o1", "1025", json!(["ow-merk", "ow-raak"]));
    put(&s, "opdrachten/o1/opdracht.json", o);
    (t, s)
}

#[test]
fn the_use_is_counted_over_years_opdrachten_and_leerlijnen() {
    let (_t, s) = filled();
    let all = gebruik(&s).unwrap();
    assert!(all.compleet);
    let raak = &all.per_id["ow-raak"];
    assert_eq!((raak.toetsen, raak.vragen, raak.opdrachten), (2, 3, 1));
    assert_eq!(
        raak.leerlijn,
        [InLeerlijn {
            lijst: "1025_vwo".into(),
            programma: Some("wiskunde-b-vwo".into()),
            jaarlaag: "6".into(),
            periodes: vec![3],
            hoofdstuk: Some("Examentraining".into()),
        }]
    );
    assert_eq!(all.per_id[C2].vragen, 2);
    assert!(all.houdt("ow-raak") && !all.houdt("sub-2"));
}

#[test]
fn a_file_that_cannot_be_read_keeps_everything() {
    let (_t, s) = filled();
    let path = s.physical_path(&rel("2025-2026/exams/e1.json")).unwrap();
    std::fs::write(path, b"half").unwrap();
    let all = gebruik(&s).unwrap();
    assert!(!all.compleet && all.houdt("sub-2"));
}

#[test]
fn in_use_goes_to_the_archive_and_the_rest_is_deleted() {
    let used = |list: &'static [&str]| move |id: &str| list.contains(&id);
    let mut l = lijst();
    assert_eq!(
        verwijder(&mut l, "ow-raak", &used(&["ow-raak"])),
        Some(Verwijderd::Archief)
    );
    assert!(l.onderwerpen[1].archief);
    assert_eq!(l.naam_van("ow-raak"), Some("Raaklijnen"));
    assert_eq!(
        verwijder(&mut l, "ow-raak", &used(&[])),
        None,
        "already gone"
    );
    // Deleting a loaded suggestion does not bring its badge back.
    assert_eq!(
        verwijder(&mut l, "ow-ketting", &used(&[])),
        Some(Verwijderd::Weg)
    );
    assert_eq!(l.naam_van("ow-ketting"), None);
    assert!(l.afgehandeld["wiskunde-b-vwo-044"].nieuw);
    assert_eq!(verwijder(&mut l, "ow-niets", &used(&[])), None);
}

#[test]
fn an_own_domein_goes_with_what_is_under_it() {
    let used = |list: &'static [&str]| move |id: &str| list.contains(&id);
    // Nothing links it: all of it is deleted.
    let mut l = lijst();
    assert_eq!(
        verwijder(&mut l, "dom-1", &used(&[])),
        Some(Verwijderd::Weg)
    );
    assert!(l.domeinen.is_empty());
    assert_eq!(l.onderwerpen.len(), 2);
    // One onderwerp is in use: that, its subdomein and the domein stay in the archive.
    let mut l = lijst();
    assert_eq!(
        verwijder(&mut l, "dom-1", &used(&["ow-merk"])),
        Some(Verwijderd::Archief)
    );
    assert!(l.domeinen[0].archief);
    let subs: Vec<_> = l.domeinen[0]
        .subs()
        .iter()
        .map(|s| (s.id.as_str(), s.archief))
        .collect();
    assert_eq!(subs, [("sub-1", true)]);
    assert!(l.onderwerpen[2].archief);
    // One subdomein: the domein stays as it is.
    let mut l = lijst();
    assert_eq!(
        verwijder(&mut l, "sub-2", &used(&[])),
        Some(Verwijderd::Weg)
    );
    assert!(!l.domeinen[0].archief && l.domeinen[0].subs().len() == 1);
    // The leerlijn links a subdomein itself.
    assert_eq!(
        verwijder(&mut l, "sub-1", &used(&["sub-1"])),
        Some(Verwijderd::Archief)
    );
    assert_eq!(l.onderwerpen.len(), 2, "its onderwerp had no links");
}

/// The guard under the commit lock: a stale page cannot drop what a colleague just linked.
#[test]
fn a_write_never_drops_an_id_in_use() {
    let (_t, s) = filled();
    let write = |f: &dyn Fn(&mut Value)| {
        let mut v = lijst_json();
        f(&mut v);
        s.write_json(&rel(LIJST), &v, Expect::Any)
    };
    let err = write(&|v| drop(v["onderwerpen"].as_array_mut().unwrap().remove(1))).unwrap_err();
    assert_eq!(err.code(), "edit_locked");
    assert!(
        err.to_string().contains("\"Raaklijnen\" is in gebruik"),
        "{err}"
    );
    write(&|v| v["onderwerpen"][1]["archief"] = true.into()).unwrap();
    // `sub-2` is not used.
    let subs = "/domeinen/0/subdomeinen";
    write(&|v| {
        drop(
            v.pointer_mut(subs)
                .unwrap()
                .as_array_mut()
                .unwrap()
                .remove(1),
        )
    })
    .unwrap();
}

/// Review M5.4 m3: a list with one bad field still guards the ids it has.
#[test]
fn a_list_with_another_shape_keeps_its_ids_in_use() {
    let (_t, s) = filled();
    let mut odd = lijst_json();
    odd["onderwerpen"][0]["naam"] = 5.into();
    let sealed = s.codec().seal(&rel(LIJST), odd.to_string().as_bytes());
    std::fs::write(s.physical_path(&rel(LIJST)).unwrap(), sealed.unwrap()).unwrap();
    let mut empty = lijst_json();
    empty["onderwerpen"] = json!([]);
    let err = s.write_json(&rel(LIJST), &empty, Expect::Any).unwrap_err();
    assert_eq!(err.code(), "edit_locked");
    // Repairing the field is free.
    put(&s, LIJST, lijst_json());
}

#[test]
fn onderwerpen_and_hoofdstukken_per_vak() {
    let (_t, s) = filled();
    let counts = per_vak(&s).unwrap();
    assert_eq!(
        counts.into_iter().collect::<Vec<_>>(),
        [("1025".to_owned(), (4, 3))]
    );
}
