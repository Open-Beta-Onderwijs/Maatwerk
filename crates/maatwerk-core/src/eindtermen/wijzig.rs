// SPDX-License-Identifier: AGPL-3.0-or-later

//! What the commands of Instellingen › Eindtermen and Doorlopende leerlijn ask: a list or leerlijn
//! with everything that follows from it (numbers, badges, places), and the changes that need more
//! than the file itself. The simple ones (add, rename, move, order) are ordinary writes of the
//! file. Every change runs on the newest file (`Storage::update`), so two teachers do not lose
//! each other's work.

use std::collections::{BTreeMap, BTreeSet};
use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::badges::{Melding, geldt, meldingen};
use super::bestand::{
    LEERLIJN_DIR, LIJST_DIR, Leerlijn, LeerlijnNaam, Lijst, LijstNaam, Soort, gedeelde_leerlijn,
    soort_van,
};
use super::catalogue::{Domein, Programma, catalogue, examenjaar, items};
use super::gebruik::{
    AlleGebruik, Blik, Gebruik, Plekken, Verwijderd, alle, gebruik, links, met_blik, plekken,
    verwijder,
};
use super::kopie::{TeKopieren, kopieer, laad, splits_leerlijn, splits_lijst};
use super::leerlijn::{Plaats, niet_ingepland, plaatsen};
use super::nummers::nummers;
use super::onderwerpen::{Suggestie, suggesties};
use crate::error::{Error, Result};
use crate::ids::text_list;
use crate::paths::RelPath;
use crate::rights::{Access, Session, check_eindtermen_write};
use crate::storage::{Expect, Storage, stamp_meta};
use crate::vakken::model::{Codes, SchoolVakken};

fn invalid(message: impl Into<String>) -> Error {
    Error::InvalidArgument {
        message: message.into(),
    }
}

/// Which list a screen asks for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Vraag {
    pub vak: String,
    pub schoolsoort: String,
    /// The schooljaar whose cohorts count (`2026-2027`).
    pub schooljaar: String,
}

/// A [`Vraag`] with what the school and the catalogue say about it.
struct Context {
    naam: LijstNaam,
    schoolsoorten: Vec<String>,
    codes: Codes,
    /// Each with the jaarlagen that have it.
    programmas: Vec<(&'static Programma, Vec<String>)>,
    /// The first and last examenjaar of the jaarlagen.
    examenjaren: (u16, u16),
}

impl Context {
    fn of(storage: &Storage, vraag: &Vraag) -> Result<Context> {
        let school = SchoolVakken::of(storage);
        let vak = school
            .vakken
            .get(&vraag.vak)
            .ok_or_else(|| invalid(format!("Vak {} bestaat niet.", vraag.vak)))?;
        let jaren: Vec<u16> = vak
            .jaarlagen
            .iter()
            .filter_map(|j| examenjaar(&vraag.schooljaar, j, &vraag.schoolsoort))
            .collect();
        let (soort, schoolsoorten) = soort_van(
            storage,
            catalogue(),
            &vraag.vak,
            &vak.codes,
            &vraag.schoolsoort,
            &vraag.schooljaar,
        )?
        .ok_or_else(|| invalid(format!("Onbekende schoolsoort {}.", vraag.schoolsoort)))?;
        Ok(Context {
            naam: LijstNaam {
                vak: vraag.vak.clone(),
                soort,
            },
            schoolsoorten,
            codes: vak.codes.clone(),
            programmas: catalogue().programmas_in(
                &vak.codes,
                &vraag.schoolsoort,
                &vraag.schooljaar,
                &vak.jaarlagen,
            ),
            examenjaren: (
                jaren.iter().copied().min().unwrap_or(0),
                jaren.iter().copied().max().unwrap_or(u16::MAX),
            ),
        })
    }

    fn leeg(&self) -> Lijst {
        Lijst {
            id: self.naam.id(),
            vak: self.naam.vak.clone(),
            schoolsoorten: self.schoolsoorten.clone(),
            ..Lijst::default()
        }
    }
}

/// One programme as a schoolsoort has it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ProgrammaVoor {
    pub id: &'static str,
    pub naam: &'static str,
    pub tm: Option<u16>,
    pub jaarlagen: Vec<String>,
    pub domeinen: Vec<Domein<'static>>,
    pub suggesties: Vec<Suggestie>,
}

/// What the app ships for a vak and schoolsoort.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Catalogus {
    /// The oldest cohort first; empty for a vak without a programme.
    pub programmas: Vec<ProgrammaVoor>,
    /// The line to show with the suggestions (M5 decision 90).
    pub vermelding: &'static str,
}

pub fn catalogus(storage: &Storage, vraag: &Vraag) -> Result<Catalogus> {
    let context = Context::of(storage, vraag)?;
    let programmas = context
        .programmas
        .into_iter()
        .map(|(p, jaarlagen)| ProgrammaVoor {
            id: &p.id,
            naam: &p.naam,
            tm: p.tm,
            jaarlagen,
            domeinen: p.domeinen(&vraag.schoolsoort),
            suggesties: suggesties()
                .voor(&p.id)
                .iter()
                .filter(|s| geldt(s, context.examenjaren))
                .cloned()
                .collect(),
        })
        .collect();
    Ok(Catalogus {
        programmas,
        vermelding: &suggesties().bron.vermelding,
    })
}

/// A list with what follows from it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct LijstStand {
    /// The name of its file, also when that does not exist yet.
    pub id: String,
    pub schoolsoorten: Vec<String>,
    pub data: Option<Value>,
    /// The CAS token for a write.
    pub hash: Option<String>,
    pub nummers: BTreeMap<String, String>,
    pub meldingen: Vec<Melding>,
}

fn read_lijst(value: &Value, naam: &LijstNaam) -> Result<Lijst> {
    Lijst::read(value).map_err(|e| Error::CorruptJson {
        path: format!("{LIJST_DIR}/{}.json", naam.id()),
        message: e.to_string(),
        hash: String::new(),
    })
}

fn load(storage: &Storage, naam: &LijstNaam) -> Result<Option<Lijst>> {
    storage
        .read_json(&naam.path()?)?
        .map(|v| read_lijst(&v, naam))
        .transpose()
}

pub fn lijst(storage: &Storage, access: &Access, vraag: &Vraag) -> Result<LijstStand> {
    access.check_eindtermen_read(storage, &vraag.vak)?;
    let context = Context::of(storage, vraag)?;
    let read = storage.read_json_versioned(&context.naam.path()?)?;
    let lijst = match &read {
        Some(v) => read_lijst(&v.data, &context.naam)?,
        None => context.leeg(),
    };
    let programmas: Vec<_> = context.programmas.iter().map(|(p, _)| *p).collect();
    Ok(LijstStand {
        id: context.naam.id(),
        nummers: nummers(&lijst),
        meldingen: meldingen(
            &lijst,
            &programmas,
            suggesties(),
            &vraag.schoolsoort,
            context.examenjaren,
        ),
        schoolsoorten: context.schoolsoorten,
        hash: read.as_ref().map(|v| v.hash.clone()),
        data: read.map(|v| v.data),
    })
}

/// A leerlijn with what follows from it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeerlijnStand {
    pub id: String,
    pub schoolsoorten: Vec<String>,
    pub data: Option<Value>,
    pub hash: Option<String>,
    pub plaatsen: Vec<Plaats>,
    pub niet_ingepland: Vec<String>,
}

/// `programma`: its id, `None` for a vak without one.
pub fn leerlijn(
    storage: &Storage,
    access: &Access,
    vraag: &Vraag,
    programma: Option<String>,
) -> Result<LeerlijnStand> {
    access.check_eindtermen_read(storage, &vraag.vak)?;
    let context = Context::of(storage, vraag)?;
    let naam = LeerlijnNaam {
        lijst: context.naam.clone(),
        programma,
    };
    if LeerlijnNaam::parse(&naam.id()).as_ref() != Some(&naam) {
        return Err(invalid("Onbekend examenprogramma."));
    }
    let read = storage.read_json_versioned(&naam.path()?)?;
    let plan = match &read {
        Some(v) => Leerlijn::read(&v.data).map_err(|e| Error::CorruptJson {
            path: format!("{LEERLIJN_DIR}/{}.json", naam.id()),
            message: e.to_string(),
            hash: v.hash.clone(),
        })?,
        None => Leerlijn {
            programma: naam.programma.clone(),
            ..Leerlijn::default()
        },
    };
    let lijst = load(storage, &context.naam)?.unwrap_or_else(|| context.leeg());
    Ok(LeerlijnStand {
        id: naam.id(),
        schoolsoorten: context.schoolsoorten,
        plaatsen: plaatsen(&lijst, &plan),
        niet_ingepland: niet_ingepland(&lijst, &plan, &vraag.schoolsoort),
        hash: read.as_ref().map(|v| v.hash.clone()),
        data: read.map(|v| v.data),
    })
}

/// Where the onderwerpen of a list, and the items of its programmes, are used.
pub fn gebruik_van(storage: &Storage, access: &Access, vraag: &Vraag) -> Result<AlleGebruik> {
    access.check_eindtermen_read(storage, &vraag.vak)?;
    let context = Context::of(storage, vraag)?;
    let own = load(storage, &context.naam)?.unwrap_or_else(|| context.leeg());
    let ids: BTreeSet<&str> = own.ids().collect();
    let mut out = gebruik(storage);
    out.per_id.retain(|id, _| {
        ids.contains(id.as_str())
            || items().get(id.as_str()).is_some_and(|i| {
                i.programma.is_van(&context.codes)
                    && !i.programma.domeinen(&vraag.schoolsoort).is_empty()
            })
    });
    // An item of the catalogue may stand in the plan of another vak too.
    for (id, g) in &mut out.per_id {
        if !ids.contains(id.as_str()) {
            g.leerlijn.retain(|l| l.lijst == context.naam.id());
        }
    }
    out.per_id.retain(|_, g| *g != Gebruik::default());
    Ok(out)
}

/// The toetsen and opdrachten that use one onderwerp of the list, by name; those that the session
/// may not open only as a number (M5 decision 141).
pub fn plekken_van(
    storage: &Storage,
    access: &Access,
    vraag: &Vraag,
    onderwerp: &str,
) -> Result<Plekken> {
    access.check_eindtermen_read(storage, &vraag.vak)?;
    let context = Context::of(storage, vraag)?;
    let own = load(storage, &context.naam)?.unwrap_or_else(|| context.leeg());
    if !own.ids().any(|id| id == onderwerp) {
        return Err(invalid("Dit onderwerp staat niet meer in de lijst."));
    }
    plekken(storage, access, onderwerp)
}

/// A change that needs more than the list itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "soort", rename_all = "lowercase")]
pub enum Actie {
    /// "Voorgestelde onderwerpen laden": the ids of the suggestions that are ticked.
    Laad {
        programma: String,
        gekozen: Vec<String>,
    },
    /// "Kopieer onderwerpen van …".
    Kopieer {
        vak: String,
        schoolsoort: String,
        wat: Vec<TeKopieren>,
    },
    /// An onderwerp, own domein or own subdomein.
    Verwijder { id: String },
    /// Vmbo-tl gets its own list and leerlijnen.
    Splits,
}

/// Changes the list of `vraag` and gives it back; for a removal also what happened.
pub fn wijzig(
    storage: &Storage,
    session: Option<&Session>,
    vraag: &Vraag,
    actie: &Actie,
    now: SystemTime,
) -> Result<(LijstStand, Option<Verwijderd>)> {
    // By the vak alone, before anything that says what the school has.
    check_eindtermen_write(storage, session, &vraag.vak)?;
    let context = Context::of(storage, vraag)?;
    let rel = context.naam.path()?;
    let access = Access::of(storage, session)?;
    let user = session.map(|s| s.user_id.as_str());
    let mut removed = None;
    let change = |f: &mut dyn FnMut(&mut Lijst) -> Result<()>| -> Result<()> {
        storage
            .update(
                &rel,
                || Value::Null,
                |_, on_disk| {
                    let mut lijst = match on_disk {
                        Some(v) => read_lijst(v, &context.naam)?,
                        None => context.leeg(),
                    };
                    f(&mut lijst)?;
                    stamped(&lijst, on_disk, user, now)
                },
            )
            .map(drop)
    };
    match actie {
        Actie::Laad { programma, gekozen } => {
            let offered: Vec<Suggestie> = context
                .programmas
                .iter()
                .filter(|(p, _)| p.id == *programma)
                .flat_map(|(p, _)| suggesties().voor(&p.id))
                .filter(|s| geldt(s, context.examenjaren))
                .cloned()
                .collect();
            let chosen: BTreeSet<String> = gekozen.iter().cloned().collect();
            if offered.is_empty() || chosen.iter().any(|id| offered.iter().all(|s| s.id != *id)) {
                return Err(invalid("Deze voorgestelde onderwerpen bestaan niet."));
            }
            change(&mut |lijst| laad(lijst, &offered, &chosen))?;
        }
        Actie::Kopieer {
            vak,
            schoolsoort,
            wat,
        } => {
            access.check_eindtermen_read(storage, vak)?;
            let from = Context::of(
                storage,
                &Vraag {
                    vak: vak.clone(),
                    schoolsoort: schoolsoort.clone(),
                    schooljaar: vraag.schooljaar.clone(),
                },
            )?;
            if from.naam == context.naam {
                return Err(invalid("Kies een andere lijst om van te kopiëren."));
            }
            let source = load(storage, &from.naam)?
                .ok_or_else(|| invalid("Die lijst heeft nog geen onderwerpen."))?;
            let kent = |id: &str| {
                items().get(id).is_some_and(|i| {
                    !i.heeft_subdomeinen
                        && context
                            .programmas
                            .iter()
                            .any(|(p, _)| p.id == i.programma.id)
                })
            };
            change(&mut |lijst| kopieer(lijst, &source, wat, kent))?;
        }
        Actie::Verwijder { id } => {
            // Looked up before the commit lock; under it the guard reads only what changed since. A
            // link that came in between refuses the save: then once more, with that link.
            let mut blik = Blik::neem(storage);
            for last in [false, false, true] {
                let used = blik.tel(storage);
                let saved;
                (saved, blik) = met_blik(blik, || {
                    change(&mut |lijst| {
                        removed = verwijder(lijst, id, &|id| used.houdt(id));
                        match removed {
                            Some(_) => Ok(()),
                            None => Err(invalid(
                                "Dit onderwerp of domein staat niet meer in de lijst: een collega was je voor.",
                            )),
                        }
                    })
                });
                match saved {
                    Err(Error::EditLocked { .. }) if !last => {}
                    saved => {
                        saved?;
                        break;
                    }
                }
            }
        }
        Actie::Splits => splits(storage, &vraag.vak, user, now)?,
    }
    Ok((lijst(storage, &access, vraag)?, removed))
}

fn stamped<T: Serialize>(
    file: &T,
    on_disk: Option<&Value>,
    user: Option<&str>,
    now: SystemTime,
) -> Result<Value> {
    match serde_json::to_value(file) {
        Ok(Value::Object(obj)) => Ok(stamp_meta(obj, on_disk, user, now)),
        _ => Err(invalid("Onleesbare gegevens.")),
    }
}

/// Splits the shared list and leerlijnen of gl and tl (M5 decision 109). Those of tl are written first
/// and the shared list names only gl last: stopped halfway, both name tl and that of tl counts,
/// and splitting again finishes it without touching what is there.
fn splits(storage: &Storage, vak: &str, user: Option<&str>, now: SystemTime) -> Result<()> {
    let naam = |soort| LijstNaam {
        vak: vak.to_owned(),
        soort,
    };
    let (gl_naam, tl_naam) = (naam(Soort::VmboGl), naam(Soort::VmboTl));
    let mut gl = load(storage, &gl_naam)?;
    if gl.is_none() && gedeelde_leerlijn(storage, vak)? {
        // Only the leerlijn is there: an empty shared list, so that what follows is the same.
        let leeg = Lijst {
            id: gl_naam.id(),
            vak: vak.to_owned(),
            schoolsoorten: ["Vmbo-gl", "Vmbo-tl"].map(str::to_owned).to_vec(),
            ..Lijst::default()
        };
        let value = stamped(&leeg, None, user, now)?;
        storage.write_json(&gl_naam.path()?, &value, Expect::Missing)?;
        gl = Some(leeg);
    }
    let gl = gl
        .filter(|l| l.schoolsoorten.iter().any(|s| s == "Vmbo-tl"))
        .ok_or_else(|| invalid("Er is geen gedeelde lijst van vmbo-gl en vmbo-tl."))?;
    let tl = match load(storage, &tl_naam)? {
        Some(tl) => tl,
        None => {
            let tl = splits_lijst(&gl, tl_naam.id())?;
            let value = stamped(&tl, None, user, now)?;
            storage.write_json(&tl_naam.path()?, &value, Expect::Missing)?;
            tl
        }
    };
    let only_gl = |rel: &RelPath| {
        storage.update(
            rel,
            || Value::Null,
            |mut value, on_disk| {
                value["schoolsoorten"] = serde_json::json!(["Vmbo-gl"]);
                match value {
                    Value::Object(obj) => Ok(stamp_meta(obj, on_disk, user, now)),
                    _ => Err(invalid("Onleesbare gegevens.")),
                }
            },
        )
    };
    for (stem, value) in alle(storage, LEERLIJN_DIR)? {
        let (Some(from), Some(value)) = (LeerlijnNaam::parse(&stem), value) else {
            continue;
        };
        if from.lijst != gl_naam {
            continue;
        }
        let to = LeerlijnNaam {
            lijst: tl_naam.clone(),
            programma: from.programma.clone(),
        };
        if storage.read_json(&to.path()?)?.is_none() {
            let plan = Leerlijn::read(&value).map_err(|e| {
                crate::locks::unreadable(&format!("{LEERLIJN_DIR}/{stem}.json"), &e)
            })?;
            let plan = splits_leerlijn(&plan, &gl, &tl, to.id())?;
            let value = stamped(&plan, None, user, now)?;
            storage.write_json(&to.path()?, &value, Expect::Missing)?;
        }
        only_gl(&from.path()?)?;
    }
    only_gl(&gl_naam.path()?).map(drop)
}

/// One onderwerp of an opdracht by its name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OnderwerpNaam {
    pub id: String,
    pub naam: String,
}

/// The names of the onderwerpen of one opdracht, in its order; an id that is not known is left out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OpdrachtOnderwerpen {
    pub opdracht: String,
    pub onderwerpen: Vec<OnderwerpNaam>,
}

/// The lists of every vak. One that cannot be read now gives no names, as one that is still syncing.
fn alle_lijsten(storage: &Storage) -> Result<Vec<Lijst>> {
    let all = storage.read_all_json(&RelPath::parse(LIJST_DIR)?)?;
    Ok(all.iter().filter_map(|v| Lijst::read(v).ok()).collect())
}

fn naam_in<'a>(lijsten: &'a [Lijst], id: &str) -> Option<&'a str> {
    let own = lijsten.iter().find_map(|l| l.naam_van(id));
    own.or_else(|| items().get(id).map(|i| i.naam))
}

/// The links of an opdracht that is copied to another sectie, with the vakken `vakken` there: those of
/// the catalogue that one of these vakken has too stay, the others go. Returns the names of what went.
pub(crate) fn koppelingen_naar(
    storage: &Storage,
    opdracht: &mut serde_json::Map<String, Value>,
    vakken: &[String],
) -> Result<Vec<String>> {
    let Some(stored) = opdracht.remove("onderwerpen") else {
        return Ok(Vec::new());
    };
    let school = SchoolVakken::of(storage);
    let (mee, weg): (Vec<String>, Vec<String>) =
        text_list(Some(&stored)).into_iter().partition(|id| {
            items().get(id.as_str()).is_some_and(|item| {
                let vakken = vakken.iter().filter_map(|v| school.vakken.get(v));
                vakken.into_iter().any(|v| item.programma.is_van(&v.codes))
            })
        });
    if !mee.is_empty() {
        opdracht.insert("onderwerpen".into(), Value::from(mee));
    }
    if weg.is_empty() {
        return Ok(Vec::new());
    }
    let lijsten = alle_lijsten(storage)?;
    let mut namen: Vec<String> = Vec::new();
    for id in &weg {
        let naam = naam_in(&lijsten, id).unwrap_or("Onbekend onderwerp");
        if !namen.iter().any(|n| n == naam) {
            namen.push(naam.to_owned());
        }
    }
    Ok(namen)
}

/// Only the names of what these opdrachten link, whatever sectie the lists are of (M5 decision 50).
/// One that the session may not open, that does not open or that is gone is left out, as in a folder
/// read.
pub fn namen(
    storage: &Storage,
    access: &Access,
    opdrachten: &[String],
) -> Result<Vec<OpdrachtOnderwerpen>> {
    access.require_login()?;
    let mut linked = Vec::new();
    for id in opdrachten {
        let rel = crate::opdracht_images::folder(id)?.join("opdracht.json")?;
        let Ok(Some(value)) = storage.read_json(&rel) else {
            continue;
        };
        if access
            .check_read(storage, rel.as_str(), Some(&value))
            .is_err()
        {
            continue;
        }
        if !links(&value).is_empty() {
            linked.push((id.clone(), text_list(value.get("onderwerpen"))));
        }
    }
    if linked.is_empty() {
        return Ok(Vec::new());
    }
    let lijsten = alle_lijsten(storage)?;
    Ok(linked
        .into_iter()
        .map(|(opdracht, ids)| OpdrachtOnderwerpen {
            opdracht,
            onderwerpen: ids
                .into_iter()
                .filter_map(|id| {
                    let naam = naam_in(&lijsten, &id)?.to_owned();
                    Some(OnderwerpNaam { id, naam })
                })
                .collect(),
        })
        .collect())
}

#[cfg(test)]
mod tests;
