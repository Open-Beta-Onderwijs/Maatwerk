// SPDX-License-Identifier: AGPL-3.0-or-later

//! PIN login (Step 7b): Argon2id hashes of each teacher's PIN and of the admin's single-use
//! recovery codes, stored in `gebruikers/<id>.json` as `pinHash` and `recoveryCodeHashes`. An
//! absent `pinHash` means "no PIN yet": that user sets one at the next login.
//!
//! The PIN guards the app on a shared PC, not the files: those are encrypted with the app's key
//! (ADR-0012), not with a PIN. [`Auth`] keeps who logged in on this machine, so the admin-only
//! operations (resetting a teacher's PIN) do not trust the UI, and a growing delay per wrong
//! attempt. The app keeps the wrong-attempt counts in a file on this PC ([`Auth::persistent`],
//! never the shared folder), so a restart does not reset them (review 1.0 m4, user 2026-12-13).

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use argon2::Argon2;
use argon2::password_hash::rand_core::{OsRng, RngCore};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::rights::{Access, Role, Session};
use crate::storage::{Expect, Storage, stamp_meta};

pub mod admins;

/// PIN length in digits for a new or changed PIN (decision 220: 5; a stored 4-digit PIN of
/// before 1.0 keeps working, the login does not check the length).
pub(crate) const PIN_MIN: usize = 5;
pub(crate) const PIN_MAX: usize = 8;
/// Recovery codes made at the admin's PIN setup.
pub(crate) const RECOVERY_CODES: usize = 10;
/// Characters of a recovery code: no `0/O`, `1/I/L` to misread.
const CODE_ALPHABET: &[u8] = b"23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LEN: usize = 8;
/// The longest wait after wrong attempts.
const MAX_DELAY: Duration = Duration::from_secs(60);

pub(crate) const PIN_FIELD: &str = "pinHash";
pub(crate) const RECOVERY_FIELD: &str = "recoveryCodeHashes";
/// Marks `pinHash` as a temporary PIN an admin set (M2.1, decisions 31-32): holds the same hash
/// ([`admins::has_temporary_pin`]).
pub(crate) const TEMP_PIN_FIELD: &str = "pinTemporary";

/// Test seam (review M2.1 m1): runs once in [`Auth::change_temporary_pin`] between the check of
/// the temporary PIN and the write, so a test can reset the PIN in that window.
#[cfg(test)]
type TempCheckHook = Box<dyn FnOnce(&Storage)>;
#[cfg(test)]
thread_local! {
    pub(crate) static AFTER_TEMP_CHECK: std::cell::RefCell<Option<TempCheckHook>> =
        const { std::cell::RefCell::new(None) };
}

fn invalid(message: &str) -> Error {
    Error::InvalidArgument {
        message: message.to_owned(),
    }
}

/// 5-8 digits, nothing else (a new PIN).
pub(crate) fn check_pin_format(pin: &str) -> Result<()> {
    if (PIN_MIN..=PIN_MAX).contains(&pin.len()) && pin.bytes().all(|b| b.is_ascii_digit()) {
        Ok(())
    } else {
        Err(invalid("Een pincode heeft 5 tot 8 cijfers."))
    }
}

/// Argon2id (default parameters) with a random salt, as a PHC string.
pub(crate) fn hash_secret(secret: &str) -> Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(secret.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| invalid(&format!("Pincode versleutelen mislukt: {e}")))
}

/// False also for a hash that does not parse.
pub(crate) fn verify_secret(secret: &str, phc: &str) -> bool {
    PasswordHash::new(phc).is_ok_and(|h| {
        Argon2::default()
            .verify_password(secret.as_bytes(), &h)
            .is_ok()
    })
}

/// Ten fresh codes, `ABCD-EFGH` (40 random bits each).
pub(crate) fn new_recovery_codes() -> Vec<String> {
    (0..RECOVERY_CODES)
        .map(|_| {
            let mut code = String::with_capacity(CODE_LEN + 1);
            for i in 0..CODE_LEN {
                if i == CODE_LEN / 2 {
                    code.push('-');
                }
                // Rejection sampling keeps every character equally likely.
                let c = loop {
                    let b = (OsRng.next_u32() & 0xff) as usize;
                    if b < 256 - 256 % CODE_ALPHABET.len() {
                        break CODE_ALPHABET[b % CODE_ALPHABET.len()];
                    }
                };
                code.push(c as char);
            }
            code
        })
        .collect()
}

/// What was typed, compared without dashes, spaces and case.
fn normalise_code(code: &str) -> String {
    code.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// `ABCDEFGH` -> `ABCD-EFGH`, the form that is hashed.
fn canonical_code(code: &str) -> String {
    let n = normalise_code(code);
    if n.len() == CODE_LEN {
        format!("{}-{}", &n[..CODE_LEN / 2], &n[CODE_LEN / 2..])
    } else {
        n
    }
}

/// The wait after `failures` wrong attempts in a row: none after the first, then 2, 4, 8 ...
/// seconds, at most a minute.
pub(crate) fn delay_after(failures: u32) -> Duration {
    if failures < 2 {
        Duration::ZERO
    } else {
        Duration::from_secs(1u64 << (failures - 1).min(6)).min(MAX_DELAY)
    }
}

/// Outcome of a PIN or recovery code check.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Check {
    Ok,
    /// Wrong; the next attempt is allowed after `retry_after`.
    Wrong {
        retry_after: Duration,
    },
    /// Too soon after a wrong attempt: not checked.
    Wait {
        retry_after: Duration,
    },
    /// The user has no PIN yet (sets one first).
    NoPin,
    /// Right, but a temporary PIN an admin set (M2.1, decision 31): not logged in; the user
    /// chooses a new PIN first ([`Auth::change_temporary_pin`]).
    MustChange,
}

/// A PIN that was set, with the user record as written. `recovery_codes` is set only when new
/// codes were made (admin's first PIN): shown once, never stored in plain text.
#[derive(Debug, Clone)]
pub struct PinSet {
    pub user: Value,
    pub recovery_codes: Option<Vec<String>>,
}

#[derive(Debug, Default, Clone, Copy)]
struct Failures {
    count: u32,
    last: Option<Instant>,
    /// Wall-clock time of `last`, for the file (an `Instant` does not outlive the process).
    at: Option<SystemTime>,
}

/// One key's wrong attempts as saved: the count and the last one in ms since the epoch.
#[derive(Debug, serde::Serialize, serde::Deserialize)]
struct SavedFailures {
    count: u32,
    #[serde(rename = "lastMs")]
    last_ms: u64,
}

/// Login state of this app instance.
#[derive(Debug, Default)]
pub struct Auth {
    failures: Mutex<HashMap<String, Failures>>,
    session: Mutex<Option<Session>>,
    /// Where the wrong-attempt counts are kept; `None`: in memory only (tests, the CLI).
    file: Option<PathBuf>,
}

/// The counts in `path`; empty when it is missing or unreadable. A last attempt in the future
/// of this clock (the clock was set back) counts as just now. One from before this PC started
/// may have no `Instant` (Windows, macOS): its delay is long over, so only the count stays.
fn load_failures(path: &std::path::Path) -> HashMap<String, Failures> {
    #[allow(
        clippy::disallowed_methods,
        reason = "local: the wrong-attempt counts on this PC"
    )]
    let saved: BTreeMap<String, SavedFailures> = std::fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let (now, wall) = (Instant::now(), SystemTime::now());
    saved
        .into_iter()
        .filter(|(_, f)| f.count > 0)
        .map(|(key, f)| {
            let at = UNIX_EPOCH + Duration::from_millis(f.last_ms);
            let ago = wall.duration_since(at).unwrap_or(Duration::ZERO);
            let failures = Failures {
                count: f.count,
                last: now.checked_sub(ago),
                at: Some(at),
            };
            (key, failures)
        })
        .collect()
}

/// Saves the counts; a failed save is logged (the delay then lasts until a restart only).
fn save_failures(path: &std::path::Path, failures: &HashMap<String, Failures>) {
    let saved: BTreeMap<&str, SavedFailures> = failures
        .iter()
        .map(|(key, f)| {
            let last_ms =
                f.at.and_then(|at| at.duration_since(UNIX_EPOCH).ok())
                    .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));
            let saved = SavedFailures {
                count: f.count,
                last_ms,
            };
            (key.as_str(), saved)
        })
        .collect();
    let written = serde_json::to_vec(&saved)
        .map_err(std::io::Error::other)
        .and_then(|bytes| {
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir)?;
            }
            crate::storage::atomic::write_atomic(path, &bytes)
        });
    if let Err(e) = written {
        tracing::warn!("auth: wrong-attempt counts not saved: {e}");
    }
}

pub(crate) fn user_path(user_id: &str) -> Result<RelPath> {
    let ok = !user_id.is_empty()
        && user_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if !ok {
        return Err(Error::InvalidPath {
            path: user_id.to_owned(),
            reason: "not a user id",
        });
    }
    RelPath::parse(&format!("gebruikers/{user_id}.json"))
}

fn read_user(storage: &Storage, user_id: &str) -> Result<Map<String, Value>> {
    let rel = user_path(user_id)?;
    match storage.read_json(&rel)? {
        Some(Value::Object(user)) => Ok(user),
        _ => Err(Error::NotFound {
            path: rel.to_string(),
        }),
    }
}

pub(crate) fn is_admin(user: &Map<String, Value>) -> bool {
    user.get("isAdmin") == Some(&Value::Bool(true))
}

pub(crate) fn is_active(user: &Map<String, Value>) -> bool {
    user.get("actief") != Some(&Value::Bool(false))
}

pub(crate) fn pin_hash(user: &Map<String, Value>) -> Option<&str> {
    user.get(PIN_FIELD)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
}

impl Auth {
    /// Wrong-attempt counts in memory only: a restart clears them (tests, the CLI).
    pub fn new() -> Auth {
        Auth::default()
    }

    /// Wrong-attempt counts kept in `file` (a JSON file in the app's data on this PC), so they
    /// survive a restart: starts from what the file holds.
    pub fn persistent(file: PathBuf) -> Auth {
        Auth {
            failures: Mutex::new(load_failures(&file)),
            file: Some(file),
            ..Auth::default()
        }
    }

    fn save(&self, failures: &HashMap<String, Failures>) {
        if let Some(file) = &self.file {
            save_failures(file, failures);
        }
    }

    /// The user logged in on this machine, if any.
    pub fn session(&self) -> Option<String> {
        self.current().map(|s| s.user_id)
    }

    /// The user logged in on this machine and the role they chose (step 35).
    pub fn current(&self) -> Option<Session> {
        self.session
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    pub fn logout(&self) {
        *self.session.lock().unwrap_or_else(|p| p.into_inner()) = None;
    }

    fn login(&self, storage: &Storage, user_id: &str, role: Role) {
        storage.set_guest(matches!(role, Role::Gast(_)));
        *self.session.lock().unwrap_or_else(|p| p.into_inner()) = Some(Session {
            user_id: user_id.to_owned(),
            role,
        });
    }

    /// Logs out and lifts a gast's read-only guard on `storage`.
    pub fn logout_from(&self, storage: Option<&Storage>) {
        self.logout();
        if let Some(storage) = storage {
            storage.set_guest(false);
        }
    }

    /// Step 36 (decision 81): the gast of `vak` logs in without a PIN when the admin switched
    /// it on (`secties.<vak>.gast`). From then on this app writes nothing to the data folder
    /// (presence excepted) until logout.
    pub fn login_gast(&self, storage: &Storage, vak: &str) -> Result<Session> {
        let role = Role::Gast(vak.to_owned());
        let id = crate::rights::gast_id(vak);
        if !crate::rights::role_allowed(storage, &id, &role)? {
            return Err(invalid("Dit vak heeft geen gastaccount (meer)."));
        }
        self.login(storage, &id, role);
        Ok(self.current().expect("just logged in"))
    }

    /// A PIN check of another user than the one logged in, throttled like a login and without
    /// logging in: "Kopieer naar…" (step 36) confirms the target teacher this way.
    pub(crate) fn confirm_pin(
        &self,
        storage: &Storage,
        user_id: &str,
        pin: &str,
        now: Instant,
    ) -> Result<Check> {
        self.check_pin(storage, user_id, pin, now)
    }

    /// The role a login without an explicit one gets: beheer for the admin, else docent.
    fn default_role(storage: &Storage, user_id: &str) -> Result<Role> {
        Ok(if is_admin(&read_user(storage, user_id)?) {
            Role::Beheer
        } else {
            Role::Docent(None)
        })
    }

    /// Refuses a role the user does not have (now) in `school.json` or the user file.
    fn require_role(storage: &Storage, user_id: &str, role: &Role) -> Result<()> {
        if crate::rights::role_allowed(storage, user_id, role)? {
            Ok(())
        } else {
            Err(invalid(match role {
                Role::Bestuur(_) => {
                    "Je bent geen sectievoorzitter of sectiesecretaris (meer) van dit vak."
                }
                Role::Beheer => "Alleen de beheerder mag dit.",
                Role::Docent(None) => "Deze gebruiker is gedeactiveerd.",
                Role::Docent(Some(_)) => {
                    "Deze gebruiker is gedeactiveerd of geeft dit vak niet (meer)."
                }
                Role::Gast(_) => "Een gast logt in zonder pincode.",
            }))
        }
    }

    /// Checks `secret` against what `check` finds, with the per-key delay. The lock is held
    /// throughout, so parallel attempts cannot skip the wait (review 7b m2); checks of other
    /// users wait for one Argon2 verification at most.
    fn throttled(&self, key: &str, now: Instant, check: impl FnOnce() -> bool) -> Check {
        let mut failures = self.failures.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(f) = failures.get(key)
            && let Some(last) = f.last
        {
            let until = last + delay_after(f.count);
            if until > now {
                return Check::Wait {
                    retry_after: until - now,
                };
            }
        }
        if check() {
            if failures.remove(key).is_some() {
                self.save(&failures);
            }
            return Check::Ok;
        }
        let f = failures.entry(key.to_owned()).or_default();
        f.count = f.count.saturating_add(1);
        f.last = Some(now);
        f.at = Some(SystemTime::now());
        let retry_after = delay_after(f.count);
        self.save(&failures);
        Check::Wrong { retry_after }
    }

    /// Login: checks the user's PIN; on success the user is logged in on this machine (as the
    /// admin for an admin, else as a teacher). A deactivated user cannot log in.
    pub fn verify_pin(
        &self,
        storage: &Storage,
        user_id: &str,
        pin: &str,
        now: Instant,
    ) -> Result<Check> {
        let role = Self::default_role(storage, user_id)?;
        self.verify_pin_as(storage, user_id, role, pin, now)
    }

    /// Login with the role chosen on the login screen (step 35); a role the user does not have
    /// is refused after a right PIN, so the role check does not tell anyone without the PIN.
    pub fn verify_pin_as(
        &self,
        storage: &Storage,
        user_id: &str,
        role: Role,
        pin: &str,
        now: Instant,
    ) -> Result<Check> {
        let result = self.check_pin(storage, user_id, pin, now)?;
        if result == Check::Ok {
            Self::require_role(storage, user_id, &role)?;
            self.login(storage, user_id, role);
            crate::rights::after_login(storage);
        }
        Ok(result)
    }

    /// The PIN check of a login, without logging in (also confirms a PIN change).
    fn check_pin(
        &self,
        storage: &Storage,
        user_id: &str,
        pin: &str,
        now: Instant,
    ) -> Result<Check> {
        Ok(self.check_pin_hash(storage, user_id, pin, now)?.0)
    }

    /// [`Self::check_pin`], with the stored hash it checked against (`None` without a PIN), so a
    /// later write can tell whether that PIN is still the one stored (review M2.1 m1).
    fn check_pin_hash(
        &self,
        storage: &Storage,
        user_id: &str,
        pin: &str,
        now: Instant,
    ) -> Result<(Check, Option<String>)> {
        let user = read_user(storage, user_id)?;
        if !is_active(&user) {
            return Err(invalid("Deze gebruiker is gedeactiveerd."));
        }
        let Some(hash) = pin_hash(&user) else {
            return Ok((Check::NoPin, None));
        };
        let check = self.throttled(&format!("pin:{user_id}"), now, || verify_secret(pin, hash));
        let check = if check == Check::Ok && admins::has_temporary_pin(&user) {
            Check::MustChange
        } else {
            check
        };
        Ok((check, Some(hash.to_owned())))
    }

    /// First login (or after a reset): sets the PIN of a user who has none and logs them in.
    /// The admin also gets fresh recovery codes. Refused when a PIN exists by then (someone set
    /// it on another PC meanwhile).
    pub fn set_first_pin(
        &self,
        storage: &Storage,
        user_id: &str,
        pin: &str,
        at: SystemTime,
    ) -> Result<PinSet> {
        let role = Self::default_role(storage, user_id)?;
        self.set_first_pin_as(storage, user_id, role, pin, at)
    }

    /// [`Self::set_first_pin`] with the role chosen on the login screen.
    pub fn set_first_pin_as(
        &self,
        storage: &Storage,
        user_id: &str,
        role: Role,
        pin: &str,
        at: SystemTime,
    ) -> Result<PinSet> {
        check_pin_format(pin)?;
        Self::require_role(storage, user_id, &role)?;
        let user = read_user(storage, user_id)?;
        if !is_active(&user) {
            return Err(invalid("Deze gebruiker is gedeactiveerd."));
        }
        let pin_hash_new = hash_secret(pin)?;
        let codes = is_admin(&user).then(new_recovery_codes);
        let code_hashes = match &codes {
            Some(codes) => Some(
                codes
                    .iter()
                    .map(|c| hash_secret(c))
                    .collect::<Result<Vec<_>>>()?,
            ),
            None => None,
        };
        let written = self.write_user(storage, user_id, at, |user| {
            if pin_hash(user).is_some() {
                // Set on another PC meanwhile: the UI asks for that PIN on `conflict` (m52).
                return Err(Error::Conflict {
                    path: user_path(user_id)?.to_string(),
                    updated_by: user
                        .get("_meta")
                        .and_then(|m| m.get("updatedBy"))
                        .and_then(Value::as_str)
                        .map(str::to_owned),
                });
            }
            user.insert(PIN_FIELD.into(), Value::String(pin_hash_new.clone()));
            if let Some(hashes) = &code_hashes {
                user.insert(RECOVERY_FIELD.into(), Value::from(hashes.clone()));
            }
            Ok(())
        })?;
        self.login(storage, user_id, role);
        crate::rights::after_login(storage);
        Ok(PinSet {
            user: written,
            recovery_codes: codes,
        })
    }

    /// The logged-in user changes their own PIN, confirming the current one (throttled like a
    /// login).
    pub fn change_pin(
        &self,
        storage: &Storage,
        current: &str,
        new_pin: &str,
        now: Instant,
        at: SystemTime,
    ) -> Result<(Check, Option<Value>)> {
        check_pin_format(new_pin)?;
        let user_id = self.session().ok_or_else(|| invalid("Niet ingelogd."))?;
        let check = self.check_pin(storage, &user_id, current, now)?;
        if check != Check::Ok {
            return Ok((check, None));
        }
        let hash = hash_secret(new_pin)?;
        let written = self.write_user(storage, &user_id, at, |user| {
            user.insert(PIN_FIELD.into(), Value::String(hash.clone()));
            Ok(())
        })?;
        Ok((Check::Ok, Some(written)))
    }

    /// The logged-in admin's id, or `forbidden` for anyone else: the one admin rule,
    /// [`Access::require_admin`] (review 1.0 m12).
    pub fn require_admin(&self, storage: &Storage) -> Result<String> {
        let session = self.current();
        Access::of(storage, session.as_ref())?.require_admin()?;
        Ok(session.map(|s| s.user_id).unwrap_or_default())
    }

    /// Admin only: removes a teacher's PIN; they set a new one at their next login. Another
    /// admin's PIN becomes the `temporary` one the admin types (M2.1, decision 32), which that
    /// admin changes at the next login; their recovery codes stay until then.
    pub fn reset_pin(
        &self,
        storage: &Storage,
        target: &str,
        temporary: Option<&str>,
        at: SystemTime,
    ) -> Result<Value> {
        let admin = self.require_admin(storage)?;
        if admin == target {
            return Err(invalid("Wijzig je eigen pincode via je profiel."));
        }
        let target_is_admin = is_admin(&read_user(storage, target)?);
        let hash = match (target_is_admin, temporary) {
            (true, Some(pin)) => {
                check_pin_format(pin)?;
                Some(hash_secret(pin)?)
            }
            (true, None) => {
                return Err(invalid(
                    "Geef een tijdelijke pincode: een beheerder kiest daarna zelf een nieuwe.",
                ));
            }
            (false, Some(_)) => {
                return Err(invalid(
                    "Alleen een beheerder krijgt een tijdelijke pincode; een docent kiest zelf \
                     een nieuwe bij de volgende keer inloggen.",
                ));
            }
            (false, None) => None,
        };
        self.write_user(storage, target, at, |user| {
            match &hash {
                // `isAdmin` cannot change in between (`rights::check_user_write`).
                Some(hash) => admins::set_temporary(user, hash),
                None => {
                    user.remove(PIN_FIELD);
                    user.remove(TEMP_PIN_FIELD);
                }
            }
            Ok(())
        })
    }

    /// The first login with a temporary PIN (M2.1, decision 31): checks it like a login, sets
    /// `new_pin` (not the temporary one), makes fresh recovery codes for an admin and logs in
    /// with `role` (none: [`Self::default_role`]). Anything but [`Check::MustChange`] from the check is returned as it is.
    #[allow(
        clippy::too_many_arguments,
        reason = "the login's inputs, as set_first_pin_as"
    )]
    pub fn change_temporary_pin(
        &self,
        storage: &Storage,
        user_id: &str,
        role: Option<Role>,
        temporary: &str,
        new_pin: &str,
        now: Instant,
        at: SystemTime,
    ) -> Result<(Check, Option<PinSet>)> {
        check_pin_format(new_pin)?;
        let (check, checked) = self.check_pin_hash(storage, user_id, temporary, now)?;
        match check {
            Check::MustChange => {}
            Check::Ok => {
                return Err(invalid(
                    "Deze pincode is niet tijdelijk (meer): log er gewoon mee in.",
                ));
            }
            other => return Ok((other, None)),
        }
        if new_pin == temporary {
            return Err(invalid("Kies een nieuwe pincode, niet de tijdelijke."));
        }
        let role = match role {
            Some(role) => role,
            None => Self::default_role(storage, user_id)?,
        };
        Self::require_role(storage, user_id, &role)?;
        #[cfg(test)]
        AFTER_TEMP_CHECK.with(|hook| hook.borrow_mut().take().map(|f| f(storage)));
        // `checked` is the hash the temporary PIN was verified against, not a fresh read: a
        // reset in between must refuse the change below.
        let user = read_user(storage, user_id)?;
        let pin = hash_secret(new_pin)?;
        let codes = is_admin(&user).then(new_recovery_codes);
        let code_hashes = codes
            .as_ref()
            .map(|codes| {
                codes
                    .iter()
                    .map(|c| hash_secret(c))
                    .collect::<Result<Vec<_>>>()
            })
            .transpose()?;
        let written = self.write_user(storage, user_id, at, |user| {
            // Reset again or changed on another PC meanwhile: the PIN checked is gone.
            if pin_hash(user).map(str::to_owned) != checked || !admins::has_temporary_pin(user) {
                return Err(invalid(
                    "De tijdelijke pincode is intussen gewijzigd. Vraag een beheerder om een \
                     nieuwe.",
                ));
            }
            user.insert(PIN_FIELD.into(), Value::String(pin.clone()));
            user.remove(TEMP_PIN_FIELD);
            if let Some(hashes) = &code_hashes {
                user.insert(RECOVERY_FIELD.into(), Value::from(hashes.clone()));
            }
            Ok(())
        })?;
        self.login(storage, user_id, role);
        crate::rights::after_login(storage);
        Ok((
            Check::Ok,
            Some(PinSet {
                user: written,
                recovery_codes: codes,
            }),
        ))
    }

    /// Admin only (M2.1, decision 30): a new admin-only account with every vak, as the seeded
    /// one, and the `temporary` PIN the admin types (decision 31). Returns the record written.
    pub fn create_admin(
        &self,
        storage: &Storage,
        new: &NewAdmin,
        temporary: &str,
        at: SystemTime,
    ) -> Result<Value> {
        let by = self.require_admin(storage)?;
        check_pin_format(temporary)?;
        let new = new.checked()?;
        let hash = hash_secret(temporary)?;
        let ms = at
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));
        // `gebr-<ms>` as Gebruiker toevoegen; a taken one (the same ms) moves on.
        for step in 0..100u64 {
            let id = format!("gebr-{}", ms.saturating_add(step));
            let mut user = Map::new();
            user.insert("id".into(), Value::String(id.clone()));
            user.insert("voornaam".into(), Value::String(new.voornaam.clone()));
            user.insert(
                "tussenvoegsel".into(),
                Value::String(new.tussenvoegsel.clone()),
            );
            user.insert("achternaam".into(), Value::String(new.achternaam.clone()));
            user.insert("afkorting".into(), Value::String(new.afkorting.clone()));
            user.insert(
                "vakken".into(),
                Value::from(crate::storage::SUBJECTS.to_vec()),
            );
            user.insert("kleur".into(), Value::String(new.kleur.clone()));
            user.insert("foto".into(), Value::Null);
            user.insert("isAdmin".into(), Value::Bool(true));
            user.insert("actief".into(), Value::Bool(true));
            admins::set_temporary(&mut user, &hash);
            let user = stamp_meta(user, None, Some(&by), at);
            match storage.write_json(&user_path(&id)?, &user, Expect::Missing) {
                Ok(_) => return Ok(user),
                Err(Error::Conflict { .. }) => continue,
                Err(e) => return Err(e),
            }
        }
        Err(invalid(
            "Geen vrije gebruikerscode gevonden. Probeer het opnieuw.",
        ))
    }

    /// "Pincode vergeten": the admin logs in with an unused recovery code (which is used up)
    /// and sets a new PIN at once. The other codes stay valid.
    pub fn recover(
        &self,
        storage: &Storage,
        user_id: &str,
        code: &str,
        new_pin: &str,
        now: Instant,
        at: SystemTime,
    ) -> Result<(Check, Option<Value>)> {
        check_pin_format(new_pin)?;
        let user = read_user(storage, user_id)?;
        if !is_admin(&user) {
            return Err(invalid("Alleen de beheerder heeft herstelcodes."));
        }
        if !is_active(&user) {
            return Err(invalid("Deze gebruiker is gedeactiveerd."));
        }
        let hashes: Vec<String> = user
            .get(RECOVERY_FIELD)
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(str::to_owned)
                    .collect()
            })
            .unwrap_or_default();
        let code = canonical_code(code);
        let mut used = None;
        let check = self.throttled(&format!("recover:{user_id}"), now, || {
            used = hashes.iter().find(|h| verify_secret(&code, h)).cloned();
            used.is_some()
        });
        let Some(used) = used else {
            return Ok((check, None));
        };
        let pin = hash_secret(new_pin)?;
        let written = self.write_user(storage, user_id, at, |user| {
            let codes = user.get_mut(RECOVERY_FIELD).and_then(Value::as_array_mut);
            let Some(codes) = codes.filter(|c| c.iter().any(|h| h.as_str() == Some(&used))) else {
                // Used up on another PC in the meantime.
                return Err(invalid("Deze herstelcode is al gebruikt."));
            };
            codes.retain(|h| h.as_str() != Some(&used));
            user.insert(PIN_FIELD.into(), Value::String(pin.clone()));
            Ok(())
        })?;
        self.login(storage, user_id, Role::Beheer);
        crate::rights::after_login(storage);
        Ok((Check::Ok, Some(written)))
    }

    /// Admin only, confirming the PIN: replaces all recovery codes with ten new ones.
    pub fn renew_recovery_codes(
        &self,
        storage: &Storage,
        pin: &str,
        now: Instant,
        at: SystemTime,
    ) -> Result<(Check, Option<PinSet>)> {
        let admin = self.require_admin(storage)?;
        let check = self.check_pin(storage, &admin, pin, now)?;
        if check != Check::Ok {
            return Ok((check, None));
        }
        let codes = new_recovery_codes();
        let hashes = codes
            .iter()
            .map(|c| hash_secret(c))
            .collect::<Result<Vec<_>>>()?;
        let written = self.write_user(storage, &admin, at, |user| {
            user.insert(RECOVERY_FIELD.into(), Value::from(hashes.clone()));
            Ok(())
        })?;
        Ok((
            Check::Ok,
            Some(PinSet {
                user: written,
                recovery_codes: Some(codes),
            }),
        ))
    }

    /// Read-modify-write of a user file with a new `_meta` (rev + 1, `updatedBy` = the user
    /// logged in, else the user itself).
    fn write_user(
        &self,
        storage: &Storage,
        user_id: &str,
        at: SystemTime,
        mut change: impl FnMut(&mut Map<String, Value>) -> Result<()>,
    ) -> Result<Value> {
        let rel = user_path(user_id)?;
        let by = self.session().unwrap_or_else(|| user_id.to_owned());
        storage.update(
            &rel,
            || Value::Null,
            |current, on_disk| {
                let Value::Object(mut user) = current else {
                    return Err(Error::NotFound {
                        path: rel.to_string(),
                    });
                };
                change(&mut user)?;
                Ok(stamp_meta(user, on_disk, Some(&by), at))
            },
        )
    }
}

/// The names, afkorting and kleur of a new admin (Beheer › Gebruikers, "Beheerder toevoegen").
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NewAdmin {
    pub voornaam: String,
    pub tussenvoegsel: String,
    pub achternaam: String,
    pub afkorting: String,
    pub kleur: String,
}

impl NewAdmin {
    /// Trimmed; a voornaam and an afkorting are required (the Gebruikers form's rules), the
    /// kleur is `#rrggbb`.
    fn checked(&self) -> Result<NewAdmin> {
        let t = |s: &str| s.trim().to_owned();
        let new = NewAdmin {
            voornaam: t(&self.voornaam),
            tussenvoegsel: t(&self.tussenvoegsel),
            achternaam: t(&self.achternaam),
            afkorting: t(&self.afkorting),
            kleur: t(&self.kleur),
        };
        if new.voornaam.is_empty() {
            return Err(invalid("Vul een voornaam in."));
        }
        if new.afkorting.is_empty() {
            return Err(invalid("Vul een afkorting in."));
        }
        let hex = new.kleur.strip_prefix('#').unwrap_or_default();
        if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(invalid("Kies een kleur."));
        }
        Ok(new)
    }
}

/// `maatwerk-cli admin reset-pin`: removes the PIN (also a temporary one) and the recovery codes
/// of every admin, or of admin `only`, so the next login sets a new PIN (and gets new codes).
/// Admin `only` is also made active again: the way back in when no admin can log in (decision
/// 36, M2.1 option A). A repair, so the admin guard (`admins::guard_write`) does not apply.
/// Returns the admin ids.
pub fn reset_admin_pins(
    storage: &Storage,
    only: Option<&str>,
    at: SystemTime,
) -> Result<Vec<String>> {
    crate::locks::unlocked(|| {
        let ids = match only {
            Some(id) => {
                if !is_admin(&read_user(storage, id)?) {
                    return Err(invalid(&format!("{id} is geen beheerder.")));
                }
                vec![id.to_owned()]
            }
            None => {
                let dir = RelPath::parse("gebruikers")?;
                storage
                    .read_all_json(&dir)?
                    .into_iter()
                    .filter_map(|user| match user {
                        Value::Object(u) if is_admin(&u) => {
                            u.get("id").and_then(Value::as_str).map(str::to_owned)
                        }
                        _ => None,
                    })
                    .collect()
            }
        };
        for id in &ids {
            let rel = user_path(id)?;
            storage.update(
                &rel,
                || Value::Null,
                |current, on_disk| {
                    let Value::Object(mut user) = current else {
                        return Err(Error::NotFound {
                            path: rel.to_string(),
                        });
                    };
                    user.remove(PIN_FIELD);
                    user.remove(RECOVERY_FIELD);
                    user.remove(TEMP_PIN_FIELD);
                    if only.is_some() {
                        user.insert("actief".into(), Value::Bool(true));
                    }
                    Ok(stamp_meta(user, on_disk, None, at))
                },
            )?;
        }
        Ok(ids)
    })
}

#[cfg(test)]
mod tests;
