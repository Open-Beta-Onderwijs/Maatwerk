// SPDX-License-Identifier: AGPL-3.0-or-later

//! "Kopieer naar…" (step 36, PLAN-2 decision 82): a gast copies an opdracht to another sectie.
//! The gast picks the target vak and a teacher of it, who types their PIN here; the copy is
//! written as that teacher, for this one operation only (the gast itself writes nothing). The
//! copy's `vakken` is the target vak (for wiskunde: the variants the gast picked, step 50.0b);
//! its linked observaties (of the source vak) are dropped. Step 50c adds a rubric copy and
//! sharing an observatie with another vak (`share.rs`, decisions 139-140), under the same checks.

use std::time::{Instant, SystemTime};

use serde_json::{Map, Value};

use crate::auth::{Auth, Check, user_path};
use crate::error::{Error, Result};
use crate::opdracht_images;
use crate::paths::RelPath;
use crate::rights::{Role, WI_VARIANTS};
use crate::storage::{Expect, Storage, stamp_meta};
use crate::versies;

/// What "Kopieer naar…" did.
#[derive(Debug, Clone)]
pub struct Copied {
    /// The target teacher's PIN check; anything but `Ok` copied nothing.
    pub check: Check,
    /// The new `opdracht.json` files, in the order written (empty when the PIN failed).
    pub opdrachten: Vec<Value>,
    /// How many linked observaties the copy left out.
    pub dropped_observaties: usize,
}

fn invalid(message: &str) -> Error {
    Error::InvalidArgument {
        message: message.to_owned(),
    }
}

fn opdracht_json(id: &str) -> Result<RelPath> {
    opdracht_images::folder(id)?.join("opdracht.json")
}

/// The teacher must be active, not the admin, and teach `vak`.
fn check_teacher(storage: &Storage, teacher_id: &str, vak: &str) -> Result<()> {
    let user = match storage.read_json(&user_path(teacher_id)?)? {
        Some(Value::Object(user)) => user,
        _ => return Err(invalid("Deze docent bestaat niet.")),
    };
    let teaches = user.get("actief") != Some(&Value::Bool(false))
        && user.get("isAdmin") != Some(&Value::Bool(true))
        && user
            .get("vakken")
            .and_then(Value::as_array)
            .is_some_and(|v| v.iter().any(|x| x.as_str() == Some(vak)));
    if teaches {
        Ok(())
    } else {
        Err(invalid("Kies een actieve docent van dat vak."))
    }
}

/// The copy's `vakken`: the target vak, or for wiskunde the picked variants (at least one, none
/// other; in `WI_VARIANTS` order, once each). Another sectie takes no variants (step 50.0b).
fn copy_vakken(vak: &str, variants: &[String]) -> Result<Vec<String>> {
    if vak != "wi" {
        return if variants.is_empty() {
            Ok(vec![vak.to_owned()])
        } else {
            Err(invalid("Alleen wiskunde heeft varianten."))
        };
    }
    let known = |v: &String| WI_VARIANTS.iter().any(|w| v.eq_ignore_ascii_case(w));
    if variants.is_empty() || !variants.iter().all(known) {
        return Err(invalid(
            "Kies voor wiskunde minstens één variant: Wis OB, WisA, WisB, WisC of WisD.",
        ));
    }
    Ok(WI_VARIANTS
        .iter()
        .filter(|w| variants.iter().any(|v| v.eq_ignore_ascii_case(w)))
        .map(|w| (*w).to_owned())
        .collect())
}

/// Who writes for a gast's "Kopieer naar…" and with which vak codes.
pub struct Target<'a> {
    /// The sectie (vak) the copy or share goes to.
    pub vak: &'a str,
    /// The wiskunde variants picked (empty for any other vak).
    pub variants: &'a [String],
    /// The target teacher, who confirms with their PIN.
    pub teacher_id: &'a str,
    pub pin: &'a str,
}

/// The gast's checks before any write (decision 82, step 50c): only a gast session, another
/// sectie than its own, a known vak, valid variants, an active teacher of that vak, then the
/// teacher's PIN (throttled like a login). `Ok(Err(check))`: the PIN was not accepted.
fn authorize(
    storage: &Storage,
    auth: &Auth,
    target: &Target<'_>,
    what: &str,
    now: Instant,
) -> Result<std::result::Result<Vec<String>, Check>> {
    let Some(Role::Gast(own)) = auth.current().map(|s| s.role) else {
        return Err(invalid(&format!(
            "Alleen een gast {what} naar een andere sectie."
        )));
    };
    if own == target.vak {
        return Err(invalid("Kies een andere sectie dan die van de gast."));
    }
    if Role::parse(&format!("bestuur:{}", target.vak)).is_err() {
        return Err(invalid("Onbekend vak."));
    }
    let vakken = copy_vakken(target.vak, target.variants)?;
    check_teacher(storage, target.teacher_id, target.vak)?;
    let check = auth.confirm_pin(storage, target.teacher_id, target.pin, now)?;
    Ok(if check == Check::Ok {
        Ok(vakken)
    } else {
        Err(check)
    })
}

/// The source must be of the gast's own sectie (reviews 50 m1, 52 n4): `vakken` are the
/// source's vak codes (`wi` fits any `wis*`). Not a gast: `authorize` refuses later.
fn check_own_sectie(auth: &Auth, vakken: &[String], what: &str) -> Result<()> {
    if let Some(Role::Gast(own)) = auth.current().map(|s| s.role)
        && !crate::rights::vakken_fit(vakken, &own)
    {
        return Err(invalid(&format!(
            "Een gast kopieert of deelt alleen {what} van de eigen sectie."
        )));
    }
    Ok(())
}

/// The vak codes of an opdracht (`vakken`), an observatie (`subjects`) or a rubric (its single
/// `subject`); strings only.
pub(crate) fn vak_codes(v: &Value) -> Vec<String> {
    let list = |key: &str| -> Vec<String> {
        v.get(key)
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|x| x.as_str().map(str::to_owned))
            .collect()
    };
    let mut out = list("vakken");
    out.extend(list("subjects"));
    if out.is_empty()
        && let Some(s) = v.get("subject").and_then(Value::as_str)
    {
        out.push(s.to_owned());
    }
    out
}

/// Copies opdrachten `from_ids` to sectie `vak` (`variants`: see `copy_vakken`) as
/// `teacher_id`, after that teacher's PIN (checked once, throttled like a login). Only a gast
/// session may do this; teachers use Kopiëren.
///
/// Versions (step 52, decisions 150 and 156): one opdracht becomes a lone opdracht that keeps its
/// letter; two or more must be versions of one group and become a new group with the same
/// letters, named after the first copy (lowest letter). Each copy gets a fresh id, unique within
/// the call.
#[allow(clippy::too_many_arguments)]
pub fn copy_opdracht_to_sectie(
    storage: &Storage,
    auth: &Auth,
    from_ids: &[String],
    vak: &str,
    variants: &[String],
    teacher_id: &str,
    pin: &str,
    now: Instant,
    at: SystemTime,
) -> Result<Copied> {
    let sources = read_sources(storage, from_ids)?;
    for (_, source) in &sources {
        check_own_sectie(
            auth,
            &vak_codes(&Value::Object(source.clone())),
            "opdrachten",
        )?;
    }
    let target = Target {
        vak,
        variants,
        teacher_id,
        pin,
    };
    let vakken = match authorize(storage, auth, &target, "kopieert een opdracht", now)? {
        Ok(vakken) => vakken,
        Err(check) => {
            return Ok(Copied {
                check,
                opdrachten: vec![],
                dropped_observaties: 0,
            });
        }
    };
    let mut copies: Vec<Value> = Vec::with_capacity(sources.len());
    let mut dropped = 0;
    let mut group: Option<String> = None;
    for (from_id, source) in sources {
        dropped += source
            .get("observaties")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        let mut copy: Map<String, Value> = source;
        copy.remove("_meta");
        copy.remove("typFile");
        copy.insert("vakken".into(), Value::from(vakken.clone()));
        copy.insert("observaties".into(), Value::Array(vec![]));
        copy.remove(versies::VERSIE_GROEP_FIELD);
        let in_group = from_ids.len() > 1;
        let copy = match write_copy(
            storage, &from_id, copy, in_group, &mut group, teacher_id, at,
        ) {
            Ok(copy) => copy,
            Err(e) => {
                // All or nothing: remove the copies this call already wrote.
                for done in &copies {
                    if let Some(id) = done.get("id").and_then(Value::as_str) {
                        let _ = storage.as_teacher(|| opdracht_images::delete_all(storage, id));
                    }
                }
                return Err(e);
            }
        };
        let new_id = copy.get("id").and_then(Value::as_str).unwrap_or_default();
        tracing::info!("opdracht {from_id} copied to {vak} as {new_id} by {teacher_id} (gast)");
        copies.push(copy);
    }
    Ok(Copied {
        check: Check::Ok,
        opdrachten: copies,
        dropped_observaties: dropped,
    })
}

/// The sources of a copy, lowest letter first: at least one, no id twice, two or more only as
/// versions of one group (so their letters differ).
fn read_sources(
    storage: &Storage,
    from_ids: &[String],
) -> Result<Vec<(String, Map<String, Value>)>> {
    if from_ids.is_empty() {
        return Err(invalid("Kies minstens één versie."));
    }
    let mut out = Vec::with_capacity(from_ids.len());
    for id in from_ids {
        if out.iter().any(|(seen, _)| seen == id) {
            return Err(invalid("Dezelfde opdracht staat twee keer in de lijst."));
        }
        let Some(Value::Object(source)) = storage.read_json(&opdracht_json(id)?)? else {
            return Err(invalid("Opdracht niet gevonden."));
        };
        out.push((id.clone(), source));
    }
    if out.len() > 1 {
        let value = |m: &Map<String, Value>| Value::Object(m.clone());
        let first = versies::group_of(&value(&out[0].1)).map(str::to_owned);
        let same = first.is_some()
            && out.iter().all(|(_, m)| {
                let v = value(m);
                versies::group_of(&v) == first.as_deref() && versies::letter_of(&v).is_some()
            });
        if !same {
            return Err(invalid(
                "Kopieer meerdere opdrachten alleen als versies van één groep.",
            ));
        }
        out.sort_by_key(|(_, m)| versies::letter_of(&value(m)));
    }
    Ok(out)
}

/// Writes one copy as `teacher_id` under a fresh id. `in_group`: the copy joins `group`, which
/// the first copy names after its own id. `opdracht.json` first claims the id (review m7); a
/// failure after it removes the folder.
fn write_copy(
    storage: &Storage,
    from_id: &str,
    copy: Map<String, Value>,
    in_group: bool,
    group: &mut Option<String>,
    teacher_id: &str,
    at: SystemTime,
) -> Result<Value> {
    storage.as_teacher(|| {
        let mut skip = 0;
        let (new_id, written) = loop {
            let new_id = versies::free_id(storage, at, skip)?;
            let mut c = copy.clone();
            c.insert("id".into(), Value::String(new_id.clone()));
            if in_group {
                let g = group.get_or_insert_with(|| new_id.clone()).clone();
                c.insert(versies::VERSIE_GROEP_FIELD.into(), Value::String(g));
            }
            let c = stamp_meta(c, None, Some(teacher_id), at);
            match storage.write_json(&opdracht_json(&new_id)?, &c, Expect::Missing) {
                Ok(_) => break (new_id, c),
                Err(Error::Conflict { .. }) if skip < 20 => {
                    // The group took this id's name: another PC claimed it first.
                    if group.as_deref() == Some(new_id.as_str()) {
                        *group = None;
                    }
                    skip += 1;
                }
                Err(e) => return Err(e),
            }
        };
        if let Err(e) = opdracht_images::copy(storage, from_id, &new_id) {
            let _ = opdracht_images::delete_all(storage, &new_id);
            return Err(e);
        }
        Ok(written)
    })
}

mod share;
pub use share::{ObsShared, RubricCopied, copy_rubric_to_sectie, share_observatie_with_sectie};

#[cfg(test)]
mod tests;
