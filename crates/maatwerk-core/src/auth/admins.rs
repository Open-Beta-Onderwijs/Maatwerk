// SPDX-License-Identifier: AGPL-3.0-or-later

//! Several admins (M2.1, decisions 44-48): every admin is a user file of its own with
//! `isAdmin: true`. The folder must keep at least one admin who can log in and act: active and
//! with a PIN of their own, not a temporary one ([`counts`]). [`guard_write`] runs under the
//! commit lock (`locks::guard_write`), so two writes from this PC cannot both take away the last
//! such admin. Across PCs no lock helps (`storage/commit.rs`): `maatwerk-cli admin reset-pin
//! --user <id>` is the way back in (decision 52, M2.1 option A).

use serde_json::{Map, Value};

use super::{PIN_FIELD, TEMP_PIN_FIELD, is_active, is_admin, pin_hash};
use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::storage::Storage;

/// Whether the PIN of `user` is a temporary one an admin set (decisions 46-47): `pinTemporary`
/// holds the very hash in `pinHash`. Any later PIN write (also by an app that does not know the
/// field) changes `pinHash`, and the mark no longer counts.
pub(crate) fn has_temporary_pin(user: &Map<String, Value>) -> bool {
    pin_hash(user)
        .is_some_and(|hash| user.get(TEMP_PIN_FIELD).and_then(Value::as_str) == Some(hash))
}

/// An admin who keeps the folder administrable: active, with a PIN of their own.
pub(crate) fn counts(user: &Map<String, Value>) -> bool {
    is_admin(user) && is_active(user) && pin_hash(user).is_some() && !has_temporary_pin(user)
}

/// The user id of `gebruikers/<id>.json`, any other path `None`.
fn user_id(rel: &RelPath) -> Option<&str> {
    let (dir, file) = rel.as_str().split_once('/')?;
    if dir != "gebruikers" || file.contains('/') {
        return None;
    }
    file.strip_suffix(".json").filter(|id| !id.is_empty())
}

fn object(value: Option<Value>) -> Option<Map<String, Value>> {
    match value {
        Some(Value::Object(map)) => Some(map),
        _ => None,
    }
}

fn refuse(rel: &RelPath, message: &str) -> Error {
    Error::EditLocked {
        path: rel.to_string(),
        message: message.to_owned(),
    }
}

/// Decision 48: a write that takes an admin out of [`counts`] (deactivated, PIN removed or made
/// temporary) needs another admin who still counts. A folder that has none already (a fresh one,
/// before the first PIN) is not made worse by a write that takes none away.
pub(crate) fn guard_write(storage: &Storage, rel: &RelPath, new: &Value) -> Result<()> {
    let Some(id) = user_id(rel) else {
        return Ok(());
    };
    let Some(old) = object(storage.read_json(rel)?) else {
        return Ok(());
    };
    if !counts(&old) || new.as_object().is_some_and(counts) {
        return Ok(());
    }
    if another_counts(storage, id)? {
        Ok(())
    } else {
        Err(refuse(
            rel,
            "Er moet minstens één andere actieve beheerder met een eigen pincode overblijven. \
             Voeg eerst een beheerder toe, of laat een andere beheerder eerst de tijdelijke \
             pincode wijzigen.",
        ))
    }
}

/// Decision 48: no admin is deleted (deactivate instead).
pub(crate) fn guard_delete(storage: &Storage, rel: &RelPath) -> Result<()> {
    if user_id(rel).is_none() {
        return Ok(());
    }
    match object(storage.read_json(rel)?) {
        Some(old) if is_admin(&old) => Err(refuse(
            rel,
            "Een beheerder wordt niet verwijderd: deactiveer de beheerder op Beheer › Gebruikers.",
        )),
        _ => Ok(()),
    }
}

/// Whether a user other than `id` counts. A user file that cannot be read fails closed: it might
/// be the only other admin, so with no other admin found the write is refused.
fn another_counts(storage: &Storage, id: &str) -> Result<bool> {
    let dir = RelPath::parse("gebruikers")?;
    let own = format!("{id}.json");
    let (users, skipped) = storage.read_all_json_counted(&dir)?;
    let found = users
        .iter()
        .any(|(name, user)| *name != own && user.as_object().is_some_and(counts));
    if !found && skipped > 0 {
        return Err(crate::locks::unreadable(
            "een gebruikersbestand",
            &format!("{skipped} bestand(en)"),
        ));
    }
    Ok(found)
}

/// Every admin's id that [`counts`], sorted (the CLI's report, tests).
pub fn counted_admins(storage: &Storage) -> Result<Vec<String>> {
    let dir = RelPath::parse("gebruikers")?;
    let mut ids: Vec<String> = storage
        .read_all_json(&dir)?
        .into_iter()
        .filter_map(|user| match user {
            Value::Object(u) if counts(&u) => {
                u.get("id").and_then(Value::as_str).map(str::to_owned)
            }
            _ => None,
        })
        .collect();
    ids.sort();
    Ok(ids)
}

/// `pinHash` as the temporary PIN `hash` (the mark is the same hash).
pub(crate) fn set_temporary(user: &mut Map<String, Value>, hash: &str) {
    user.insert(PIN_FIELD.into(), Value::String(hash.to_owned()));
    user.insert(TEMP_PIN_FIELD.into(), Value::String(hash.to_owned()));
}

#[cfg(test)]
mod tests;
