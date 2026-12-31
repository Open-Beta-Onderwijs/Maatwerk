// SPDX-License-Identifier: AGPL-3.0-or-later

//! Roles and rights (step 35; ADR-0006 amendment "Roles and rights", PLAN-2 decisions 78-80).
//!
//! The login session carries a [`Role`], not only the user id. The role is checked against
//! `school.json` again at every guarded write ([`effective_role`]), so an admin who removes a
//! sectievoorzitter or -secretaris takes the rights away at once (backlog 7b n4).
//!
//! **Score lock (decision 78-79).** A teacher changes the score file of a student
//! (`<year>/scores/<vak>/<id>.json`) only when the student is in one of the teacher's groups of
//! that vak (a group of that school year whose `docenten` name the teacher). The voorzitter and
//! the secretaris of the vak (logged in as such) and the admin change every score file. Exams stay
//! open to every teacher of the vak, so the score changes an exam edit brings with it stay allowed
//! for anyone: see [`check_json_write`]. Like the PIN, this guards the shared PC, not the files.

use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::ids::text_list;
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::model::SchoolVakken;

pub mod access;
pub(crate) mod scores;
pub use access::{Access, Kind, check_own_ai_data, kind_of};

/// The first login with this app raises `school.json` `minAppVersion` to this: an older app
/// would ignore the score lock, so it opens read-only (step 35).
pub(crate) const RIGHTS_MIN_APP_VERSION: &str = "0.26.0";

/// After every login: raise `minAppVersion` (see [`RIGHTS_MIN_APP_VERSION`]). A failure (a
/// read-only folder, a conflict) is logged; the next login tries again.
pub(crate) fn after_login(storage: &Storage) {
    if let Err(e) = crate::rubrics::ensure_min_app_version(storage, RIGHTS_MIN_APP_VERSION) {
        tracing::warn!("minAppVersion not raised to {RIGHTS_MIN_APP_VERSION}: {e}");
    }
}

/// How a user logged in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Role {
    /// A teacher: their own groups' scores. The vak they logged in with (`docent:<vak>`, step
    /// 50, decision 136) scopes the opdrachten they may change; `None` (an older login without
    /// a vak) changes none.
    Docent(Option<String>),
    /// Sectievoorzitter or sectiesecretaris of the vak (decision 80: the same rights).
    Bestuur(String),
    /// The admin.
    Beheer,
    /// The gast account of a sectie (step 36, decision 81): reads the vak, writes nothing.
    Gast(String),
}

impl Role {
    /// `docent`, `docent:<vak>`, `bestuur:<vak>` or `beheer` (what the UI sends at login).
    pub fn parse(raw: &str) -> Result<Role> {
        match raw.split_once(':') {
            None if raw == "docent" => Ok(Role::Docent(None)),
            Some(("docent", vak)) if is_vak_key(vak) => Ok(Role::Docent(Some(vak.to_owned()))),
            None if raw == "beheer" => Ok(Role::Beheer),
            Some(("bestuur", vak)) if is_vak_key(vak) => Ok(Role::Bestuur(vak.to_owned())),
            Some(("gast", vak)) if is_vak_key(vak) => Ok(Role::Gast(vak.to_owned())),
            _ => Err(invalid(&format!("Onbekende rol: {raw}"))),
        }
    }
}

fn is_vak_key(vak: &str) -> bool {
    !vak.is_empty()
        && vak
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// Who is logged in on this machine, and how.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub user_id: String,
    pub role: Role,
}

impl Session {
    /// The vak this session works in: the login vak of a docent, bestuur or gast; `None` for the
    /// admin (every vak) and a docent without one.
    pub fn vak(&self) -> Option<&str> {
        match &self.role {
            Role::Docent(vak) => vak.as_deref(),
            Role::Bestuur(vak) | Role::Gast(vak) => Some(vak),
            Role::Beheer => None,
        }
    }
}

fn invalid(message: &str) -> Error {
    Error::InvalidArgument {
        message: message.to_owned(),
    }
}

fn forbidden(message: impl Into<String>) -> Error {
    Error::Forbidden {
        message: message.into(),
    }
}

fn read_school(storage: &Storage) -> Result<Option<Value>> {
    // An unreadable school.json (still syncing) counts as "no secties".
    Ok(storage
        .read_json(&RelPath::parse("school.json")?)
        .ok()
        .flatten())
}

fn read_user(storage: &Storage, user_id: &str) -> Option<Map<String, Value>> {
    let rel = crate::auth::user_path(user_id).ok()?;
    match storage.read_json(&rel).ok()?? {
        Value::Object(user) => Some(user),
        _ => None,
    }
}

fn is_active(user: &Map<String, Value>) -> bool {
    user.get("actief") != Some(&Value::Bool(false))
}

/// The voorzitter and the secretaris of `vak` in `school.json` (`secties.<vak>`).
pub(crate) fn bestuur_of(school: &Value, vak: &str) -> Vec<String> {
    let Some(sectie) = school.pointer(&format!("/secties/{vak}")) else {
        return vec![];
    };
    ["voorzitter", "secretaris"]
        .iter()
        .filter_map(|k| sectie.get(*k).and_then(Value::as_str))
        .filter(|id| !id.is_empty())
        .map(str::to_owned)
        .collect()
}

/// Whether `user_id` may log in with `role` now: a bestuur role needs `school.json` to name the
/// user for that vak, beheer needs an active admin. Every role needs an active user.
pub(crate) fn role_allowed(storage: &Storage, user_id: &str, role: &Role) -> Result<bool> {
    if let Role::Gast(vak) = role {
        return Ok(user_id == gast_id(vak) && gast_enabled(storage, vak)?);
    }
    let Some(user) = read_user(storage, user_id) else {
        return Ok(false);
    };
    if !is_active(&user) {
        return Ok(false);
    }
    Ok(match role {
        Role::Docent(None) => true,
        Role::Docent(Some(vak)) => text_list(user.get("vakken"))
            .iter()
            .any(|v| v.eq_ignore_ascii_case(vak)),
        Role::Beheer => user.get("isAdmin") == Some(&Value::Bool(true)),
        Role::Bestuur(vak) => read_school(storage)?
            .is_some_and(|school| bestuur_of(&school, vak).iter().any(|id| id == user_id)),
        Role::Gast(_) => false,
    })
}

/// The session id of a gast of `vak` (no user file; also the presence file name).
pub(crate) fn gast_id(vak: &str) -> String {
    format!("gast-{vak}")
}

/// `school.json` `secties.<vak>.gast` is `true` (step 36): the vak's login list shows a Gast.
pub(crate) fn gast_enabled(storage: &Storage, vak: &str) -> Result<bool> {
    Ok(read_school(storage)?.is_some_and(|school| {
        school.pointer(&format!("/secties/{vak}/gast")) == Some(&Value::Bool(true))
    }))
}

/// The role as it holds now: a bestuur or beheer role the user lost since the login falls back
/// to docent (7b n4). A deactivated user keeps no rights at all (`None`).
pub(crate) fn effective_role(storage: &Storage, session: &Session) -> Result<Option<Role>> {
    if role_allowed(storage, &session.user_id, &session.role)? {
        return Ok(Some(session.role.clone()));
    }
    // A voorzitter or secretaris keeps the vak as a docent of it; else a docent without one.
    let vak = session.vak().map(str::to_owned);
    for fallback in [Role::Docent(vak), Role::Docent(None)] {
        if role_allowed(storage, &session.user_id, &fallback)? {
            return Ok(Some(fallback));
        }
    }
    Ok(None)
}

/// `(year, vak, student id)` of `<year>/scores/<vak>/<id>.json` (folders and extension in any
/// ASCII case, as the rubric guard).
pub(crate) fn score_file(rel: &str) -> Option<(&str, &str, &str)> {
    let mut parts = rel.split('/');
    let (Some(year), Some(dir), Some(vak), Some(file), None) = (
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
    ) else {
        return None;
    };
    if !dir.eq_ignore_ascii_case("scores") || vak.is_empty() || file.len() <= 5 {
        return None;
    }
    // Total on any UI path: a cut inside a multi-byte character is no score file (review 1.0 M3).
    let (stem, ext) = file.split_at_checked(file.len() - 5)?;
    ext.eq_ignore_ascii_case(".json")
        .then_some((year, vak, stem))
}

/// Checks a JSON write from the UI against the session's rights (`docs/reference/rights.md`
/// "Changing"); `new` = `None` is a delete. Default deny (step 55a.3, decision 216): a path
/// without a rule is refused, and every write needs a session whose role holds now.
pub fn check_json_write(
    storage: &Storage,
    session: Option<&Session>,
    rel: &RelPath,
    new: Option<&Value>,
) -> Result<()> {
    let kind = kind_of(rel.as_str());
    match &kind {
        Kind::Berichten => Err(forbidden(
            "Berichten worden alleen via het berichtenpaneel geschreven.",
        )),
        // Presence goes through `update_presence` only, which keeps everyone to their own file
        // (the storage lets a gast write presence; review 35-36 n2).
        Kind::Presence => Err(forbidden(
            "Aanwezigheid wordt alleen door Maatwerk zelf geschreven.",
        )),
        Kind::Settings => check_settings_write(storage, session),
        Kind::User => check_user_write(storage, session, rel, new),
        Kind::Rtti(vak) => check_rtti_write(storage, session, vak),
        Kind::Eindtermen(vak) | Kind::Leerlijn(vak) => {
            access::writer(storage, session)?;
            if new.is_none() {
                return Err(forbidden(
                    "Eindtermen en een doorlopende leerlijn worden niet verwijderd: toetsen en \
                     opdrachten verwijzen ernaar.",
                ));
            }
            check_eindtermen_write(storage, session, vak)
        }
        Kind::Opdracht { id, json } => {
            check_opdracht_folder(storage, session, id)?;
            if *json
                && let (Some(new), Some(vak)) = (new, session.and_then(Session::vak))
                && !SchoolVakken::of(storage).owns(vak, &text_list(new.get("vakken")))
            {
                return Err(forbidden(
                    "Een opdracht moet bij je eigen vak horen: kies dat vak bij Vakken.",
                ));
            }
            Ok(())
        }
        Kind::Score(_) => {
            let file = score_file(rel.as_str()).expect("a score kind is a score file");
            scores::check_score_write(storage, session, rel, file, new)
        }
        _ => access::check_other_write(storage, session, rel, &kind, new),
    }
}

/// The opdracht id of a file in its folder (`opdrachten/<id>/<file…>`), else `None`.
pub fn opdracht_of(rel: &str) -> Option<&str> {
    let mut parts = rel.splitn(3, '/');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(dir), Some(id), Some(rest))
            if dir.eq_ignore_ascii_case("opdrachten") && !id.is_empty() && !rest.is_empty() =>
        {
            Some(id)
        }
        _ => None,
    }
}

/// Decision 136: a session changes (writes, deletes, adds images to) opdracht `id` only when it
/// belongs to the session's vak; a folder without `opdracht.json` yet is a new one and free. The
/// admin changes every opdracht, also one without a vak (decision 137); a gast none.
pub fn check_opdracht_folder(storage: &Storage, session: Option<&Session>, id: &str) -> Result<()> {
    let session = session.ok_or_else(|| forbidden("Niet ingelogd."))?;
    let role = effective_role(storage, session)?
        .ok_or_else(|| forbidden("Deze gebruiker is gedeactiveerd."))?;
    let vak = match &role {
        Role::Beheer => return Ok(()),
        Role::Gast(_) => return Err(Error::GuestReadOnly),
        Role::Docent(None) => {
            return Err(forbidden(
                "Log opnieuw in om opdrachten te wijzigen (de inlog kent je vak niet).",
            ));
        }
        Role::Docent(Some(vak)) | Role::Bestuur(vak) => vak,
    };
    let json = crate::opdracht_images::folder(id)?.join("opdracht.json")?;
    let Some(old) = storage.read_json(&json)? else {
        return Ok(());
    };
    if SchoolVakken::of(storage).owns(vak, &text_list(old.get("vakken"))) {
        Ok(())
    } else {
        Err(forbidden(
            "Deze opdracht hoort bij een ander vak. Kopieer hem naar je eigen vak om hem te \
             wijzigen.",
        ))
    }
}

/// `instellingen.json` is the admin's (Instellingen; the Cijfergemiddelden of decision 91 too).
/// Before step 55a.3 only `gemiddelden` was guarded; no other role's screen writes the file.
fn check_settings_write(storage: &Storage, session: Option<&Session>) -> Result<()> {
    if access::writer(storage, session)? == Role::Beheer {
        Ok(())
    } else {
        Err(forbidden(
            "Alleen de beheerder mag de instellingen wijzigen (ook de cijfergemiddelden, \
             Instellingen › Cijfergemiddelden).",
        ))
    }
}

/// The vakcode of `templates/rtti/<vakcode>_<jaar>.json` (the RTTI uitleg and leeradvies per
/// jaarlaag, C11, M3 decision 69; any ASCII case), or of the same file of OBIT or Bloom.
pub(crate) fn rtti_template_vak(rel: &str) -> Option<String> {
    let mut parts = rel.split('/');
    let (Some(dir), Some(sub), Some(file), None) =
        (parts.next(), parts.next(), parts.next(), parts.next())
    else {
        return None;
    };
    if !dir.eq_ignore_ascii_case("templates") || crate::beoordeling::uitleg_taxonomie(sub).is_none()
    {
        return None;
    }
    let stem = file
        .len()
        .checked_sub(5)
        .filter(|&n| file.is_char_boundary(n) && file[n..].eq_ignore_ascii_case(".json"))
        .map(|n| &file[..n])?;
    let (key, jaar) = stem.rsplit_once('_')?;
    if key.is_empty() || jaar.is_empty() {
        return None;
    }
    Some(key.to_ascii_lowercase())
}

/// Step 45 (decision 96): the RTTI uitleg and leeradvies of a vak are set in Instellingen by its
/// sectievoorzitter or -secretaris, or by the admin; a teacher or a gast reads them only.
fn check_rtti_write(storage: &Storage, session: Option<&Session>, vak: &str) -> Result<()> {
    let session = session.ok_or_else(|| forbidden("Niet ingelogd."))?;
    if matches!(session.role, Role::Gast(_)) {
        return Err(Error::GuestReadOnly);
    }
    match effective_role(storage, session)? {
        Some(Role::Beheer) => Ok(()),
        Some(Role::Bestuur(v)) if SchoolVakken::of(storage).owns(&v, &[vak.to_owned()]) => Ok(()),
        _ => Err(forbidden(
            "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de RTTI \
             uitleg en het leeradvies (Instellingen › RTTI uitleg).",
        )),
    }
}

/// M5 decision 50: the lists of eindtermen and the leerlijnen of a vak are changed by the bestuur
/// of the sectie that has it, and by the admin.
pub(crate) fn check_eindtermen_write(
    storage: &Storage,
    session: Option<&Session>,
    vak: &str,
) -> Result<()> {
    match access::writer(storage, session)? {
        Role::Beheer => Ok(()),
        Role::Bestuur(sectie) if SchoolVakken::of(storage).is_van(&sectie, vak) => Ok(()),
        _ => Err(forbidden(
            "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de eindtermen \
             en de doorlopende leerlijn van een vak.",
        )),
    }
}

/// The fields of a gebruiker that only the admin sets (Beheer › Gebruikers and its CSV import,
/// decisions 111-113). A teacher's own file keeps changing the rest (preferences, photo).
pub(crate) const ADMIN_USER_FIELDS: [&str; 9] = [
    "voornaam",
    "tussenvoegsel",
    "achternaam",
    "afkorting",
    "schoolsoort",
    "vakken",
    "actief",
    "isAdmin",
    "kleur",
];

/// The PIN fields of a gebruiker: set only by the core's own PIN flows (first PIN, change,
/// reset, recovery codes in `auth`), never by a UI write (review 44c M2).
pub(crate) const PIN_USER_FIELDS: [&str; 3] = ["pinHash", "recoveryCodeHashes", "pinTemporary"];

/// What a user record looks like to the UI (step 55a.3, security review M2): without the
/// [`PIN_USER_FIELDS`], with `hasPin` (the login screen's "first PIN or PIN", the Gebruikers
/// "Nog geen pincode") and `hasTemporaryPin` (M2.1: an admin's temporary PIN, changed at the
/// next login). A record that is not an object is returned as it is.
pub fn public_user(mut user: Value) -> Value {
    if let Value::Object(map) = &mut user {
        let has_pin = crate::auth::pin_hash(map).is_some();
        let temporary = crate::auth::admins::has_temporary_pin(map);
        for field in PIN_USER_FIELDS {
            map.remove(field);
        }
        map.insert(HAS_PIN_FIELD.to_owned(), Value::Bool(has_pin));
        map.insert(HAS_TEMP_PIN_FIELD.to_owned(), Value::Bool(temporary));
    }
    user
}

/// The flags [`public_user`] puts in place of the PIN fields; never stored.
pub(crate) const HAS_PIN_FIELD: &str = "hasPin";
pub(crate) const HAS_TEMP_PIN_FIELD: &str = "hasTemporaryPin";

/// What a read command returns for `rel`: user records through [`public_user`], the rest as
/// read.
pub fn outgoing(rel: &str, value: Value) -> Value {
    if kind_of(rel) == Kind::User {
        public_user(value)
    } else {
        value
    }
}

/// A UI write of `gebruikers/<id>.json` carries no PIN fields (the UI never sees them): they
/// come from the file on disk, and `hasPin` is dropped. Other paths pass unchanged.
pub fn with_stored_pin_fields(storage: &Storage, rel: &RelPath, new: Value) -> Result<Value> {
    if kind_of(rel.as_str()) != Kind::User {
        return Ok(new);
    }
    let Value::Object(mut map) = new else {
        return Ok(new);
    };
    map.remove(HAS_PIN_FIELD);
    map.remove(HAS_TEMP_PIN_FIELD);
    for field in PIN_USER_FIELDS {
        map.remove(field);
    }
    // Unreadable: the write is refused further on (its CAS or the check), not stripped of PINs.
    if let Some(Value::Object(old)) = storage.read_json(rel)? {
        for field in PIN_USER_FIELDS {
            if let Some(v) = old.get(field) {
                map.insert(field.to_owned(), v.clone());
            }
        }
    }
    Ok(Value::Object(map))
}

/// Step 44c (review M2): a UI write to `gebruikers/<id>.json`.
/// - The PIN fields never change through it, for anyone.
/// - `isAdmin` never changes through it (M2 decisions 30 and 33): an admin is made with
///   `auth::Auth::create_admin`, never promoted or demoted, never deleted.
/// - The admin creates, deletes and changes gebruikers (the screen and its CSV import).
/// - Anyone else writes only their own file and keeps its [`ADMIN_USER_FIELDS`] (preferences,
///   photo).
fn check_user_write(
    storage: &Storage,
    session: Option<&Session>,
    rel: &RelPath,
    new: Option<&Value>,
) -> Result<()> {
    let old = storage.read_json(rel).ok().flatten();
    let field =
        |v: Option<&Value>, f: &str| v.and_then(|v| v.get(f)).filter(|x| !x.is_null()).cloned();
    if new.is_some()
        && PIN_USER_FIELDS
            .iter()
            .any(|f| field(old.as_ref(), f) != field(new, f))
    {
        return Err(forbidden(
            "De pincode wijzig je alleen via het inlogscherm of met Pincode resetten.",
        ));
    }
    let admin_flag =
        |v: Option<&Value>| v.and_then(|v| v.get("isAdmin")) == Some(&Value::Bool(true));
    match (&old, new) {
        (Some(_), None) if admin_flag(old.as_ref()) => {
            return Err(forbidden(
                "Een beheerder wordt niet verwijderd: deactiveer de beheerder.",
            ));
        }
        (None, Some(_)) if admin_flag(new) => {
            return Err(forbidden(
                "Een beheerder voeg je toe met Beheerder toevoegen (Beheer › Gebruikers).",
            ));
        }
        (Some(_), Some(_)) if admin_flag(old.as_ref()) != admin_flag(new) => {
            return Err(forbidden(
                "Een docent wordt geen beheerder en een beheerder geen docent: een beheerder \
                 voeg je apart toe.",
            ));
        }
        _ => {}
    }
    let Some(session) = session else {
        return Err(forbidden("Niet ingelogd."));
    };
    let role = effective_role(storage, session)?;
    if role == Some(Role::Beheer) {
        return Ok(());
    }
    let own = rel
        .as_str()
        .split('/')
        .nth(1)
        .and_then(|file| file.get(..file.len().saturating_sub(5)))
        == Some(session.user_id.as_str());
    let same = match (&old, new) {
        (Some(old), Some(new)) => ADMIN_USER_FIELDS.iter().all(|f| old.get(*f) == new.get(*f)),
        _ => false, // a new gebruiker, or a delete
    };
    if role.is_some() && !matches!(role, Some(Role::Gast(_))) && own && same {
        return Ok(());
    }
    Err(forbidden(
        "Alleen de beheerder mag gebruikers toevoegen, verwijderen of hun gegevens wijzigen \
         (Beheer › Gebruikers).",
    ))
}

#[cfg(test)]
mod tests;
