// SPDX-License-Identifier: AGPL-3.0-or-later

//! The badges "Nieuw" and "Vervalt na examenjaar …" (M5 decisions 39, 41, 112): the shipped
//! catalogue against what the sectie has and has handled. An update of the app never changes a
//! list; a changed name, number or place gives no badge.

use serde::Serialize;

use super::bestand::{Lijst, Onderwerp};
use super::catalogue::Programma;
use super::onderwerpen::{Suggestie, Suggesties};

/// One badge that the voorzitter or secretaris can handle; `id` is the key for `afgehandeld`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "soort", rename_all = "lowercase")]
pub enum Melding {
    /// A suggestion that the sectie does not have.
    Nieuw { id: String },
    /// A domein that ends with its programme, or a suggestion that ends and that `onderwerp` of
    /// the sectie came from.
    Vervalt {
        id: String,
        onderwerp: Option<String>,
        tm: u16,
    },
}

/// Whether a suggestion holds in one of these examenjaren.
pub(super) fn geldt(s: &Suggestie, (eerste, laatste): (u16, u16)) -> bool {
    s.vanaf.is_none_or(|v| v <= laatste) && s.tm.is_none_or(|t| t >= eerste)
}

/// The onderwerpen that were loaded from suggestion `id`.
fn van<'a>(lijst: &'a Lijst, id: &'a str) -> impl Iterator<Item = &'a Onderwerp> {
    let of = move |o: &&Onderwerp| o.bron.as_deref() == Some(id);
    lijst.onderwerpen.iter().filter(of)
}

/// The badges of a list for `schoolsoort`, whose jaarlagen have `programmas` now, with the
/// examenjaren from the first to the last of them. "Nieuw" only when the sectie loaded or handled
/// something of that programme before: until then there is the button to load.
pub fn meldingen(
    lijst: &Lijst,
    programmas: &[&Programma],
    suggesties: &Suggesties,
    schoolsoort: &str,
    examenjaren: (u16, u16),
) -> Vec<Melding> {
    let handled = |id: &str| lijst.afgehandeld.get(id);
    let ends = |id: &str, tm: u16| handled(id).and_then(|a| a.tm) != Some(tm);
    let mut out = Vec::new();
    for programma in programmas {
        let suggested = suggesties.voor(&programma.id);
        let started = suggested
            .iter()
            .any(|s| van(lijst, &s.id).next().is_some() || handled(&s.id).is_some());
        for s in suggested {
            let mut loaded = van(lijst, &s.id).peekable();
            if loaded.peek().is_none() {
                let wanted = !handled(&s.id).is_some_and(|a| a.nieuw);
                if started && wanted && geldt(s, examenjaren) {
                    out.push(Melding::Nieuw { id: s.id.clone() });
                }
            } else if let Some(tm) = s.tm.filter(|tm| ends(&s.id, *tm)) {
                out.extend(loaded.filter(|o| !o.archief).map(|o| Melding::Vervalt {
                    id: s.id.clone(),
                    onderwerp: Some(o.id.clone()),
                    tm,
                }));
            }
        }
        if let Some(tm) = programma.tm {
            for d in programma.domeinen(schoolsoort) {
                if ends(d.id, tm) {
                    out.push(Melding::Vervalt {
                        id: d.id.to_owned(),
                        onderwerp: None,
                        tm,
                    });
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests;
