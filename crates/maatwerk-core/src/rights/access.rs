// SPDX-License-Identifier: AGPL-3.0-or-later

//! Full rights checking (step 55a.3, PLAN-2 decisions 216-219, `docs/reference/rights.md`):
//! which logical path is what ([`Kind`]), who may read it ([`Access::may_read`]) and the write
//! rules for the files that had none before (school, students, groups, exams, rubrics,
//! observaties, photos). Default deny: a path that is not one of the kinds is read and written
//! by nobody through the UI.

use std::sync::OnceLock;

use serde_json::{Map, Value};

use super::{Role, Session, effective_role, forbidden, rtti_template_vak, score_file};
use crate::eindtermen::bestand::{LeerlijnNaam, LijstNaam};
use crate::error::{Error, Result};
use crate::ids::text_list;
use crate::paths::{RelPath, is_year_name as is_year};
use crate::storage::Storage;
use crate::vakken::model::SchoolVakken;
use crate::watcher::{Change, ChangeKind};

/// What a logical path is, for the rights.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kind {
    /// `config.json`.
    Config,
    /// `school.json`.
    School,
    /// `instellingen.json`.
    Settings,
    /// `gebruikers/<id>.json`.
    User,
    /// `afbeeldingen/<name>`: the file name without extension.
    Photo(String),
    /// `aanwezigheid/<id>.json`.
    Presence,
    /// `<year>/students-<year>.json`.
    Students,
    /// `<year>/groups/<id>.json`.
    Group,
    /// `<year>/exams/<id>.json`.
    Exam,
    /// `<year>/scores/<vak>/<id>.json`: the vak.
    Score(String),
    /// `observaties/<id>.json`.
    Observatie,
    /// `rubrics/<id>.json`.
    Rubric,
    /// A file in `opdrachten/<id>/`: the id, and whether it is `opdracht.json`.
    Opdracht { id: String, json: bool },
    /// `templates/rtti/<vakcode>_<jaar>.json`, also of OBIT and Bloom: the vakcode.
    Rtti(String),
    /// `eindtermen/<vak>_<soort>.json`: the vak.
    Eindtermen(String),
    /// `leerlijn/<vak>_<soort>_<programma>.json`: the vak.
    Leerlijn(String),
    /// Berichten and their read state: only through the berichten commands.
    Berichten,
    /// Anything else: `sleutels.json`, `snapshots/**`, unknown paths. Nobody through the UI.
    Other,
}

/// `<stem>.json` (any ASCII case) -> the stem.
fn json_stem(file: &str) -> Option<&str> {
    let n = file.len().checked_sub(5)?;
    (n > 0 && file.is_char_boundary(n) && file[n..].eq_ignore_ascii_case(".json"))
        .then(|| &file[..n])
}

/// Classifies a logical path (folders in any ASCII case, as the other guards).
pub fn kind_of(rel: &str) -> Kind {
    if crate::berichten::is_berichten_path_str(rel) {
        return Kind::Berichten;
    }
    let parts: Vec<&str> = rel.split('/').collect();
    let eq = |a: &str, b: &str| a.eq_ignore_ascii_case(b);
    match parts.as_slice() {
        [f] if eq(f, "config.json") => Kind::Config,
        [f] if eq(f, "school.json") => Kind::School,
        [f] if eq(f, crate::snapshots::SETTINGS_FILE) => Kind::Settings,
        [d, f] if eq(d, "gebruikers") && json_stem(f).is_some() => Kind::User,
        [d, f] if eq(d, crate::storage::IMAGES_DIR) => {
            let stem = f.rsplit_once('.').map_or(*f, |(s, _)| s);
            Kind::Photo(stem.to_owned())
        }
        [d, f] if eq(d, crate::storage::PRESENCE_DIR) && json_stem(f).is_some() => Kind::Presence,
        [d, f] if eq(d, "observaties") && json_stem(f).is_some() => Kind::Observatie,
        [d, f] if eq(d, "rubrics") && json_stem(f).is_some() => Kind::Rubric,
        [y, f] if is_year(y) && json_stem(f).is_some_and(|s| eq(s, &format!("students-{y}"))) => {
            Kind::Students
        }
        [y, d, f] if is_year(y) && eq(d, "groups") && json_stem(f).is_some() => Kind::Group,
        [y, d, f] if is_year(y) && eq(d, "exams") && json_stem(f).is_some() => Kind::Exam,
        [d, id, rest @ ..] if eq(d, "opdrachten") && !id.is_empty() && !rest.is_empty() => {
            Kind::Opdracht {
                id: (*id).to_owned(),
                json: rest.len() == 1 && eq(rest[0], "opdracht.json"),
            }
        }
        _ => {
            if let Some((_, vak, _)) = score_file(rel) {
                return Kind::Score(vak.to_owned());
            }
            if let Some(vak) = rtti_template_vak(rel) {
                return Kind::Rtti(vak);
            }
            if let Some(naam) = LijstNaam::of_path(rel) {
                return Kind::Eindtermen(naam.vak);
            }
            if let Some(naam) = LeerlijnNaam::of_path(rel) {
                return Kind::Leerlijn(naam.lijst.vak);
            }
            Kind::Other
        }
    }
}

/// The rights of one session, worked out once per command (the role is checked against
/// `school.json` and the user file, as at every guarded write).
#[derive(Debug, Clone)]
pub struct Access {
    user_id: Option<String>,
    /// `None`: no session, or a deactivated user.
    role: Option<Role>,
    /// `school.json`, read when a rule first asks for it and once per command: a list judges
    /// every file by the same school (M3.2 n5).
    school: OnceLock<SchoolVakken>,
}

impl Access {
    /// The rights of `session` now.
    pub fn of(storage: &Storage, session: Option<&Session>) -> Result<Access> {
        let Some(session) = session else {
            return Ok(Access::none());
        };
        Ok(Access {
            user_id: Some(session.user_id.clone()),
            role: effective_role(storage, session)?,
            school: OnceLock::new(),
        })
    }

    /// The login screen: no session.
    pub fn none() -> Access {
        Access {
            user_id: None,
            role: None,
            school: OnceLock::new(),
        }
    }

    /// The admin (tests and core-internal reads).
    pub fn admin() -> Access {
        Access {
            user_id: None,
            role: Some(Role::Beheer),
            school: OnceLock::new(),
        }
    }

    fn school(&self, storage: &Storage) -> &SchoolVakken {
        self.school.get_or_init(|| SchoolVakken::of(storage))
    }

    /// The logged-in user (also of a deactivated one); `None` on the login screen.
    pub fn user_id(&self) -> Option<&str> {
        self.user_id.as_deref()
    }

    pub fn role(&self) -> Option<&Role> {
        self.role.as_ref()
    }

    pub(crate) fn is_admin(&self) -> bool {
        self.role == Some(Role::Beheer)
    }

    /// Logged in with a role that holds now (a bare `docent` too).
    pub(crate) fn logged_in(&self) -> bool {
        self.role.is_some()
    }

    /// The vak whose data this session reads: the login vak of a docent, bestuur or gast. The
    /// admin reads every vak ([`Access::reads_vak`]); a bare `docent` none.
    pub fn vak(&self) -> Option<&str> {
        match &self.role {
            Some(Role::Docent(Some(v)) | Role::Bestuur(v) | Role::Gast(v)) => Some(v),
            _ => None,
        }
    }

    /// Whether the session reads the data of `vak` (scores, exams, groups, rubrics, RTTI).
    pub(crate) fn reads_vak(&self, vak: &str) -> bool {
        self.is_admin() || self.vak().is_some_and(|v| v.eq_ignore_ascii_case(vak))
    }

    /// Whether an item with these vakcodes is of the login's sectie (the admin's: always).
    fn owns(&self, storage: &Storage, vakken: &[String]) -> bool {
        self.is_admin()
            || self
                .vak()
                .is_some_and(|sectie| self.school(storage).owns(sectie, vakken))
    }

    /// Whether the session reads the eindtermen and leerlijn of a vak (M5 decisions 50 and 77):
    /// the sectie that has it, its gast too, and the admin.
    fn reads_eindtermen(&self, storage: &Storage, vak: &str) -> bool {
        self.is_admin()
            || self
                .vak()
                .is_some_and(|sectie| self.school(storage).is_van(sectie, vak))
    }

    /// [`Self::reads_eindtermen`] as an error, for the commands about one vak.
    pub(crate) fn check_eindtermen_read(&self, storage: &Storage, vak: &str) -> Result<()> {
        self.require_login()?;
        if self.reads_eindtermen(storage, vak) {
            Ok(())
        } else {
            Err(forbidden("Dit vak hoort niet bij je inlog."))
        }
    }

    /// Whether the session may read `rel`, whose content is `value` when the rule depends on
    /// it (`None`: not read, or the file does not exist). A rule that needs the content and
    /// gets none allows: a missing file reads as nothing anyway, and a caller that could not
    /// read it has nothing to return. Opdracht files other than `opdracht.json` read the
    /// folder's `opdracht.json` for a gast.
    pub fn may_read(&self, storage: &Storage, rel: &str, value: Option<&Value>) -> Result<bool> {
        let kind = kind_of(rel);
        // What the login screen needs (rights.md "Reading").
        match kind {
            Kind::Config | Kind::School | Kind::User | Kind::Photo(_) => return Ok(true),
            _ => {}
        }
        if !self.logged_in() {
            return Ok(false);
        }
        let subject_fits = |v: Option<&Value>| match v {
            None => true,
            Some(v) => v
                .get("subject")
                .and_then(Value::as_str)
                .is_some_and(|s| self.reads_vak(s)),
        };
        Ok(match kind {
            Kind::Presence | Kind::Students | Kind::Observatie => true,
            Kind::Group | Kind::Exam | Kind::Rubric => subject_fits(value),
            Kind::Score(vak) => self.reads_vak(&vak),
            Kind::Rtti(vak) => self.owns(storage, &[vak]),
            Kind::Eindtermen(vak) | Kind::Leerlijn(vak) => self.reads_eindtermen(storage, &vak),
            Kind::Settings => self.is_admin(),
            Kind::Opdracht { id, json } => match &self.role {
                Some(Role::Gast(vak)) => {
                    let school = self.school(storage);
                    let fits = |o: &Value| school.owns(vak, &text_list(o.get("vakken")));
                    if json {
                        // As an exam: judged by its content once that is read.
                        value.is_none_or(fits)
                    } else {
                        // A folder without (readable) opdracht.json belongs to no vak.
                        opdracht_json(storage, &id)?.as_ref().is_some_and(fits)
                    }
                }
                _ => true,
            },
            _ => false,
        })
    }

    /// [`Access::may_read`] as an error, for a single-file read.
    pub fn check_read(&self, storage: &Storage, rel: &str, value: Option<&Value>) -> Result<()> {
        if self.may_read(storage, rel, value)? {
            Ok(())
        } else if self.logged_in() {
            Err(forbidden("Dit mag je met je inlog niet lezen."))
        } else {
            Err(forbidden("Niet ingelogd."))
        }
    }
}

/// What a command asks before it does anything (rights.md "Commands", review 1.0 m12): the shell
/// has no rule of its own. Every refusal is `forbidden`.
impl Access {
    /// Any session whose role holds now (not the login screen, not a deactivated user).
    pub fn require_login(&self) -> Result<()> {
        if self.logged_in() {
            Ok(())
        } else {
            Err(forbidden("Niet ingelogd."))
        }
    }

    /// The one admin rule: the login's **role** is `beheer` and still holds (the user file:
    /// active and `isAdmin`), not merely an admin flag behind another login role.
    pub fn require_admin(&self) -> Result<()> {
        self.require_login()?;
        if self.is_admin() {
            Ok(())
        } else {
            Err(forbidden("Alleen de beheerder mag dit."))
        }
    }

    /// One vak's data (scores, numbers): the login vak, or the admin.
    pub fn require_vak(&self, vak: &str) -> Result<()> {
        self.require_login()?;
        if self.reads_vak(vak) {
            Ok(())
        } else {
            Err(forbidden("Dit vak hoort niet bij je inlog."))
        }
    }

    /// Student ids of every vak (`locks::students_with_data_for`): the group edit of a
    /// bestuur, the student delete of the admin.
    pub(crate) fn require_bestuur_or_admin(&self) -> Result<()> {
        self.require_login()?;
        match self.role {
            Some(Role::Beheer | Role::Bestuur(_)) => Ok(()),
            _ => Err(forbidden(
                "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder mag dit.",
            )),
        }
    }

    /// The AI assistant: any login but a gast (step 36).
    pub fn require_ai(&self) -> Result<()> {
        self.require_login()?;
        refuse_gast_ai(self.role.as_ref())
    }

    /// A file read as text (the editor's `.typ` files): only the files of an opdracht folder
    /// other than `opdracht.json`, as far as the session may read the opdracht (step 55a.3).
    /// Never a JSON record: a user file's text would hold the PIN fields.
    pub fn check_text_read(&self, storage: &Storage, rel: &str) -> Result<()> {
        if !matches!(kind_of(rel), Kind::Opdracht { json: false, .. }) {
            return Err(forbidden(
                "Alleen bestanden van een opdracht worden als tekst gelezen.",
            ));
        }
        self.check_read(storage, rel, None)
    }

    /// Opdracht `id` as a whole (preview, print, editor, copy-from): every vak's (decision
    /// 136), for a gast only its own.
    pub fn check_opdracht_read(&self, storage: &Storage, id: &str) -> Result<()> {
        crate::opdracht_images::check_opdracht_id(id)?;
        self.check_read(storage, &format!("opdrachten/{id}/opdracht.typ"), None)
    }
}

/// One refusal for every AI command: the assistant is not for a gast (step 36, decision 233).
fn refuse_gast_ai(role: Option<&Role>) -> Result<()> {
    match role {
        Some(Role::Gast(_)) => Err(forbidden("Een gast kan de AI-assistent niet gebruiken.")),
        _ => Ok(()),
    }
}

/// The AI data on this PC (conversations, settings, proposals) is the logged-in user's own
/// (security review m5: the UI names the user; on a shared PC one teacher's app could open
/// another's). A gast has none (decision 233).
pub fn check_own_ai_data(session: Option<&Session>, gebruiker: &str) -> Result<()> {
    refuse_gast_ai(session.map(|s| &s.role))?;
    if session.is_some_and(|s| s.user_id == gebruiker) {
        Ok(())
    } else {
        Err(forbidden("Alleen je eigen AI-gegevens zijn te openen."))
    }
}

impl Access {
    /// Whether the session hears of `change` (a `data:changed` event names the path and its
    /// `_meta`, so it follows the read rules; review 1.0 M11). A file whose rule needs its
    /// content (exam, group, rubric; `opdracht.json` for a gast) is read now: added or changed
    /// but not readable (syncing, damaged, tampered) reaches only the admin; a delete is judged
    /// by the path alone.
    /// Berichten: to every login but a gast (the panel re-reads through the berichten
    /// commands, which check the thread); the read state only one's own.
    pub(crate) fn may_see_change(&self, storage: &Storage, change: &Change) -> bool {
        let rel = change.rel_path.as_str();
        let kind = kind_of(rel);
        if kind == Kind::Berichten {
            return self.logged_in()
                && !matches!(self.role, Some(Role::Gast(_)))
                && match rel.split_once('/') {
                    Some((dir, file)) if dir.eq_ignore_ascii_case("berichten-gelezen") => self
                        .user_id()
                        .is_some_and(|id| file.eq_ignore_ascii_case(&format!("{id}.json"))),
                    _ => true,
                };
        }
        let content = match change.kind {
            ChangeKind::Deleted => None,
            ChangeKind::Added | ChangeKind::Changed if self.needs_content(&kind) => {
                match RelPath::parse(rel).map(|r| storage.read_json(&r)) {
                    Ok(Ok(Some(v))) => Some(v),
                    // No vak to judge by: only the admin, who reads every vak.
                    _ => return self.is_admin(),
                }
            }
            ChangeKind::Added | ChangeKind::Changed => None,
        };
        self.may_read(storage, rel, content.as_ref())
            .unwrap_or(false)
    }

    /// The changes of `batch` the session hears of ([`Access::may_see_change`]).
    pub fn visible_changes(&self, storage: &Storage, batch: Vec<Change>) -> Vec<Change> {
        batch
            .into_iter()
            .filter(|c| self.may_see_change(storage, c))
            .collect()
    }

    /// The paths of `paths` the session may hear of without their content (`tampered_files`:
    /// files that do not open). An exam, group or rubric that cannot be read has no vak to
    /// judge by: only the admin hears of it (review 1.0 M11, 06 m7); likewise an `opdracht.json`
    /// for a gast.
    pub fn visible_unreadable(
        &self,
        storage: &Storage,
        paths: impl IntoIterator<Item = String>,
    ) -> Result<Vec<String>> {
        let mut out = vec![];
        for path in paths {
            let seen = if self.needs_content(&kind_of(&path)) {
                self.is_admin()
            } else {
                self.may_read(storage, &path, None)?
            };
            if seen {
                out.push(path);
            }
        }
        Ok(out)
    }
}

impl Access {
    /// Whether the read rule of `kind` depends on the file's content for this session: the
    /// `subject` of an exam, group or rubric; the `vakken` of `opdracht.json` for a gast.
    fn needs_content(&self, kind: &Kind) -> bool {
        match kind {
            Kind::Exam | Kind::Group | Kind::Rubric => true,
            Kind::Opdracht { json: true, .. } => matches!(self.role, Some(Role::Gast(_))),
            _ => false,
        }
    }
}

fn opdracht_json(storage: &Storage, id: &str) -> Result<Option<Value>> {
    let rel = crate::opdracht_images::folder(id)?.join("opdracht.json")?;
    // Unreadable (syncing, damaged) counts as no vak: fail closed.
    Ok(storage.read_json(&rel).ok().flatten())
}

/// The role that may write: a session whose role holds now. A gast writes nothing, a bare
/// `docent` (no login vak) neither.
pub(super) fn writer(storage: &Storage, session: Option<&Session>) -> Result<Role> {
    let session = session.ok_or_else(|| forbidden("Niet ingelogd."))?;
    if matches!(session.role, Role::Gast(_)) {
        return Err(Error::GuestReadOnly);
    }
    match effective_role(storage, session)? {
        None => Err(forbidden("Deze gebruiker is gedeactiveerd.")),
        Some(Role::Gast(_)) => Err(Error::GuestReadOnly),
        Some(Role::Docent(None)) => Err(forbidden(
            "Log opnieuw in en kies je vak: deze inlog kent je vak niet.",
        )),
        Some(role) => Ok(role),
    }
}

/// The vak of a docent or bestuur role (`writer` never returns a bare docent or a gast).
fn role_vak(role: &Role) -> Option<&str> {
    match role {
        Role::Docent(Some(v)) | Role::Bestuur(v) => Some(v),
        _ => None,
    }
}

fn subject(v: &Value) -> Option<&str> {
    v.get("subject").and_then(Value::as_str)
}

/// The writes of the kinds without a rule of their own before step 55a.3 (rights.md
/// "Changing"). `new` = `None` is a delete.
pub(super) fn check_other_write(
    storage: &Storage,
    session: Option<&Session>,
    rel: &RelPath,
    kind: &Kind,
    new: Option<&Value>,
) -> Result<()> {
    if matches!(kind, Kind::Config | Kind::Other) {
        return Err(forbidden("Dit bestand wijzigt Maatwerk alleen zelf."));
    }
    let role = writer(storage, session)?;
    if *kind == Kind::School {
        return check_school_write(storage, rel, &role, new);
    }
    if role == Role::Beheer {
        return Ok(());
    }
    let user_id = session.map(|s| s.user_id.as_str()).unwrap_or_default();
    let vak = role_vak(&role).unwrap_or_default();
    match kind {
        Kind::Photo(stem) if stem == user_id => Ok(()),
        Kind::Photo(_) => Err(forbidden(
            "Je mag alleen je eigen foto wijzigen; het logo, het watermerk en de foto's van \
             anderen wijzigt de beheerder.",
        )),
        Kind::Students | Kind::Settings => Err(forbidden("Alleen de beheerder mag dit wijzigen.")),
        Kind::Group => check_group_write(storage, rel, &role, new),
        Kind::Exam | Kind::Rubric => {
            let old = storage.read_json(rel)?;
            let fits = |v: &Value| subject(v).is_some_and(|s| s.eq_ignore_ascii_case(vak));
            if old.as_ref().is_none_or(fits) && new.is_none_or(fits) {
                Ok(())
            } else if matches!(kind, Kind::Exam) {
                Err(forbidden(
                    "Deze toets hoort bij een ander vak: je wijzigt alleen toetsen van je eigen vak.",
                ))
            } else {
                Err(forbidden(
                    "Deze rubric hoort bij een ander vak: je wijzigt alleen rubrics van je eigen vak.",
                ))
            }
        }
        Kind::Observatie => check_observatie_write(storage, rel, vak, new),
        _ => Err(forbidden("Dit mag je met je inlog niet wijzigen.")),
    }
}

/// `school.json` is the admin's; the bestuur of a sectie changes the combinations of that sectie
/// and accepts them (M3 decision 57), how a question with several onderwerpen counts (M5
/// decision 51) and which taxonomie comes first (M6 decision 86), once the school has the vakken of 1.3. Nobody writes vakken
/// or secties with a problem that was not there yet, such as two vakken a student can take
/// together in one combination (M3 decision 61), or takes the vakken away: the school would read
/// as one of 1.2.
fn check_school_write(
    storage: &Storage,
    rel: &RelPath,
    role: &Role,
    new: Option<&Value>,
) -> Result<()> {
    use crate::vakken::model::{MAX_OWN_KEY, has_vakken, problems};
    const BESTUUR_FIELDS: [&str; 4] = [
        "combinaties",
        "combinatiesBevestigd",
        "onderwerpTelling",
        "taxonomie",
    ];

    let old = storage.read_json(rel)?;
    if *role != Role::Beheer {
        let rest = |v: &Value, sectie: &str| {
            let mut v = v.clone();
            if let Some(o) = v.as_object_mut() {
                o.remove("_meta");
            }
            if let Some(s) = v
                .get_mut("secties")
                .and_then(|s| s.get_mut(sectie))
                .and_then(Value::as_object_mut)
            {
                s.retain(|k, _| !BESTUUR_FIELDS.contains(&k.as_str()));
            }
            v
        };
        let allowed = match (role, &old, new) {
            (Role::Bestuur(sectie), Some(old), Some(new)) => {
                has_vakken(old) && rest(old, sectie) == rest(new, sectie)
            }
            _ => false,
        };
        if !allowed {
            return Err(forbidden(
                "Alleen de beheerder mag dit wijzigen; de sectievoorzitter of -secretaris wijzigt \
                 alleen de combinaties, de onderwerptelling en de taxonomie van de eigen sectie.",
            ));
        }
    }
    if old.as_ref().is_some_and(has_vakken) && !new.is_some_and(has_vakken) {
        return Err(Error::InvalidArgument {
            message: "school.json heeft geen vakken meer".into(),
        });
    }
    let problems = |school: &Value| {
        let mut out = problems(school);
        out.extend(crate::vakken::model::instelling_problems(school));
        out
    };
    let known = old.as_ref().map(problems).unwrap_or_default();
    let too_long = |school: &Value| {
        let vakken = school.get("vakken").and_then(Value::as_object);
        let is_known = |key: &str| old.as_ref().is_some_and(|o| o["vakken"].get(key).is_some());
        vakken
            .into_iter()
            .flatten()
            .map(|(key, _)| key)
            .find(|key| key.len() > MAX_OWN_KEY && !is_known(key))
            .map(|key| format!("De code {key} is te lang: hoogstens {MAX_OWN_KEY} tekens."))
    };
    if let Some(message) = new.and_then(too_long) {
        return Err(Error::InvalidArgument { message });
    }
    match new
        .map(problems)
        .unwrap_or_default()
        .into_iter()
        .find(|p| !known.contains(p))
    {
        Some(message) => Err(Error::InvalidArgument { message }),
        None => Ok(()),
    }
}

/// Decision 219: a docent or bestuur of one of the observatie's vakken changes it and keeps the
/// own vak in `subjects`; a delete needs an observatie of the vak alone.
fn check_observatie_write(
    storage: &Storage,
    rel: &RelPath,
    vak: &str,
    new: Option<&Value>,
) -> Result<()> {
    let old = storage.read_json(rel)?;
    let subjects = |v: &Value| text_list(v.get("subjects"));
    let school = SchoolVakken::of(storage);
    if let Some(old) = &old
        && !school.owns(vak, &subjects(old))
    {
        return Err(forbidden(
            "Deze observatie hoort bij een ander vak: je wijzigt alleen observaties van je eigen \
             vak.",
        ));
    }
    match new {
        Some(new) if school.owns(vak, &subjects(new)) => Ok(()),
        Some(_) => Err(forbidden(
            "Een observatie moet bij je eigen vak blijven horen: kies dat vak bij Vakken.",
        )),
        None => {
            let alone = old.as_ref().is_none_or(|old| {
                subjects(old)
                    .iter()
                    .all(|s| school.owns(vak, std::slice::from_ref(s)))
            });
            if alone {
                Ok(())
            } else {
                Err(forbidden(
                    "Deze observatie hoort ook bij een andere sectie. Vraag de beheerder hem te \
                     verwijderen.",
                ))
            }
        }
    }
}

/// ADR-0006: the bestuur of the group's vak changes `student_ids` and `docenten` of an existing
/// group; creating, deleting and the other fields are the admin's. A docent changes no group.
fn check_group_write(
    storage: &Storage,
    rel: &RelPath,
    role: &Role,
    new: Option<&Value>,
) -> Result<()> {
    const BESTUUR_FIELDS: [&str; 3] = ["docenten", "student_ids", "_meta"];
    let refuse = || {
        Err(forbidden(
            "Alleen de beheerder maakt groepen en wijzigt hun gegevens; de sectievoorzitter of \
             -secretaris wijzigt de leerlingen en docenten van een groep van het vak.",
        ))
    };
    let Role::Bestuur(vak) = role else {
        return refuse();
    };
    let (Some(old), Some(new)) = (storage.read_json(rel)?, new) else {
        return refuse();
    };
    let rest = |v: &Value| -> Map<String, Value> {
        v.as_object()
            .map(|o| {
                o.iter()
                    .filter(|(k, _)| !BESTUUR_FIELDS.contains(&k.as_str()))
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect()
            })
            .unwrap_or_default()
    };
    let own = subject(&old).is_some_and(|s| s.eq_ignore_ascii_case(vak));
    if own && rest(&old) == rest(new) {
        Ok(())
    } else {
        refuse()
    }
}

#[cfg(test)]
mod tests;
