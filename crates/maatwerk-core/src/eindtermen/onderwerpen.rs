// SPDX-License-Identifier: AGPL-3.0-or-later

//! The suggested onderwerpen (M5 decisions 37, 39, 90): short names under a subdomein, for
//! wiskunde and natuurkunde in havo and vwo, shipped as `assets/eindtermen/onderwerpen.json`
//! (written by `tools/eindtermen/onderwerpen.mjs`). The names are Maatwerk's own; the numbers point
//! to the syllabi. Read once, never written: what a sectie takes from it becomes its own.

use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::assets::ONDERWERPEN_JSON;

/// One suggested onderwerp.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct Suggestie {
    /// Permanent and never used again (`wiskunde-b-vwo-001`).
    pub id: String,
    /// The id of the subdomein it is under, or of a domein without subdomeinen.
    pub onder: String,
    pub naam: String,
    /// The item numbers of the syllabus (`B5.1`); empty where there is no syllabus.
    pub syllabus: Vec<String>,
    /// The first and last examenjaar; `None`: no limit is known.
    pub vanaf: Option<u16>,
    pub tm: Option<u16>,
}

/// The suggestions for one programme.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Lijst {
    /// The id of a [`Programma`](super::catalogue::Programma).
    pub programma: String,
    pub onderwerpen: Vec<Suggestie>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Bron {
    /// The line to show with the suggestions, as the user approved it (M5 decision 90).
    pub vermelding: String,
    /// The examenjaren of the syllabi the numbers refer to.
    pub syllabi: Vec<u16>,
}

/// The shipped suggestions.
#[derive(Debug, Deserialize)]
pub struct Suggesties {
    pub bron: Bron,
    pub lijsten: Vec<Lijst>,
}

/// The suggestions, parsed on first use. The file is compiled in and checked by the tests, so a
/// parse error is a build defect.
pub fn suggesties() -> &'static Suggesties {
    static SUGGESTIES: OnceLock<Suggesties> = OnceLock::new();
    SUGGESTIES.get_or_init(|| {
        serde_json::from_str(ONDERWERPEN_JSON).expect("the shipped onderwerpen parse")
    })
}

impl Suggesties {
    /// The suggestions for a programme; empty when it has none.
    pub fn voor(&self, programma: &str) -> &[Suggestie] {
        self.lijsten
            .iter()
            .find(|l| l.programma == programma)
            .map_or(&[], |l| &l.onderwerpen)
    }
}

#[cfg(test)]
mod tests;
