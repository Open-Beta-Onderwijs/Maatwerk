// SPDX-License-Identifier: AGPL-3.0-or-later

//! The commands of Instellingen › Eindtermen and Doorlopende leerlijn (M5.4), over
//! `maatwerk_core::eindtermen::wijzig`. The files themselves are read and written with the generic
//! commands. Results are core types, typed in the UI (`ui/src/domain/eindtermen.ts`).

use maatwerk_core::eindtermen::wijzig::{self, Actie, Vraag};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::State;

use crate::commands::{Res, access, blocking, require_login};
use crate::error::CommandError;
use crate::state::Shared;

fn out(v: impl Serialize) -> Res<Value> {
    serde_json::to_value(v).map_err(|e| CommandError::internal(e.to_string()))
}

/// Programmes and suggestions of a vak and schoolsoort: what the app ships, for any login. Typed
/// in the UI as `EindtermenCatalogus`.
#[tauri::command]
#[specta::specta]
pub async fn eindtermen_catalogus(
    state: State<'_, Shared>,
    vak: String,
    schoolsoort: String,
    schooljaar: String,
) -> Res<Value> {
    let vraag = Vraag {
        vak,
        schoolsoort,
        schooljaar,
    };
    blocking(state, move |c| {
        require_login(c)?;
        out(wijzig::catalogus(c.storage()?, &vraag)?)
    })
    .await
}

/// The list of a vak with its numbers and badges, for its sectie. Typed as `LijstStand`.
#[tauri::command]
#[specta::specta]
pub async fn eindtermen_lijst(
    state: State<'_, Shared>,
    vak: String,
    schoolsoort: String,
    schooljaar: String,
) -> Res<Value> {
    let vraag = Vraag {
        vak,
        schoolsoort,
        schooljaar,
    };
    blocking(state, move |c| {
        out(wijzig::lijst(c.storage()?, &access(c)?, &vraag)?)
    })
    .await
}

/// The leerlijn of a vak with its places, for its sectie; `programma` `None`: a vak without one.
/// Typed as `LeerlijnStand`.
#[tauri::command]
#[specta::specta]
pub async fn leerlijn_lijst(
    state: State<'_, Shared>,
    vak: String,
    schoolsoort: String,
    schooljaar: String,
    programma: Option<String>,
) -> Res<Value> {
    let vraag = Vraag {
        vak,
        schoolsoort,
        schooljaar,
    };
    blocking(state, move |c| {
        out(wijzig::leerlijn(
            c.storage()?,
            &access(c)?,
            &vraag,
            programma,
        )?)
    })
    .await
}

/// Where the items of a list are used, for its sectie. Typed as `EindtermenGebruik`.
#[tauri::command]
#[specta::specta]
pub async fn eindtermen_gebruik(
    state: State<'_, Shared>,
    vak: String,
    schoolsoort: String,
    schooljaar: String,
) -> Res<Value> {
    let vraag = Vraag {
        vak,
        schoolsoort,
        schooljaar,
    };
    blocking(state, move |c| {
        out(wijzig::gebruik_van(c.storage()?, &access(c)?, &vraag)?)
    })
    .await
}

/// The names of the toetsen and opdrachten that use one onderwerp, for the sectie of the list; of
/// what the login may not open only the number. Typed as `OnderwerpPlekken`.
#[tauri::command]
#[specta::specta]
pub async fn onderwerp_plekken(
    state: State<'_, Shared>,
    vak: String,
    schoolsoort: String,
    schooljaar: String,
    onderwerp: String,
) -> Res<Value> {
    let vraag = Vraag {
        vak,
        schoolsoort,
        schooljaar,
    };
    blocking(state, move |c| {
        out(wijzig::plekken_van(
            c.storage()?,
            &access(c)?,
            &vraag,
            &onderwerp,
        )?)
    })
    .await
}

/// Loads, copies, removes or splits (`actie` is an `EindtermenActie`): the bestuur of the sectie
/// and the admin. Typed as `EindtermenGewijzigd`.
#[tauri::command]
#[specta::specta]
pub async fn eindtermen_wijzig(
    state: State<'_, Shared>,
    vak: String,
    schoolsoort: String,
    schooljaar: String,
    actie: Value,
) -> Res<Value> {
    let vraag = Vraag {
        vak,
        schoolsoort,
        schooljaar,
    };
    blocking(state, move |c| {
        let actie: Actie =
            serde_json::from_value(actie).map_err(|e| maatwerk_core::Error::InvalidArgument {
                message: format!("actie: {e}"),
            })?;
        let (stand, verwijderd) = wijzig::wijzig(
            c.storage()?,
            c.auth.current().as_ref(),
            &vraag,
            &actie,
            std::time::SystemTime::now(),
        )?;
        out(json!({ "stand": stand, "verwijderd": verwijderd }))
    })
    .await
}

/// Only the names of what these opdrachten link, for any login that may open them: the list of
/// another sectie stays closed (M5 decision 50). Typed as `OpdrachtOnderwerpen[]`.
#[tauri::command]
#[specta::specta]
pub async fn onderwerp_namen(state: State<'_, Shared>, opdrachten: Vec<String>) -> Res<Value> {
    blocking(state, move |c| {
        out(wijzig::namen(c.storage()?, &access(c)?, &opdrachten)?)
    })
    .await
}
