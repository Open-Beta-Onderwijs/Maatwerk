// SPDX-License-Identifier: AGPL-3.0-or-later

//! What follows from the plan of a leerlijn (M5 decision 48): which place of an onderwerp is its
//! Introductie and which a Herhaling, and what is not planned yet. Neither is stored.

use std::collections::BTreeSet;

use serde::Serialize;

use super::bestand::{Leerlijn, Lijst};
use super::catalogue::{catalogue, items};

/// One item in one hoofdstuk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Plaats {
    /// The id of the hoofdstuk.
    pub hoofdstuk: String,
    pub item: String,
    pub herhaling: bool,
}

/// What holds an item: an onderwerp its subdomein and domein, a subdomein its domein.
fn houders<'a>(lijst: &'a Lijst, id: &'a str) -> Vec<&'a str> {
    let parent = |id: &str| -> Option<&'a str> {
        if let Some(o) = lijst.onderwerpen.iter().find(|o| o.id == id) {
            return Some(&o.onder);
        }
        lijst
            .ouder_van(id)
            .or_else(|| items().get(id).and_then(|i| i.ouder))
    };
    let mut out = Vec::new();
    let mut at = parent(id);
    while let Some(p) = at.filter(|p| !out.contains(p)) {
        out.push(p);
        at = parent(p);
    }
    out
}

/// Whether an item can be drawn: known, and not archived (nor what holds it).
fn zichtbaar(lijst: &Lijst, id: &str) -> bool {
    // Only a domein or subdomein holds something, so an onderwerp under itself ends here.
    let domein = |id: &str| match lijst.eigen_items().find(|d| d.id == id) {
        Some(d) => {
            let ouder = lijst.ouder_van(id);
            !d.archief
                && !lijst
                    .domeinen
                    .iter()
                    .any(|d| ouder == Some(&d.id) && d.archief)
        }
        None => items().contains_key(id),
    };
    match lijst.onderwerpen.iter().find(|o| o.id == id) {
        Some(o) => !o.archief && domein(&o.onder),
        None => domein(id),
    }
}

/// The items of the plan in the order of jaarlaag, first periode and place. An item is a
/// Herhaling when it, what holds it, or a part of it came earlier. What cannot be drawn is left
/// out; it stays in the file.
pub fn plaatsen(lijst: &Lijst, leerlijn: &Leerlijn) -> Vec<Plaats> {
    let mut hoofdstukken: Vec<_> = leerlijn.hoofdstukken.iter().collect();
    hoofdstukken.sort_by_key(|h| (h.jaarlaag.as_str(), h.periodes.first().copied()));
    let mut earlier: Vec<(&str, Vec<&str>)> = Vec::new();
    let mut out = Vec::new();
    for h in hoofdstukken {
        for id in h.items.iter().filter(|id| zichtbaar(lijst, id)) {
            let up = houders(lijst, id);
            let herhaling = earlier
                .iter()
                .any(|(e, e_up)| e == id || up.contains(e) || e_up.contains(&id.as_str()));
            earlier.push((id, up));
            out.push(Plaats {
                hoofdstuk: h.id.clone(),
                item: id.clone(),
                herhaling,
            });
        }
    }
    out
}

/// "Nog niet ingepland", in the order of the programme and then of the own domeinen: per
/// subdomein (or domein without) its onderwerpen without a place, or itself when it has none.
/// What a planned item holds is planned.
pub fn niet_ingepland(lijst: &Lijst, leerlijn: &Leerlijn, schoolsoort: &str) -> Vec<String> {
    let planned: BTreeSet<String> = plaatsen(lijst, leerlijn)
        .into_iter()
        .map(|p| p.item)
        .collect();
    let has_place =
        |id: &str| planned.contains(id) || houders(lijst, id).iter().any(|p| planned.contains(*p));
    let mut out = Vec::new();
    for leaf in bladen(lijst, leerlijn.programma.as_deref(), schoolsoort) {
        let mut under = lijst
            .onderwerpen
            .iter()
            .filter(|o| !o.archief && o.onder == leaf)
            .peekable();
        if under.peek().is_none() && !has_place(leaf) {
            out.push(leaf.to_owned());
        }
        out.extend(under.filter(|o| !has_place(&o.id)).map(|o| o.id.clone()));
    }
    out
}

/// The subdomeinen, and domeinen without, of a programme and of the own domeinen.
fn bladen<'a>(lijst: &'a Lijst, programma: Option<&str>, schoolsoort: &str) -> Vec<&'a str> {
    let mut out = Vec::new();
    let official = catalogue()
        .programmas
        .iter()
        .find(|p| Some(p.id.as_str()) == programma);
    for d in official.map_or_else(Vec::new, |p| p.domeinen(schoolsoort)) {
        if d.subdomeinen.is_empty() {
            out.push(d.id);
        }
        out.extend(d.subdomeinen.iter().map(|s| s.id));
    }
    for d in lijst.domeinen.iter().filter(|d| !d.archief) {
        let mut subs = d.subs().iter().filter(|s| !s.archief).peekable();
        if subs.peek().is_none() {
            out.push(&d.id);
        }
        out.extend(subs.map(|s| s.id.as_str()));
    }
    out
}

#[cfg(test)]
mod tests;
