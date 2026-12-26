// SPDX-License-Identifier: AGPL-3.0-or-later

//! Accounts and snapshots (Step 7b): PIN login, recovery codes, the admin's PIN reset, and
//! restoring one file from a snapshot. Not reference methods. The logic is in
//! `maatwerk_core::auth` and `maatwerk_core::snapshots`; the login state lives in [`Core`].

use std::sync::Arc;
use std::time::{Instant, SystemTime};

use maatwerk_core::auth::Check;
use maatwerk_core::rights::Role;
use maatwerk_core::snapshots;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;
use tauri::{AppHandle, State, Window};
use tauri_plugin_dialog::DialogExt;

use crate::ai::AiState;
use crate::commands::{Res, blocking, rel, require_admin};
use crate::editor::Editors;
use crate::error::CommandError;
use crate::state::Shared;

/// What the backend holds for a session ends with it (review 1.0 m9): the live editor, running
/// AI turns and picked files. Run on a logout and on every login, so nothing of the previous
/// teacher is left for the next one, also when the UI skipped its own teardown.
fn end_session_state(slot: &Shared, editors: &Editors, ai: &AiState) {
    editors.close_all();
    ai.stop_all();
    if let Some(core) = slot.get() {
        core.picked().clear();
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PinOutcome {
    Ok,
    /// Wrong PIN or code; `retryAfterMs` says when the next try is allowed.
    Wrong,
    /// Too soon after a wrong try: not checked.
    Wait,
    /// The user has no PIN yet and sets one first.
    NoPin,
    /// A temporary PIN an admin set (M2.1): right, but not logged in; the user chooses a new
    /// PIN first (`change_temporary_pin`).
    MustChange,
}

/// Result of every PIN command.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PinCheck {
    pub outcome: PinOutcome,
    pub retry_after_ms: u32,
    /// The user record as written, when the command changed it, without the PIN fields
    /// (`hasPin` instead).
    pub user: Option<Value>,
    /// New recovery codes, shown once (the admin's first PIN, or renewed codes).
    pub recovery_codes: Option<Vec<String>>,
}

impl PinCheck {
    fn from(check: Check, user: Option<Value>) -> PinCheck {
        let (outcome, wait) = match check {
            Check::Ok => (PinOutcome::Ok, None),
            Check::Wrong { retry_after } => (PinOutcome::Wrong, Some(retry_after)),
            Check::Wait { retry_after } => (PinOutcome::Wait, Some(retry_after)),
            Check::NoPin => (PinOutcome::NoPin, None),
            Check::MustChange => (PinOutcome::MustChange, None),
        };
        PinCheck {
            outcome,
            retry_after_ms: wait.map_or(0, |d| d.as_millis().min(u128::from(u32::MAX)) as u32),
            // Without the PIN fields, as every read (step 55a.3, review M2).
            user: user.map(maatwerk_core::rights::public_user),
            recovery_codes: None,
        }
    }
}

/// Login with a PIN; on success the user is logged in on this PC with `role` (`docent`,
/// `bestuur:<vak>` or `beheer`, step 35), which must be theirs; none: beheer for the admin,
/// else docent.
#[tauri::command]
#[specta::specta]
pub async fn verify_pin(
    state: State<'_, Shared>,
    editors: State<'_, Editors>,
    ai: State<'_, Arc<AiState>>,
    user_id: String,
    pin: String,
    role: Option<String>,
) -> Res<PinCheck> {
    let slot = Shared::clone(state.inner());
    let check = blocking(state, move |c| {
        let now = Instant::now();
        let check = match role {
            Some(role) => {
                c.auth
                    .verify_pin_as(c.storage()?, &user_id, Role::parse(&role)?, &pin, now)?
            }
            None => c.auth.verify_pin(c.storage()?, &user_id, &pin, now)?,
        };
        Ok(PinCheck::from(check, None))
    })
    .await?;
    if check.outcome == PinOutcome::Ok {
        end_session_state(&slot, &editors, &ai);
    }
    Ok(check)
}

/// First login (or after a reset): sets the PIN of a user without one and logs them in.
#[tauri::command]
#[specta::specta]
pub async fn set_first_pin(
    state: State<'_, Shared>,
    editors: State<'_, Editors>,
    ai: State<'_, Arc<AiState>>,
    user_id: String,
    pin: String,
    role: Option<String>,
) -> Res<PinCheck> {
    let slot = Shared::clone(state.inner());
    let check = blocking(state, move |c| {
        let (storage, at) = (c.storage()?, SystemTime::now());
        let set = match role {
            Some(role) => {
                c.auth
                    .set_first_pin_as(storage, &user_id, Role::parse(&role)?, &pin, at)?
            }
            None => c.auth.set_first_pin(storage, &user_id, &pin, at)?,
        };
        Ok(PinCheck {
            recovery_codes: set.recovery_codes,
            ..PinCheck::from(Check::Ok, Some(set.user))
        })
    })
    .await?;
    end_session_state(&slot, &editors, &ai);
    Ok(check)
}

/// The logged-in user changes their PIN.
#[tauri::command]
#[specta::specta]
pub async fn change_pin(
    state: State<'_, Shared>,
    current_pin: String,
    new_pin: String,
) -> Res<PinCheck> {
    blocking(state, move |c| {
        let (check, user) = c.auth.change_pin(
            c.storage()?,
            &current_pin,
            &new_pin,
            Instant::now(),
            SystemTime::now(),
        )?;
        Ok(PinCheck::from(check, user))
    })
    .await
}

/// Admin only: removes a teacher's PIN, or gives another admin the `temporary_pin` (M2.1,
/// M2 decision 32). Returns the user record as written.
#[tauri::command]
#[specta::specta]
pub async fn reset_pin(
    state: State<'_, Shared>,
    user_id: String,
    temporary_pin: Option<String>,
) -> Res<Value> {
    blocking(state, move |c| {
        let user = c.auth.reset_pin(
            c.storage()?,
            &user_id,
            temporary_pin.as_deref(),
            SystemTime::now(),
        )?;
        Ok(maatwerk_core::rights::public_user(user))
    })
    .await
}

/// The temporary PIN an admin set (M2 decision 32): the user types it and a new PIN; on
/// success they are logged in with `role` (none: beheer for an admin, else docent), and an
/// admin gets fresh recovery codes.
#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn change_temporary_pin(
    state: State<'_, Shared>,
    editors: State<'_, Editors>,
    ai: State<'_, Arc<AiState>>,
    user_id: String,
    temporary_pin: String,
    new_pin: String,
    role: Option<String>,
) -> Res<PinCheck> {
    let slot = Shared::clone(state.inner());
    let check = blocking(state, move |c| {
        let storage = c.storage()?;
        let role = role.as_deref().map(Role::parse).transpose()?;
        let (check, set) = c.auth.change_temporary_pin(
            storage,
            &user_id,
            role,
            &temporary_pin,
            &new_pin,
            Instant::now(),
            SystemTime::now(),
        )?;
        Ok(match set {
            Some(set) => PinCheck {
                recovery_codes: set.recovery_codes,
                ..PinCheck::from(check, Some(set.user))
            },
            None => PinCheck::from(check, None),
        })
    })
    .await?;
    if check.outcome == PinOutcome::Ok {
        end_session_state(&slot, &editors, &ai);
    }
    Ok(check)
}

/// The names, afkorting and kleur of a new admin ("Beheerder toevoegen").
#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewAdminInput {
    pub voornaam: String,
    pub tussenvoegsel: String,
    pub achternaam: String,
    pub afkorting: String,
    pub kleur: String,
}

/// Admin only (M2 decision 30): a new admin with every vak and the `temporary_pin` the admin
/// typed. Returns the user record as written, without the PIN fields.
#[tauri::command]
#[specta::specta]
pub async fn create_admin(
    state: State<'_, Shared>,
    admin: NewAdminInput,
    temporary_pin: String,
) -> Res<Value> {
    blocking(state, move |c| {
        let new = maatwerk_core::auth::NewAdmin {
            voornaam: admin.voornaam,
            tussenvoegsel: admin.tussenvoegsel,
            achternaam: admin.achternaam,
            afkorting: admin.afkorting,
            kleur: admin.kleur,
        };
        let user = c
            .auth
            .create_admin(c.storage()?, &new, &temporary_pin, SystemTime::now())?;
        Ok(maatwerk_core::rights::public_user(user))
    })
    .await
}

/// "Pincode vergeten": the admin logs in with a recovery code and sets a new PIN.
#[tauri::command]
#[specta::specta]
pub async fn recover_with_code(
    state: State<'_, Shared>,
    editors: State<'_, Editors>,
    ai: State<'_, Arc<AiState>>,
    user_id: String,
    code: String,
    new_pin: String,
) -> Res<PinCheck> {
    let slot = Shared::clone(state.inner());
    let check = blocking(state, move |c| {
        let (check, user) = c.auth.recover(
            c.storage()?,
            &user_id,
            &code,
            &new_pin,
            Instant::now(),
            SystemTime::now(),
        )?;
        Ok(PinCheck::from(check, user))
    })
    .await?;
    if check.outcome == PinOutcome::Ok {
        end_session_state(&slot, &editors, &ai);
    }
    Ok(check)
}

/// Admin only, with the PIN: ten new recovery codes replace the old ones.
#[tauri::command]
#[specta::specta]
pub async fn renew_recovery_codes(state: State<'_, Shared>, pin: String) -> Res<PinCheck> {
    blocking(state, move |c| {
        let (check, set) =
            c.auth
                .renew_recovery_codes(c.storage()?, &pin, Instant::now(), SystemTime::now())?;
        Ok(match set {
            Some(set) => PinCheck {
                recovery_codes: set.recovery_codes,
                ..PinCheck::from(check, Some(set.user))
            },
            None => PinCheck::from(check, None),
        })
    })
    .await
}

/// Back to the login screen.
#[tauri::command]
#[specta::specta]
pub async fn logout(
    state: State<'_, Shared>,
    editors: State<'_, Editors>,
    ai: State<'_, Arc<AiState>>,
) -> Res<()> {
    end_session_state(state.inner(), &editors, &ai);
    blocking(state, |c| {
        c.auth.logout_from(c.storage().ok());
        Ok(())
    })
    .await
}

/// Step 36 (decision 81): the gast of `vak` logs in without a PIN; from then on this app writes
/// nothing to the data folder (presence excepted) until logout.
#[tauri::command]
#[specta::specta]
pub async fn login_gast(
    state: State<'_, Shared>,
    editors: State<'_, Editors>,
    ai: State<'_, Arc<AiState>>,
    vak: String,
) -> Res<()> {
    let slot = Shared::clone(state.inner());
    blocking(state, move |c| {
        c.auth.login_gast(c.storage()?, &vak)?;
        Ok(())
    })
    .await?;
    end_session_state(&slot, &editors, &ai);
    Ok(())
}

/// What "Kopieer naar…" did (step 36).
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CopiedTo {
    pub outcome: PinOutcome,
    pub retry_after_ms: u32,
    /// The new `opdracht.json` files (empty when the PIN failed).
    pub opdrachten: Vec<Value>,
    pub dropped_observaties: u32,
    /// The names of the onderwerpen that stayed behind.
    pub dropped_onderwerpen: Vec<String>,
}

/// "Kopieer naar…" (decision 82): a gast copies opdrachten `fromIds` to sectie `vak` as teacher
/// `teacherId`, who confirms with their PIN once. Two or more must be versions of one group and
/// become a new group (step 52). `picked` names the vakken of the copy, for a sectie with several
/// (step 50.0b); empty for any other sectie.
#[tauri::command]
#[specta::specta]
pub async fn copy_opdracht_to_sectie(
    state: State<'_, Shared>,
    from_ids: Vec<String>,
    vak: String,
    picked: Vec<String>,
    teacher_id: String,
    pin: String,
) -> Res<CopiedTo> {
    blocking(state, move |c| {
        let done = maatwerk_core::copy_to_sectie::copy_opdracht_to_sectie(
            c.storage()?,
            &c.auth,
            &from_ids,
            &vak,
            &picked,
            &teacher_id,
            &pin,
            Instant::now(),
            SystemTime::now(),
        )?;
        let check = PinCheck::from(done.check, None);
        Ok(CopiedTo {
            outcome: check.outcome,
            retry_after_ms: check.retry_after_ms,
            opdrachten: done.opdrachten,
            dropped_observaties: u32::try_from(done.dropped_observaties).unwrap_or(u32::MAX),
            dropped_onderwerpen: done.dropped_onderwerpen,
        })
    })
    .await
}

/// What a gast's rubric copy did (step 50c).
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RubricCopiedTo {
    pub outcome: PinOutcome,
    pub retry_after_ms: u32,
    /// The new rubric, when copied.
    pub rubric: Option<Value>,
    pub shared_observaties: u32,
    pub dropped_observaties: u32,
}

/// "Kopieer naar…" for a rubric (step 50c, decisions 139-140): a gast copies rubric `fromId` to
/// sectie `vak` as teacher `teacherId` (their PIN). `share`: the linked observaties also get the
/// vak (of a sectie with several: `picked`), else the copy drops the links.
#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn copy_rubric_to_sectie(
    state: State<'_, Shared>,
    from_id: String,
    vak: String,
    picked: Vec<String>,
    teacher_id: String,
    pin: String,
    share: bool,
) -> Res<RubricCopiedTo> {
    blocking(state, move |c| {
        let target = maatwerk_core::copy_to_sectie::Target {
            vak: &vak,
            picked: &picked,
            teacher_id: &teacher_id,
            pin: &pin,
        };
        let done = maatwerk_core::copy_to_sectie::copy_rubric_to_sectie(
            c.storage()?,
            &c.auth,
            &from_id,
            &target,
            share,
            Instant::now(),
            SystemTime::now(),
        )?;
        let check = PinCheck::from(done.check, None);
        let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        Ok(RubricCopiedTo {
            outcome: check.outcome,
            retry_after_ms: check.retry_after_ms,
            rubric: done.rubric,
            shared_observaties: count(done.shared_observaties),
            dropped_observaties: count(done.dropped_observaties),
        })
    })
    .await
}

/// What sharing an observatie did (step 50c).
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ObsSharedWith {
    pub outcome: PinOutcome,
    pub retry_after_ms: u32,
    /// The observatie as written, when shared.
    pub observatie: Option<Value>,
}

/// "Ook gebruiken in mijn vak…" (step 50c): a gast lets vak `vak` (of a sectie with several:
/// `picked`) use observatie `obsId`, written as teacher `teacherId` after their PIN.
#[tauri::command]
#[specta::specta]
pub async fn share_observatie_with_sectie(
    state: State<'_, Shared>,
    obs_id: String,
    vak: String,
    picked: Vec<String>,
    teacher_id: String,
    pin: String,
) -> Res<ObsSharedWith> {
    blocking(state, move |c| {
        let target = maatwerk_core::copy_to_sectie::Target {
            vak: &vak,
            picked: &picked,
            teacher_id: &teacher_id,
            pin: &pin,
        };
        let done = maatwerk_core::copy_to_sectie::share_observatie_with_sectie(
            c.storage()?,
            &c.auth,
            &obs_id,
            &target,
            Instant::now(),
            SystemTime::now(),
        )?;
        let check = PinCheck::from(done.check, None);
        Ok(ObsSharedWith {
            outcome: check.outcome,
            retry_after_ms: check.retry_after_ms,
            observatie: done.observatie,
        })
    })
    .await
}

/// "Opslaan als" for the recovery codes: a save dialog, then the text as a UTF-8 file. Returns
/// the path, `null` when cancelled.
#[tauri::command]
#[specta::specta]
pub async fn save_text_as(
    app: AppHandle,
    window: Window,
    default_name: String,
    content: String,
) -> Res<Option<String>> {
    // A `.csv` name (the CSV examples, "Scores exporteren naar CSV") gets the CSV filter.
    let (filter, ext) = if default_name.to_ascii_lowercase().ends_with(".csv") {
        ("CSV", "csv")
    } else {
        ("Tekst", "txt")
    };
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .set_title("Opslaan als")
            .set_file_name(&default_name)
            .add_filter(filter, &[ext])
            .set_parent(&window)
            .blocking_save_file();
        let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        std::fs::write(&path, content.as_bytes()).map_err(|e| {
            CommandError::from(maatwerk_core::Error::Io {
                path: path.display().to_string(),
                source: e,
            })
        })?;
        Ok(Some(path.display().to_string()))
    })
    .await
    .map_err(|e| CommandError::internal(format!("dialog task failed: {e}")))?
}

/// The printed copies of one school year in `rapporten/` (X-06). Sizes in whole kB, rounded up
/// (u32: specta types f64 as `number | null`, u64 as bigint).
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RapportenYear {
    pub schooljaar: String,
    pub files: u32,
    pub kb: u32,
}

/// What "Opruimen" deleted, and the copies it could not delete.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RapportenCleanup {
    pub files: u32,
    pub kb: u32,
    pub failed: Vec<String>,
}

fn saturate(n: u64) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// Bytes as whole kB, rounded up (a 1-byte copy is 1 kB, none is 0).
fn kb(bytes: u64) -> u32 {
    saturate(bytes.div_ceil(1024))
}

/// Beheer › Instellingen: the printed copies per school year, oldest first. Admin only.
#[tauri::command]
#[specta::specta]
pub async fn rapporten_usage(state: State<'_, Shared>) -> Res<Vec<RapportenYear>> {
    blocking(state, move |c| {
        let storage = c.storage()?;
        c.auth.require_admin(storage)?;
        Ok(maatwerk_core::rapporten::usage(storage)?
            .years
            .into_iter()
            .map(|y| RapportenYear {
                schooljaar: y.schooljaar,
                files: saturate(y.files),
                kb: kb(y.bytes),
            })
            .collect())
    })
    .await
}

/// "Opruimen" (decision 85): deletes the printed copies of the school years before `before`.
/// Admin only; refused for a gast and a read-only folder (`maatwerk_core::rapporten::cleanup`).
#[tauri::command]
#[specta::specta]
pub async fn rapporten_cleanup(state: State<'_, Shared>, before: String) -> Res<RapportenCleanup> {
    blocking(state, move |c| {
        let storage = c.storage()?;
        c.auth.require_admin(storage)?;
        let done = maatwerk_core::rapporten::cleanup(storage, &before)?;
        Ok(RapportenCleanup {
            files: saturate(done.files),
            kb: kb(done.bytes),
            failed: done.failed,
        })
    })
    .await
}

/// A snapshot and why it is kept (`dagelijks`, `wekelijks`, `maandelijks`; `null`: only as
/// the newest).
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotEntry {
    pub name: String,
    pub kind: Option<String>,
}

/// Snapshots in `snapshots/`, newest first (names: `YYYY-MM-DD HHmm.zip`), with the kind
/// `maatwerk_core::snapshots::kinds` gives under the current settings (review 26-28 m6).
#[tauri::command]
#[specta::specta]
pub async fn list_snapshots(state: State<'_, Shared>) -> Res<Vec<SnapshotEntry>> {
    blocking(state, move |c| {
        require_admin(c)?;
        let storage = c.storage()?;
        let all = snapshots::list(storage)?;
        let kinds = snapshots::kinds(&all, snapshots::Settings::read(storage));
        Ok(all
            .into_iter()
            .map(|s| SnapshotEntry {
                kind: kinds.get(&s.name).map(|k| {
                    match k {
                        snapshots::Kind::Dagelijks => "dagelijks",
                        snapshots::Kind::Wekelijks => "wekelijks",
                        snapshots::Kind::Maandelijks => "maandelijks",
                    }
                    .to_owned()
                }),
                name: s.name,
            })
            .collect())
    })
    .await
}

/// The newest snapshot with an intact copy of the JSON file; `null` if none has one.
#[tauri::command]
#[specta::specta]
pub async fn snapshot_for_file(state: State<'_, Shared>, rel_path: String) -> Res<Option<String>> {
    blocking(state, move |c| {
        require_admin(c)?;
        Ok(snapshots::find_intact_copy(c.storage()?, &rel(&rel_path)?)?.map(|s| s.name))
    })
    .await
}

/// "Herstellen uit snapshot": writes that snapshot's copy of the JSON file back. Admin only.
#[tauri::command]
#[specta::specta]
pub async fn restore_from_snapshot(
    state: State<'_, Shared>,
    rel_path: String,
    snapshot: String,
) -> Res<()> {
    blocking(state, move |c| {
        let storage = c.storage()?;
        let admin = c.auth.require_admin(storage)?;
        Ok(snapshots::restore_file(
            storage,
            &snapshot,
            &rel(&rel_path)?,
            Some(&admin),
            SystemTime::now(),
        )?)
    })
    .await
}
