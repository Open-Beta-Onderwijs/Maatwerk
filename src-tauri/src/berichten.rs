// SPDX-License-Identifier: AGPL-3.0-or-later

//! Tauri commands for berichten (F-38, step 48). Every call goes through
//! `maatwerk_core::berichten`, which decides who reads and writes a thread (decision 100); the
//! generic file commands refuse `berichten/`. The types mirror the core's (the core does not
//! depend on specta) and are converted through serde, so the JSON shape is the core's.

use std::time::SystemTime;

use maatwerk_core::berichten::{self as core, ThreadId};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use crate::commands::{Res, blocking};
use crate::error::CommandError;
use crate::state::Shared;

/// The kinds of tag (`@`, `#`, `&`; decisions 101, 121).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum TagKind {
    Collega,
    Vraag,
    Observatie,
    Categorie,
    Leerling,
}

/// A tag in a message and the label it showed when written.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub kind: TagKind,
    pub id: String,
    pub label: String,
    /// A `vraag` tag: max points when written (decision 124).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_points: Option<f64>,
    /// A `vraag` tag: RTTI when written (decision 124).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rtti: Option<String>,
    /// A `vraag` tag: the level in OBIT or Bloom when written (M6 decision 88).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub niveau: Option<String>,
}

/// One message (`berichten/<thread>/<id>.json`).
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub author: String,
    pub created_at: String,
    /// One U+FFFC per tag, in the order of `tags`.
    pub text: String,
    #[serde(default)]
    pub tags: Vec<Tag>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quote_of: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edited_at: Option<String>,
    #[serde(default)]
    pub deleted: bool,
}

/// A new or edited message from the composer.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MessageInput {
    pub text: String,
    #[serde(default)]
    pub tags: Vec<Tag>,
    #[serde(default)]
    pub quote_of: Option<String>,
}

/// A thread as the panel shows it.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ThreadView {
    pub thread: String,
    pub title: String,
    pub vak: String,
    pub po: bool,
    /// Oldest first.
    pub messages: Vec<Message>,
    pub last_read: Option<String>,
    pub unread: u32,
    /// Ids of the unread messages (the "Nieuw" divider; review 48 m3).
    pub unread_ids: Vec<String>,
    /// The linked teachers (the eye line, the `@` list).
    pub linked: Vec<String>,
}

/// One row of the message menu (decision 120).
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ThreadSummary {
    pub thread: String,
    pub title: String,
    pub vak: String,
    pub po: bool,
    pub newest_at: String,
    pub preview_author: Option<String>,
    /// Tags written out; students as "&leerling" (decision 120).
    pub preview: Option<String>,
    pub unread: u32,
    pub tagged: u32,
    /// Ever tagged by someone else ("Getagd", "@ jij"; review 48 m6).
    pub tagged_ever: bool,
    /// The exam badge (design 4): the original's `volgnummer`; `None` for an opdracht.
    pub code: Option<String>,
    /// The original's `type` (`pta`: SE).
    pub exam_type: Option<String>,
    pub diagnostic: bool,
}

/// A copy of the session's seen set: the lock is not held over a slow (OneDrive) disk walk, so
/// berichten commands do not wait for each other (review 1.0 n30).
fn seen_copy(c: &crate::state::Core) -> core::Seen {
    c.seen
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .clone()
}

/// The core value as its mirror (same serde shape).
fn mirror<T: Serialize, U: DeserializeOwned>(v: T) -> Res<U> {
    serde_json::to_value(v)
        .and_then(serde_json::from_value)
        .map_err(|e| CommandError::internal(format!("berichten shape: {e}")))
}

fn thread_id(raw: &str) -> Res<ThreadId> {
    Ok(ThreadId::parse(raw)?)
}

/// The threads the session may read, newest first (the message menu).
#[tauri::command]
#[specta::specta]
pub async fn berichten_threads(state: State<'_, Shared>) -> Res<Vec<ThreadSummary>> {
    blocking(state, |c| {
        let seen = seen_copy(c);
        mirror(core::list_threads(
            c.storage()?,
            c.auth.current().as_ref(),
            &seen,
        )?)
    })
    .await
}

/// One thread; error `forbidden` when the session may not read it, `invalid_argument` when its
/// exam or opdracht is gone.
#[tauri::command]
#[specta::specta]
pub async fn berichten_thread(state: State<'_, Shared>, thread: String) -> Res<ThreadView> {
    blocking(state, move |c| {
        let id = thread_id(&thread)?;
        let seen = seen_copy(c);
        mirror(core::read_thread(
            c.storage()?,
            c.auth.current().as_ref(),
            &id,
            &seen,
        )?)
    })
    .await
}

/// Posts a message; returns it.
#[tauri::command]
#[specta::specta]
pub async fn berichten_post(
    state: State<'_, Shared>,
    thread: String,
    input: MessageInput,
) -> Res<Message> {
    blocking(state, move |c| {
        let (id, input) = (thread_id(&thread)?, mirror(input)?);
        mirror(core::post_message(
            c.storage()?,
            c.auth.current().as_ref(),
            &id,
            &input,
            SystemTime::now(),
        )?)
    })
    .await
}

/// Bewerken (only the author).
#[tauri::command]
#[specta::specta]
pub async fn berichten_edit(
    state: State<'_, Shared>,
    thread: String,
    message_id: String,
    input: MessageInput,
) -> Res<Message> {
    blocking(state, move |c| {
        let (id, input) = (thread_id(&thread)?, mirror(input)?);
        mirror(core::edit_message(
            c.storage()?,
            c.auth.current().as_ref(),
            &id,
            &message_id,
            &input,
            SystemTime::now(),
        )?)
    })
    .await
}

/// Verwijderen (only the author): the message stays as "Bericht verwijderd".
#[tauri::command]
#[specta::specta]
pub async fn berichten_delete(
    state: State<'_, Shared>,
    thread: String,
    message_id: String,
) -> Res<Message> {
    blocking(state, move |c| {
        let id = thread_id(&thread)?;
        mirror(core::delete_message(
            c.storage()?,
            c.auth.current().as_ref(),
            &id,
            &message_id,
        )?)
    })
    .await
}

/// Marks the thread read; returns the stored time (`null` for a Gast).
#[tauri::command]
#[specta::specta]
pub async fn berichten_mark_read(state: State<'_, Shared>, thread: String) -> Res<Option<String>> {
    blocking(state, move |c| {
        let id = thread_id(&thread)?;
        Ok(core::mark_read(
            c.storage()?,
            c.auth.current().as_ref(),
            &id,
            SystemTime::now(),
            &c.seen,
        )?)
    })
    .await
}
