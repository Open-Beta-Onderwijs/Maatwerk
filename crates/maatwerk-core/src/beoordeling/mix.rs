// SPDX-License-Identifier: AGPL-3.0-or-later

//! Which schoolsoorten can be together in one class (M6 decision 52), and when a toets can have
//! two marks (M6 decision 68).

use std::collections::BTreeSet;

use maatwerk_grades::Niveau;

/// The level of a schoolsoort, with the three of the vmbo apart: vmbo-gl and -tl are one level,
/// and so are vwo and gymnasium. An own schoolsoort has none.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Laag {
    Bb,
    Kb,
    GlTl,
    Havo,
    Vwo,
}

impl Laag {
    fn of(schoolsoort: &str) -> Option<Self> {
        Some(match schoolsoort {
            "Vmbo-bb" => Self::Bb,
            "Vmbo-kb" => Self::Kb,
            "Vmbo-gl" | "Vmbo-tl" => Self::GlTl,
            "Havo" => Self::Havo,
            "Vwo" | "Gymnasium" => Self::Vwo,
            _ => return None,
        })
    }

    fn niveau(self) -> Niveau {
        match self {
            Self::Bb | Self::Kb | Self::GlTl => Niveau::Vmbo,
            Self::Havo => Niveau::Havo,
            Self::Vwo => Niveau::Vwo,
        }
    }
}

fn lagen(schoolsoorten: &[String]) -> Vec<Laag> {
    let lagen: BTreeSet<Laag> = schoolsoorten.iter().filter_map(|s| Laag::of(s)).collect();
    lagen.into_iter().collect()
}

/// Whether a class of this jaarlaag may have these schoolsoorten together: one level, or two that
/// are next to each other. Vmbo with havo up to klas 2, havo with vwo up to klas 3; within the
/// vmbo in every klas.
pub(crate) fn allowed(schoolsoorten: &[String], jaarlaag: &str) -> bool {
    let up_to = |last: u32| jaarlaag.trim().parse::<u32>().is_ok_and(|j| j <= last);
    match lagen(schoolsoorten)[..] {
        [] | [_] | [Laag::Bb, Laag::Kb] | [Laag::Kb, Laag::GlTl] => true,
        [Laag::Bb | Laag::Kb | Laag::GlTl, Laag::Havo] => up_to(2),
        [Laag::Havo, Laag::Vwo] => up_to(3),
        _ => false,
    }
}

/// The two marks that a toets with these schoolsoorten can have; `None`: only one.
pub(crate) fn two_marks(schoolsoorten: &[String], jaarlaag: &str) -> Option<[Niveau; 2]> {
    let [low, high] = lagen(schoolsoorten)[..] else {
        return None;
    };
    let two = [low.niveau(), high.niveau()];
    (two[0] != two[1] && allowed(schoolsoorten, jaarlaag)).then_some(two)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn soorten(text: &str) -> Vec<String> {
        text.split_whitespace().map(str::to_owned).collect()
    }

    /// Per mix the last klas that may have it; 0: none.
    #[test]
    fn the_mixes_of_decision_52() {
        for (mix, last) in [
            ("", 6),
            ("Havo", 6),
            ("Vwo Gymnasium", 6),
            ("Vmbo-gl Vmbo-tl", 6),
            ("Vmbo-bb Vmbo-kb", 6),
            ("Vmbo-kb Vmbo-gl Vmbo-tl", 6),
            ("Vmbo-tl Havo", 2),
            ("Vmbo-gl Vmbo-tl Havo", 2),
            ("Vmbo-bb Havo", 2),
            ("Havo Vwo", 3),
            ("Gymnasium Vwo Havo", 3),
            ("Vmbo-bb Vmbo-gl", 0),
            ("Vmbo-bb Vmbo-kb Vmbo-tl", 0),
            ("Vmbo-kb Vmbo-tl Havo", 0),
            ("Vmbo-tl Vwo", 0),
            ("Vmbo-tl Havo Vwo", 0),
        ] {
            for jaarlaag in 1..=6 {
                assert_eq!(
                    allowed(&soorten(mix), &jaarlaag.to_string()),
                    jaarlaag <= last,
                    "{mix} in klas {jaarlaag}"
                );
            }
        }
    }

    #[test]
    fn two_marks_only_for_two_levels_of_an_allowed_mix() {
        let of = |mix: &str, jaarlaag: &str| two_marks(&soorten(mix), jaarlaag);
        let hv = Some([Niveau::Havo, Niveau::Vwo]);
        assert_eq!(of("Vwo Havo", "3"), hv);
        assert_eq!(of("Havo Vwo Gymnasium", "1"), hv);
        assert_eq!(of("Vmbo-tl Havo", "2"), Some([Niveau::Vmbo, Niveau::Havo]));
        for (mix, jaarlaag) in [
            ("Havo Vwo", "4"),
            ("Vmbo-tl Havo", "3"),
            ("Havo", "2"),
            ("Vwo Gymnasium", "2"),
            ("Vmbo-bb Vmbo-kb", "2"),
            ("Vmbo-tl Havo Vwo", "1"),
            ("Havo Vwo", ""),
        ] {
            assert_eq!(of(mix, jaarlaag), None, "{mix} in klas {jaarlaag}");
        }
    }
}
