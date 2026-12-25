// SPDX-License-Identifier: AGPL-3.0-or-later

//! Filling a list from elsewhere: the shipped suggestions (M5 decisions 39, 104, 112), another list
//! (decisions 44, 46, 105), and the split of gl and tl (decision 109). What comes in gets its own
//! id; the first origin stays in `herkomst`.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use super::bestand::{EigenDomein, Leerlijn, Lijst, Onderwerp, new_id};
use super::onderwerpen::Suggestie;
use crate::error::{Error, Result};

/// Loads the chosen suggestions of `aangeboden`, those the window showed. One that the list has is
/// left alone, one in the archive comes back with its links, and one left unticked is remembered.
pub fn laad(lijst: &mut Lijst, aangeboden: &[Suggestie], gekozen: &BTreeSet<String>) -> Result<()> {
    for s in aangeboden {
        let known = lijst
            .onderwerpen
            .iter()
            .position(|o| o.bron.as_deref() == Some(&s.id));
        let chosen = gekozen.contains(&s.id);
        match (known, chosen) {
            (None, false) => lijst.afgehandeld.entry(s.id.clone()).or_default().nieuw = true,
            (Some(_), false) => {}
            (Some(at), true) if lijst.onderwerpen[at].archief => {
                // Its place may be gone: moved to an own subdomein that is in the archive too.
                let hidden = |id: &str| lijst.eigen_items().any(|d| d.id == id && d.archief);
                if hidden(&lijst.onderwerpen[at].onder) {
                    lijst.onderwerpen[at].onder.clone_from(&s.onder);
                }
                lijst.onderwerpen[at].archief = false;
            }
            (Some(_), true) => {}
            (None, true) => lijst.onderwerpen.push(Onderwerp {
                id: new_id("ow")?,
                onder: s.onder.clone(),
                naam: s.naam.clone(),
                bron: Some(s.id.clone()),
                ..Onderwerp::default()
            }),
        }
        if chosen && let Some(a) = lijst.afgehandeld.get_mut(&s.id) {
            a.nieuw = false;
            if *a == Default::default() {
                lijst.afgehandeld.remove(&s.id);
            }
        }
    }
    Ok(())
}

/// One onderwerp or own domein to copy.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TeKopieren {
    pub id: String,
    /// Where an onderwerp goes in the target. Not for an own domein, which goes as a whole.
    pub onder: Option<String>,
}

fn copy_of(o: &Onderwerp, onder: &str) -> Result<Onderwerp> {
    Ok(Onderwerp {
        id: new_id("ow")?,
        onder: onder.to_owned(),
        naam: o.naam.clone(),
        herkomst: Some(o.sleutel().to_owned()),
        ..Onderwerp::default()
    })
}

/// Puts a copy of `o` under `onder`, unless the list has "the same" one: that comes out of the
/// archive when it was there.
fn neem_over(doel: &mut Lijst, o: &Onderwerp, onder: &str) -> Result<()> {
    match doel
        .onderwerpen
        .iter_mut()
        .find(|x| x.sleutel() == o.sleutel())
    {
        Some(same) if same.archief => {
            same.archief = false;
            onder.clone_into(&mut same.onder);
        }
        Some(_) => {}
        None => doel.onderwerpen.push(copy_of(o, onder)?),
    }
    Ok(())
}

/// The own domein or subdomein of `list` that is "the same" as `d`, made when it is not there.
fn zelfde_domein<'a>(
    list: &'a mut Vec<EigenDomein>,
    d: &EigenDomein,
    prefix: &str,
) -> Result<&'a mut EigenDomein> {
    let at = match list.iter().position(|x| x.sleutel() == d.sleutel()) {
        Some(at) => at,
        None => {
            list.push(EigenDomein {
                id: new_id(prefix)?,
                naam: d.naam.clone(),
                herkomst: Some(d.sleutel().to_owned()),
                ..EigenDomein::default()
            });
            list.len() - 1
        }
    };
    list[at].archief = false;
    Ok(&mut list[at])
}

fn neem_domein_over(doel: &mut Lijst, bron: &Lijst, d: &EigenDomein) -> Result<()> {
    // Per leaf of the source: the id it has in the target.
    let mut leaves: Vec<(&str, String)> = Vec::new();
    let into = zelfde_domein(&mut doel.domeinen, d, "dom")?;
    let into_id = into.id.clone();
    for sub in d.subs().iter().filter(|s| !s.archief) {
        let subs = into.subdomeinen.get_or_insert_default();
        leaves.push((&sub.id, zelfde_domein(subs, sub, "sub")?.id.clone()));
    }
    // Onderwerpen directly under the domein: under its first subdomein when it has any by now, as
    // when a first subdomein is added.
    let first = into
        .subs()
        .iter()
        .find(|s| !s.archief)
        .map(|s| s.id.clone());
    if let Some(first) = &first {
        for o in doel.onderwerpen.iter_mut().filter(|o| o.onder == into_id) {
            o.onder.clone_from(first);
        }
    }
    leaves.push((&d.id, first.unwrap_or(into_id)));
    for (from, to) in leaves {
        for o in bron
            .onderwerpen
            .iter()
            .filter(|o| !o.archief && o.onder == from)
        {
            neem_over(doel, o, &to)?;
        }
    }
    Ok(())
}

/// "Kopieer onderwerpen van …": copies what was chosen from `bron` into `doel`. `kent` says
/// whether an item can hold onderwerpen in the target's programmes.
pub fn kopieer(
    doel: &mut Lijst,
    bron: &Lijst,
    wat: &[TeKopieren],
    kent: impl Fn(&str) -> bool,
) -> Result<()> {
    let gone = || Error::InvalidArgument {
        message: "Een gekozen onderwerp staat niet meer in de lijst. Open het venster opnieuw."
            .into(),
    };
    for item in wat {
        if let Some(d) = bron.domeinen.iter().find(|d| d.id == item.id && !d.archief) {
            neem_domein_over(doel, bron, d)?;
            continue;
        }
        let o = bron
            .onderwerpen
            .iter()
            .find(|o| o.id == item.id && !o.archief)
            .ok_or_else(gone)?;
        let onder = item.onder.as_deref().unwrap_or(&o.onder);
        let own = doel
            .eigen_items()
            .any(|d| d.id == onder && !d.archief && d.subs().is_empty());
        if !own && !kent(onder) {
            return Err(Error::InvalidArgument {
                message: format!("Kies eerst onder welk subdomein \"{}\" komt.", o.naam),
            });
        }
        neem_over(doel, o, onder)?;
    }
    Ok(())
}

/// The list of tl out of the shared one: everything that is not archived, under new ids. Exams and
/// opdrachten keep their ids, which are "the same" as these.
pub(super) fn splits_lijst(gl: &Lijst, id: String) -> Result<Lijst> {
    let mut tl = Lijst {
        id,
        vak: gl.vak.clone(),
        schoolsoorten: vec!["Vmbo-tl".to_owned()],
        ..Lijst::default()
    };
    for d in gl.domeinen.iter().filter(|d| !d.archief) {
        neem_domein_over(&mut tl, gl, d)?;
    }
    for o in gl.onderwerpen.iter().filter(|o| !o.archief) {
        // Those under an own domein came along with it.
        if !gl.eigen_items().any(|d| d.id == o.onder) {
            neem_over(&mut tl, o, &o.onder)?;
        }
    }
    // "Bereidt voor op" is about the same programme here, unlike in a copy between schoolsoorten.
    for o in &mut tl.onderwerpen {
        if let Some(from) = gl.onderwerpen.iter().find(|x| x.sleutel() == o.sleutel()) {
            o.bereidt_voor_op.clone_from(&from.bereidt_voor_op);
        }
    }
    Ok(tl)
}

/// A leerlijn of tl out of the shared one, with the ids of `tl` in it.
pub(super) fn splits_leerlijn(
    gl: &Leerlijn,
    van: &Lijst,
    tl: &Lijst,
    id: String,
) -> Result<Leerlijn> {
    let keys: BTreeMap<&str, &str> = (tl.eigen_items().map(|d| (d.sleutel(), d.id.as_str())))
        .chain(tl.onderwerpen.iter().map(|o| (o.sleutel(), o.id.as_str())))
        .collect();
    let sleutel = |id: &str| -> Option<&str> {
        let own = van.eigen_items().find(|d| d.id == id);
        own.map(EigenDomein::sleutel).or_else(|| {
            let o = van.onderwerpen.iter().find(|o| o.id == id);
            o.map(Onderwerp::sleutel)
        })
    };
    let mut out = gl.clone();
    out.id = id;
    out.schoolsoorten = vec!["Vmbo-tl".to_owned()];
    out.rest.remove("_meta");
    for h in &mut out.hoofdstukken {
        h.id = new_id("hs")?;
        // What is archived did not come along.
        h.items = std::mem::take(&mut h.items)
            .into_iter()
            .filter_map(|item| match sleutel(&item) {
                Some(key) => keys.get(key).map(|id| (*id).to_owned()),
                None => Some(item),
            })
            .collect();
    }
    Ok(out)
}

#[cfg(test)]
mod tests;
