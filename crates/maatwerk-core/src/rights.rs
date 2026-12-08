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

use std::collections::BTreeSet;

use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::storage::Storage;

/// The score file keys that hold per-exam entries.
const EXAM_KEYS: [&str; 4] = ["scores", "overrides", "observations", "po"];
/// Score file keys that never need a right (bookkeeping).
const FREE_KEYS: [&str; 2] = ["_meta", "student_id"];

/// The first login with this app raises `school.json` `minAppVersion` to this: an older app
/// would ignore the score lock, so it opens read-only (step 35).
pub const RIGHTS_MIN_APP_VERSION: &str = "0.26.0";

/// After every login: raise `minAppVersion` (see [`RIGHTS_MIN_APP_VERSION`]). A failure (a
/// read-only folder, a conflict) is logged; the next login tries again.
pub fn after_login(storage: &Storage) {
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

/// The wiskunde variants an opdracht or observatie can name (`domain/opdrachten.ts`
/// `WI_VARIANTS`); a session of vak `wi` owns them all.
pub const WI_VARIANTS: [&str; 5] = ["wisob", "wisa", "wisb", "wisc", "wisd"];

/// Whether an item with these `vakken` belongs to `vak` (decision 136): `wi` also owns the
/// wiskunde variants. An item without vakken belongs to no vak (the admin's, decision 137).
pub fn vakken_fit(vakken: &[String], vak: &str) -> bool {
    vakken.iter().any(|v| {
        v.eq_ignore_ascii_case(vak)
            || (vak.eq_ignore_ascii_case("wi")
                && WI_VARIANTS.iter().any(|w| v.eq_ignore_ascii_case(w)))
    })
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
pub fn bestuur_of(school: &Value, vak: &str) -> Vec<String> {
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
pub fn role_allowed(storage: &Storage, user_id: &str, role: &Role) -> Result<bool> {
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
        Role::Docent(Some(vak)) => str_list(user.get("vakken"))
            .iter()
            .any(|v| v.eq_ignore_ascii_case(vak)),
        Role::Beheer => user.get("isAdmin") == Some(&Value::Bool(true)),
        Role::Bestuur(vak) => read_school(storage)?
            .is_some_and(|school| bestuur_of(&school, vak).iter().any(|id| id == user_id)),
        Role::Gast(_) => false,
    })
}

/// The session id of a gast of `vak` (no user file; also the presence file name).
pub fn gast_id(vak: &str) -> String {
    format!("gast-{vak}")
}

/// `school.json` `secties.<vak>.gast` is `true` (step 36): the vak's login list shows a Gast.
pub fn gast_enabled(storage: &Storage, vak: &str) -> Result<bool> {
    Ok(read_school(storage)?.is_some_and(|school| {
        school.pointer(&format!("/secties/{vak}/gast")) == Some(&Value::Bool(true))
    }))
}

/// The role as it holds now: a bestuur or beheer role the user lost since the login falls back
/// to docent (7b n4). A deactivated user keeps no rights at all (`None`).
pub fn effective_role(storage: &Storage, session: &Session) -> Result<Option<Role>> {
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
pub fn score_file(rel: &str) -> Option<(&str, &str, &str)> {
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
    let (stem, ext) = file.split_at(file.len() - 5);
    ext.eq_ignore_ascii_case(".json")
        .then_some((year, vak, stem))
}

/// Checks a JSON write from the UI against the session's rights. Guarded: score files (step 35),
/// the Cijfergemiddelden in `instellingen.json` (step 38), what the admin sets of a gebruiker
/// (step 44c) and the RTTI uitleg / leeradvies files (step 45); `new` = `None` is a delete.
pub fn check_json_write(
    storage: &Storage,
    session: Option<&Session>,
    rel: &RelPath,
    new: Option<&Value>,
) -> Result<()> {
    if crate::berichten::is_berichten_path(rel) {
        return Err(forbidden(
            "Berichten worden alleen via het berichtenpaneel geschreven.",
        ));
    }
    // Presence goes through `update_presence` only, which keeps a gast to its own file (the
    // storage lets a gast write presence; review 35-36 n2).
    if rel
        .as_str()
        .split_once('/')
        .is_some_and(|(dir, _)| dir.eq_ignore_ascii_case(crate::storage::PRESENCE_DIR))
    {
        return Err(forbidden(
            "Aanwezigheid wordt alleen door Maatwerk zelf geschreven.",
        ));
    }
    if rel
        .as_str()
        .eq_ignore_ascii_case(crate::snapshots::SETTINGS_FILE)
    {
        return check_settings_write(storage, session, rel, new);
    }
    if is_user_file(rel.as_str()) {
        return check_user_write(storage, session, rel, new);
    }
    if let Some(vak) = rtti_template_vak(rel.as_str()) {
        return check_rtti_write(storage, session, &vak);
    }
    if let Some(id) = opdracht_of(rel.as_str()) {
        check_opdracht_folder(storage, session, id)?;
        let is_json = rel
            .as_str()
            .rsplit('/')
            .next()
            .is_some_and(|f| f.eq_ignore_ascii_case("opdracht.json"));
        if is_json
            && let (Some(new), Some(vak)) = (new, session.and_then(Session::vak))
            && !vakken_fit(&str_list(new.get("vakken")), vak)
        {
            return Err(forbidden(
                "Een opdracht moet bij je eigen vak horen: kies dat vak bij Vakken.",
            ));
        }
        return Ok(());
    }
    let Some((year, vak, student)) = score_file(rel.as_str()) else {
        return Ok(());
    };
    let session = session.ok_or_else(|| forbidden("Niet ingelogd."))?;
    let role = effective_role(storage, session)?
        .ok_or_else(|| forbidden("Deze gebruiker is gedeactiveerd."))?;
    match role {
        Role::Beheer => return Ok(()),
        Role::Bestuur(ref v) if v.eq_ignore_ascii_case(vak) => return Ok(()),
        Role::Gast(_) => return Err(Error::GuestReadOnly),
        _ => {}
    }
    // Fail closed: an unreadable file is not "empty" (review 35-36 m6). A colleague's change
    // between this read and the write is caught by the write's own compare-and-swap: the UI
    // writes with the hash it read, so a file that changed since then is refused.
    let old = storage.read_json(rel)?.unwrap_or(Value::Null);
    let empty = Value::Null;
    let new = new.unwrap_or(&empty);
    let changed = changed_entries(&old, new);
    if changed.is_empty() {
        return Ok(());
    }
    let year_ctx = YearGroups::read(storage, year, vak, &session.user_id)?;
    if year_ctx.teaches(student) {
        return Ok(());
    }
    for entry in &changed {
        let ok = match entry {
            Changed::Other => false,
            Changed::Exam(exam_id) => {
                exam_change_allowed(storage, (year, vak), &year_ctx, student, exam_id, &old, new)?
            }
        };
        if !ok {
            return Err(forbidden(format!(
                "Je mag de scores van leerling {student} niet wijzigen: die leerling zit niet in \
                 een van je groepen. De docent van de leerling, de sectievoorzitter of de \
                 sectiesecretaris kan dat wel."
            )));
        }
    }
    Ok(())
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
    if vakken_fit(&str_list(old.get("vakken")), vak) {
        Ok(())
    } else {
        Err(forbidden(
            "Deze opdracht hoort bij een ander vak. Kopieer hem naar je eigen vak om hem te \
             wijzigen.",
        ))
    }
}

/// Only the admin changes the school's Cijfergemiddelden (decision 91): a write that leaves
/// `gemiddelden` as it is passes for everyone, as before step 38.
fn check_settings_write(
    storage: &Storage,
    session: Option<&Session>,
    rel: &RelPath,
    new: Option<&Value>,
) -> Result<()> {
    let field = crate::numbers::format::SCHOOL_FIELD;
    let old = storage.read_json(rel).ok().flatten();
    let before = old.as_ref().and_then(|v| v.get(field));
    let after = new.and_then(|v| v.get(field));
    if before == after {
        return Ok(());
    }
    let admin = match session {
        Some(session) => effective_role(storage, session)? == Some(Role::Beheer),
        None => false,
    };
    if admin {
        Ok(())
    } else {
        Err(forbidden(
            "Alleen de beheerder mag de cijfergemiddelden wijzigen (Instellingen › Cijfergemiddelden).",
        ))
    }
}

/// The vak of `templates/rtti/<key>_<jaar>.json` (the RTTI uitleg and leeradvies per jaarlaag,
/// C11; any ASCII case): the key itself, or `wi` for the bovenbouw variants `wisa`..`wisd`.
pub fn rtti_template_vak(rel: &str) -> Option<String> {
    let mut parts = rel.split('/');
    let (Some(dir), Some(sub), Some(file), None) =
        (parts.next(), parts.next(), parts.next(), parts.next())
    else {
        return None;
    };
    if !dir.eq_ignore_ascii_case("templates") || !sub.eq_ignore_ascii_case("rtti") {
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
    let key = key.to_ascii_lowercase();
    Some(match key.as_str() {
        "wisa" | "wisb" | "wisc" | "wisd" => "wi".to_owned(),
        _ => key,
    })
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
        Some(Role::Bestuur(v)) if v.eq_ignore_ascii_case(vak) => Ok(()),
        _ => Err(forbidden(
            "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de RTTI \
             uitleg en het leeradvies (Instellingen › RTTI uitleg).",
        )),
    }
}

/// The fields of a gebruiker that only the admin sets (Beheer › Gebruikers and its CSV import,
/// decisions 111-113). A teacher's own file keeps changing the rest (preferences, photo).
pub const ADMIN_USER_FIELDS: [&str; 9] = [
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

/// `gebruikers/<id>.json` (one level, any case).
fn is_user_file(rel: &str) -> bool {
    let mut parts = rel.split('/');
    matches!(
        (parts.next(), parts.next(), parts.next()),
        (Some(dir), Some(file), None)
            if dir.eq_ignore_ascii_case("gebruikers")
                && file.len() > 5
                && file[file.len() - 5..].eq_ignore_ascii_case(".json")
    )
}

/// The PIN fields of a gebruiker: set only by the core's own PIN flows (first PIN, change,
/// reset, recovery codes in `auth`), never by a UI write (review 44c M2).
pub const PIN_USER_FIELDS: [&str; 2] = ["pinHash", "recoveryCodeHashes"];

/// Step 44c (review M2): a UI write to `gebruikers/<id>.json`.
/// - The PIN fields never change through it, for anyone.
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

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum Changed {
    Exam(String),
    /// A key outside the per-exam ones.
    Other,
}

fn obj(v: &Value) -> Option<&Map<String, Value>> {
    v.as_object()
}

/// The entry of `key` for `exam` (absent = `None`).
fn entry<'a>(rec: &'a Value, key: &str, exam: &str) -> Option<&'a Value> {
    rec.get(key).and_then(|m| m.get(exam))
}

/// What differs between two score records, per exam.
fn changed_entries(old: &Value, new: &Value) -> BTreeSet<Changed> {
    let mut out = BTreeSet::new();
    let empty = Map::new();
    let (o, n) = (obj(old).unwrap_or(&empty), obj(new).unwrap_or(&empty));
    let keys: BTreeSet<&String> = o.keys().chain(n.keys()).collect();
    for key in keys {
        if FREE_KEYS.contains(&key.as_str()) {
            continue;
        }
        let (a, b) = (o.get(key.as_str()), n.get(key.as_str()));
        if !EXAM_KEYS.contains(&key.as_str()) {
            if a != b {
                out.insert(Changed::Other);
            }
            continue;
        }
        let (am, bm) = (
            a.and_then(obj).unwrap_or(&empty),
            b.and_then(obj).unwrap_or(&empty),
        );
        if a.is_some_and(|v| !v.is_object()) || b.is_some_and(|v| !v.is_object()) {
            if a != b {
                out.insert(Changed::Other);
            }
            continue;
        }
        for exam in am.keys().chain(bm.keys()) {
            if am.get(exam) != bm.get(exam) {
                out.insert(Changed::Exam(exam.clone()));
            }
        }
    }
    out
}

/// True when `new` holds nothing for the exam: everything was removed.
fn nothing_for(rec: &Value, exam: &str) -> bool {
    EXAM_KEYS.iter().all(|k| entry(rec, k, exam).is_none())
}

/// The student's own lines for the exam; absent, `null` and `[]` are the same (none).
fn own_lines<'a>(rec: &'a Value, exam: &str) -> Option<&'a Value> {
    entry(rec, "po", exam)
        .and_then(|p| p.get("ownLines"))
        .filter(|v| !v.is_null() && v.as_array().is_none_or(|a| !a.is_empty()))
}

fn str_list(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .map(|a| a.iter().filter_map(id_string).collect())
        .unwrap_or_default()
}

/// A student or user id as a string (old files may hold numbers).
fn id_string(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// A change to one exam's entries of a student the user does not teach. Allowed only as the
/// consequence of an exam edit (any teacher of the vak may edit exams) or, for a PO, through a
/// projectgroep the user has a student in (decision 79):
///
/// - the exam is gone, or the student is in no projectgroep of the PO: only removing everything;
/// - a test: only removing observaties the exam no longer lists (`obs_ids`);
/// - a PO: a projectgroep with one of the user's students may be graded (not the student's own
///   lines); any other projectgroep only by the move of the student into it (taking the new
///   group's grading, decision 19), own lines unchanged.
fn exam_change_allowed(
    storage: &Storage,
    (year, vak): (&str, &str),
    groups: &YearGroups,
    student: &str,
    exam_id: &str,
    old: &Value,
    new: &Value,
) -> Result<bool> {
    let exam = RelPath::parse(&format!("{year}/exams/{exam_id}.json"))
        .ok()
        .and_then(|rel| storage.read_json(&rel).ok().flatten());
    let Some(exam) = exam else {
        return Ok(nothing_for(new, exam_id));
    };
    if exam.get("kind").and_then(Value::as_str) != Some("po") {
        let same = |k| entry(old, k, exam_id) == entry(new, k, exam_id);
        if !(same("scores") && same("overrides") && same("po")) {
            return Ok(false);
        }
        let before = str_list(entry(old, "observations", exam_id));
        let after = str_list(entry(new, "observations", exam_id));
        let listed = str_list(exam.get("obs_ids"));
        return Ok(after.iter().all(|o| before.contains(o))
            && before
                .iter()
                .filter(|o| !after.contains(o))
                .all(|o| !listed.contains(o)));
    }
    let group = exam
        .get("projectgroepen")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|g| str_list(g.get("student_ids")).iter().any(|s| s == student));
    let Some(group) = group else {
        return Ok(nothing_for(new, exam_id));
    };
    if own_lines(old, exam_id) != own_lines(new, exam_id) {
        return Ok(false);
    }
    if str_list(group.get("student_ids"))
        .iter()
        .any(|m| groups.teaches(m))
    {
        return Ok(true);
    }
    // The move (`takeNewGroupGrading`): from another projectgroep (or none) into this one, taking
    // a staying member's grading, or none when the group has no grading yet.
    let Some(group_id) = group.get("id").and_then(Value::as_str) else {
        return Ok(false);
    };
    let pg = |rec: &Value| {
        entry(rec, "po", exam_id)
            .and_then(|p| p.get("projectgroep"))
            .and_then(Value::as_str)
            .map(str::to_owned)
    };
    if pg(old).as_deref() == Some(group_id) {
        return Ok(false);
    }
    let grading = group_grading(new, exam_id);
    if grading.is_empty() {
        // Clearing is a move only out of another projectgroep, or when there was nothing: a
        // grading without `projectgroep` stays the student's teacher's (review m3).
        return Ok(pg(old).is_some() || group_grading(old, exam_id).is_empty());
    }
    if pg(new).as_deref() != Some(group_id) {
        return Ok(false);
    }
    for member in str_list(group.get("student_ids")) {
        if member == student {
            continue;
        }
        let Ok(rel) = RelPath::parse(&format!("{year}/scores/{vak}/{member}.json")) else {
            continue;
        };
        if let Some(rec) = storage.read_json(&rel).ok().flatten()
            && group_grading(&rec, exam_id) == grading
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The projectgroep's part of a student's PO entries (decision 19: the same in every member's
/// file), with empty values left out so that equal gradings compare equal: the category scores,
/// the general observaties, and `po` without `projectgroep` and `ownLines`.
fn group_grading(rec: &Value, exam: &str) -> Map<String, Value> {
    let mut out = Map::new();
    let keep = |v: &Value| match v {
        Value::Null => false,
        Value::String(s) => !s.trim().is_empty(),
        Value::Array(a) => !a.is_empty(),
        Value::Object(o) => !o.is_empty(),
        _ => true,
    };
    let clean = |v: &Value| -> Value {
        match v {
            Value::Object(o) => Value::Object(
                o.iter()
                    .filter(|(_, v)| keep(v))
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
            ),
            other => other.clone(),
        }
    };
    if let Some(scores) = entry(rec, "scores", exam).map(clean).filter(keep) {
        out.insert("scores".into(), scores);
    }
    if let Some(obs) = entry(rec, "observations", exam).filter(|v| keep(v)) {
        out.insert("observations".into(), obs.clone());
    }
    if let Some(Value::Object(po)) = entry(rec, "po", exam) {
        for (k, v) in po {
            if k != "projectgroep" && k != "ownLines" && keep(v) {
                out.insert(format!("po.{k}"), clean(v));
            }
        }
    }
    out.retain(|_, v| keep(v));
    out
}

/// The students of the user's groups of one vak in one school year.
struct YearGroups {
    students: BTreeSet<String>,
}

impl YearGroups {
    fn read(storage: &Storage, year: &str, vak: &str, user_id: &str) -> Result<YearGroups> {
        let dir = RelPath::parse(&format!("{year}/groups"))?;
        let mut students = BTreeSet::new();
        for group in storage.read_all_json(&dir)? {
            let subject = group.get("subject").and_then(Value::as_str);
            if !subject.is_some_and(|s| s.eq_ignore_ascii_case(vak)) {
                continue;
            }
            if !str_list(group.get("docenten")).iter().any(|d| d == user_id) {
                continue;
            }
            students.extend(str_list(group.get("student_ids")));
        }
        Ok(YearGroups { students })
    }

    fn teaches(&self, student: &str) -> bool {
        self.students.contains(student)
    }
}

#[cfg(test)]
mod tests;
