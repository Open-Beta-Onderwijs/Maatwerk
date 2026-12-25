// SPDX-License-Identifier: AGPL-3.0-or-later

use super::super::testdata::*;
use super::*;

fn suggestie(id: &str) -> Suggestie {
    Suggestie {
        id: id.into(),
        onder: C2.into(),
        naam: format!("Naam {id}"),
        syllabus: vec![],
        vanaf: None,
        tm: None,
    }
}

fn set(ids: &[&str]) -> BTreeSet<String> {
    ids.iter().map(|s| (*s).to_owned()).collect()
}

fn leeg() -> Lijst {
    Lijst {
        id: "1025_havo".into(),
        ..Lijst::default()
    }
}

#[test]
fn loading_gives_own_ids_and_remembers_what_is_left() {
    let mut l = leeg();
    let offered = ["s1", "s2"].map(suggestie);
    laad(&mut l, &offered, &set(&["s1"])).unwrap();
    assert_eq!(l.onderwerpen.len(), 1);
    let first = l.onderwerpen[0].clone();
    assert!(first.id.starts_with("ow-"));
    assert_eq!(
        (first.naam.as_str(), first.bron.as_deref()),
        ("Naam s1", Some("s1"))
    );
    assert!(l.afgehandeld["s2"].nieuw);
    // Again, now with the other: the first is left alone, also when it is unticked.
    l.onderwerpen[0].naam = "Onze naam".into();
    laad(&mut l, &offered, &set(&["s2"])).unwrap();
    assert_eq!(l.onderwerpen.len(), 2);
    assert_eq!(l.onderwerpen[0].naam, "Onze naam");
    assert!(l.afgehandeld.is_empty());
}

#[test]
fn loading_an_archived_one_brings_it_back_with_its_id() {
    let mut l = lijst();
    l.onderwerpen[0].archief = true;
    l.onderwerpen[0].onder = "sub-1".into();
    l.domeinen[0].subdomeinen.as_mut().unwrap()[0].archief = true;
    laad(
        &mut l,
        &[suggestie("wiskunde-b-vwo-044")],
        &set(&["wiskunde-b-vwo-044"]),
    )
    .unwrap();
    let back = &l.onderwerpen[0];
    assert_eq!((back.id.as_str(), back.archief), ("ow-ketting", false));
    assert_eq!(back.onder, C2, "its own place is in the archive");
}

fn wat(id: &str, onder: Option<&str>) -> TeKopieren {
    TeKopieren {
        id: id.into(),
        onder: onder.map(str::to_owned),
    }
}

#[test]
fn a_copy_is_the_same_onderwerp_under_its_own_id() {
    let mut doel = leeg();
    let kent = |id: &str| id == "h1";
    kopieer(
        &mut doel,
        &lijst(),
        &[wat("ow-ketting", Some("h1")), wat("ow-merk", Some("h1"))],
        kent,
    )
    .unwrap();
    let [a, b] = &doel.onderwerpen.clone()[..] else {
        panic!("{doel:?}")
    };
    assert_ne!(a.id, "ow-ketting");
    assert_eq!(
        (a.herkomst.as_deref(), &a.bron),
        (Some("ow-ketting"), &None)
    );
    // A copy of a copy names the first one.
    assert_eq!(b.herkomst.as_deref(), Some("ow-elders"));
    assert!(b.bereidt_voor_op.is_empty());
    // A second time adds nothing.
    kopieer(&mut doel, &lijst(), &[wat("ow-merk", Some("h1"))], kent).unwrap();
    assert_eq!(doel.onderwerpen.len(), 2);
    // Back to the source: it has them already.
    let mut terug = lijst();
    kopieer(&mut terug, &doel, &[wat(&a.id, Some(C2))], |_| true).unwrap();
    assert_eq!(terug, lijst());
}

#[test]
fn an_onderwerp_needs_a_place_in_the_target() {
    let mut doel = leeg();
    let mut copy = |w: TeKopieren| kopieer(&mut doel, &lijst(), &[w], |_| false);
    let err = copy(wat("ow-ketting", None)).unwrap_err().to_string();
    assert!(
        err.contains("Kies eerst onder welk subdomein \"Kettingregel\""),
        "{err}"
    );
    let err = copy(wat("ow-weg", Some("x"))).unwrap_err().to_string();
    assert!(err.contains("staat niet meer in de lijst"), "{err}");
}

#[test]
fn an_own_domein_is_copied_as_a_whole() {
    let mut doel = leeg();
    kopieer(&mut doel, &lijst(), &[wat("dom-1", None)], |_| false).unwrap();
    let d = &doel.domeinen[0];
    assert_eq!(
        (d.naam.as_str(), d.herkomst.as_deref()),
        ("Basisvaardigheden", Some("dom-1"))
    );
    assert_eq!(d.subs().len(), 2);
    assert_eq!(doel.onderwerpen[0].onder, d.subs()[0].id);
    // Again after a new subdomein in the source: only that comes.
    let mut bron = lijst();
    let subs = bron.domeinen[0].subdomeinen.as_mut().unwrap();
    subs.push(EigenDomein {
        id: "sub-3".into(),
        naam: "Rekenen".into(),
        ..EigenDomein::default()
    });
    let before = doel.clone();
    kopieer(&mut doel, &bron, &[wat("dom-1", None)], |_| false).unwrap();
    assert_eq!(doel.domeinen.len(), 1);
    assert_eq!(doel.domeinen[0].subs()[..2], *before.domeinen[0].subs());
    assert_eq!(doel.domeinen[0].subs().len(), 3);
    assert_eq!(doel.onderwerpen, before.onderwerpen);
}

#[test]
fn a_split_takes_what_is_not_archived_and_the_plan_follows() {
    let mut gl = lijst();
    gl.onderwerpen[1].archief = true;
    let tl = splits_lijst(&gl, "0173_vmbo-tl".into()).unwrap();
    assert_eq!(tl.schoolsoorten, ["Vmbo-tl"]);
    assert_eq!(tl.onderwerpen.len(), 2);
    let sleutel = |l: &Lijst, naam: &str| {
        let o = l.onderwerpen.iter().find(|o| o.naam == naam).unwrap();
        (o.sleutel().to_owned(), o.bereidt_voor_op.clone())
    };
    for naam in ["Kettingregel", "Merkwaardige producten"] {
        assert_eq!(sleutel(&tl, naam), sleutel(&gl, naam));
    }
    let gl_ids: BTreeSet<&str> = gl.ids().collect();
    assert!(tl.ids().all(|id| !gl_ids.contains(id)));
    let plan = splits_leerlijn(&leerlijn(), &gl, &tl, "0173_vmbo-tl_x".into()).unwrap();
    // The catalogue item stays, the archived onderwerp is gone, the others have the new ids.
    assert_eq!(plan.hoofdstukken[0].items, [C]);
    assert_eq!(
        tl.naam_van(&plan.hoofdstukken[1].items[0]),
        Some("Kettingregel")
    );
    assert_eq!(
        tl.naam_van(&plan.hoofdstukken[2].items[0]),
        Some("Merkwaardige producten")
    );
    assert_ne!(plan.hoofdstukken[0].id, "hs-3");
}

/// Review M5.4 m6: only what is archived stays behind.
#[test]
fn a_split_keeps_what_was_handled_doubles_and_unknown_fields() {
    let mut gl = lijst();
    gl.rest.insert("later".into(), 1.into());
    gl.rest
        .insert("_meta".into(), serde_json::json!({ "rev": 7 }));
    gl.onderwerpen[1].rest.insert("uren".into(), 3.into());
    gl.domeinen[0].rest.insert("kleur".into(), "rood".into());
    // Two programmes of one list may each have a copy of the same onderwerp.
    gl.onderwerpen[0].herkomst = Some("ow-elders".into());
    gl.afgehandeld.entry(C.into()).or_default().tm = Some(2031);
    let tl = splits_lijst(&gl, "0173_vmbo-tl".into()).unwrap();
    assert_eq!(tl.onderwerpen.len(), 3);
    assert_eq!(tl.rest.len(), 1, "no _meta");
    assert_eq!(tl.onderwerpen[1].rest["uren"], 3);
    assert_eq!(tl.domeinen[0].rest["kleur"], "rood");
    assert_eq!(tl.afgehandeld[C].tm, Some(2031));
    // A copy has no `bron`; its suggestion is handled, so it is not "Nieuw" for tl.
    assert!(tl.onderwerpen.iter().all(|o| o.bron.is_none()));
    assert!(tl.afgehandeld["wiskunde-b-vwo-044"].nieuw);
    // Each place in the plan goes to its own copy.
    let plan = splits_leerlijn(&leerlijn(), &gl, &tl, "0173_vmbo-tl_x".into()).unwrap();
    let naam = |h: usize| tl.naam_van(&plan.hoofdstukken[h].items[0]);
    assert_eq!(naam(1), Some("Kettingregel"));
    assert_eq!(naam(2), Some("Merkwaardige producten"));
}
