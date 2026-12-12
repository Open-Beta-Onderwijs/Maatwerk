// SPDX-License-Identifier: AGPL-3.0-or-later

//! Reading and writing threads: every operation checks the session against decision 100 first
//! ([`super::may_read`]). Only the author edits or deletes a message; a Gast never writes.

use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::access::{Lookup, ThreadTarget, may_read};
use super::ids::{ThreadId, new_message_id};
use super::seen::{GRACE, Seen, iso_ms};
use super::{MAX_TEXT_CHARS, Message, READ_FIELD, TAG_MARK, Tag, TagKind};
use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::rights::Session;
use crate::storage::{Expect, Storage, iso_utc, stamp_meta};

/// The longest tag label, in characters.
const MAX_LABEL_CHARS: usize = 200;

/// A new or edited message from the composer.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageInput {
    pub text: String,
    #[serde(default)]
    pub tags: Vec<Tag>,
    /// Reageer: the message replied to (ignored by an edit).
    #[serde(default)]
    pub quote_of: Option<String>,
}

/// A thread as the panel shows it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadView {
    pub thread: String,
    pub title: String,
    pub vak: String,
    pub po: bool,
    /// Oldest first.
    pub messages: Vec<Message>,
    /// When the user last opened the thread (`None`: never).
    pub last_read: Option<String>,
    /// Messages by others since `last_read` (decision 102), or shortly before it and not
    /// shown on this PC yet (the grace window, review 48 m3).
    pub unread: usize,
    /// The ids of those messages (the "Nieuw" divider).
    pub unread_ids: Vec<String>,
    /// The linked teachers (the eye line, the `@` list).
    pub linked: Vec<String>,
}

/// One row of the message menu (decision 120).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadSummary {
    pub thread: String,
    pub title: String,
    pub vak: String,
    pub po: bool,
    /// The newest message's time.
    pub newest_at: String,
    /// The author of the newest message that is not deleted.
    pub preview_author: Option<String>,
    /// Its text with the tags written out; students as "&leerling" (decision 120: the screen
    /// may be on the digibord).
    pub preview: Option<String>,
    pub unread: usize,
    /// Unread messages that tag the user (the card's "@").
    pub tagged: usize,
    /// Someone else tagged the user in this thread, read or not ("Getagd", "@ jij"; user
    /// 2026-12-08, review 48 m6).
    pub tagged_ever: bool,
    /// The exam badge (design 4): the attempt's `volgnummer`; `None` for an opdracht.
    pub code: Option<String>,
    /// The attempt's `type` (`pta`: SE); `None` for an opdracht.
    pub exam_type: Option<String>,
    pub diagnostic: bool,
}

fn invalid(message: impl Into<String>) -> Error {
    Error::InvalidArgument {
        message: message.into(),
    }
}

fn forbidden(message: impl Into<String>) -> Error {
    Error::Forbidden {
        message: message.into(),
    }
}

/// Every message of `thread`, oldest first. A file that does not parse is skipped (logged).
fn read_messages(storage: &Storage, thread: &ThreadId) -> Result<Vec<Message>> {
    let dir = thread.dir()?;
    let mut out = Vec::new();
    for (name, value) in storage.read_all_json_named(&dir)? {
        match serde_json::from_value::<Message>(value) {
            Ok(m) if name.strip_suffix(".json").unwrap_or(&name) == m.id => out.push(m),
            Ok(_) => warn_once(&format!("{dir}/{name}"), "has another id"),
            // Only the kind and place of the error: serde echoes the value, which can be a
            // student's text (review 48 n1).
            Err(e) => warn_once(
                &format!("{dir}/{name}"),
                &format!("{:?} at {}:{}", e.classify(), e.line(), e.column()),
            ),
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

/// Logs a skipped file once per run, not at every re-list (review 48 n1; conflict copies).
fn warn_once(path: &str, why: &str) {
    static WARNED: std::sync::Mutex<std::collections::BTreeSet<String>> =
        std::sync::Mutex::new(std::collections::BTreeSet::new());
    let first = WARNED
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .insert(path.to_owned());
    if first {
        tracing::warn!("berichten: {path} skipped: {why}");
    }
}

struct Loaded {
    target: ThreadTarget,
    messages: Vec<Message>,
}

/// The thread's target and messages, if the session may read it.
fn load(storage: &Storage, session: Option<&Session>, thread: &ThreadId) -> Result<Loaded> {
    let target = Lookup::new(storage).target(thread)?.ok_or_else(|| {
        invalid("De toets, opdracht of rubric van deze berichten bestaat niet meer.")
    })?;
    let messages = read_messages(storage, thread)?;
    if !may_read(storage, session, thread, &target, &messages)? {
        return Err(forbidden(
            "Je kunt de berichten van deze toets, opdracht of rubric niet lezen.",
        ));
    }
    Ok(Loaded { target, messages })
}

fn session_of(session: Option<&Session>) -> Result<&Session> {
    session.ok_or_else(|| forbidden("Niet ingelogd."))
}

fn read_state(storage: &Storage, user_id: &str) -> Map<String, Value> {
    let own = super::read_state_path(user_id)
        .ok()
        .and_then(|rel| storage.read_json(&rel).ok().flatten())
        .and_then(|state| state.get(READ_FIELD).and_then(Value::as_object).cloned());
    // Decision 212: before the normalise run moved it, the read state is in the user file; a
    // thread marked read since (in the own file) keeps the later time.
    let old = crate::auth::user_path(user_id)
        .ok()
        .and_then(|rel| storage.read_json(&rel).ok().flatten())
        .and_then(|user| {
            user.get(super::OLD_READ_FIELD)
                .and_then(Value::as_object)
                .cloned()
        });
    let mut state = old.unwrap_or_default();
    for (thread, time) in own.unwrap_or_default() {
        let later = match (state.get(&thread).and_then(Value::as_str), time.as_str()) {
            (Some(have), Some(new)) => new > have,
            _ => true,
        };
        if later {
            state.insert(thread, time);
        }
    }
    state
}

fn last_read_of(state: &Map<String, Value>, thread: &ThreadId) -> Option<String> {
    state
        .get(&thread.to_string())
        .and_then(Value::as_str)
        .map(str::to_owned)
}

/// By someone else, not deleted, and after `last_read`, or within [`GRACE`] before it and not
/// shown to the user on this PC yet (review 48 m3).
fn is_unread(m: &Message, user_id: &str, last_read: Option<&str>, seen: &Seen) -> bool {
    if m.deleted || m.author == user_id {
        return false;
    }
    let Some(t) = last_read else {
        return true;
    };
    if m.created_at.as_str() > t {
        return true;
    }
    let grace = i64::try_from(GRACE.as_millis()).unwrap_or(i64::MAX);
    match (iso_ms(&m.created_at), iso_ms(t)) {
        (Some(c), Some(r)) => r - c <= grace && !seen.contains(user_id, &m.id),
        _ => false,
    }
}

/// A thread for the panel.
pub fn read_thread(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    seen: &Seen,
) -> Result<ThreadView> {
    let user = session_of(session)?.user_id.clone();
    let Loaded { target, messages } = load(storage, session, thread)?;
    let last_read = last_read_of(&read_state(storage, &user), thread);
    let unread_ids: Vec<String> = messages
        .iter()
        .filter(|m| is_unread(m, &user, last_read.as_deref(), seen))
        .map(|m| m.id.clone())
        .collect();
    let unread = unread_ids.len();
    Ok(ThreadView {
        thread: thread.to_string(),
        title: target.title,
        vak: target.vak,
        po: target.po,
        messages,
        last_read,
        unread,
        unread_ids,
        linked: target.linked.into_iter().collect(),
    })
}

/// The tag kinds a thread takes (decision 121): no students and no questions in an opdracht; a
/// rubric thread takes colleagues and the rubric's categorieën only (step 51).
fn allowed(thread: &ThreadId, po: bool, kind: TagKind) -> bool {
    match (thread, kind) {
        (_, TagKind::Collega) => true,
        (ThreadId::Rubric { .. }, kind) => kind == TagKind::Categorie,
        (_, TagKind::Observatie) => true,
        (ThreadId::Opdracht { .. }, _) => false,
        (_, TagKind::Leerling) => true,
        (_, TagKind::Vraag) => !po,
        (_, TagKind::Categorie) => po,
    }
}

/// Checks the composer's text and tags; returns the cleaned tags.
fn checked(input: &MessageInput, thread: &ThreadId, po: bool) -> Result<(String, Vec<Tag>)> {
    let text = input.text.trim_end().to_owned();
    if text.chars().count() > MAX_TEXT_CHARS {
        return Err(invalid(format!(
            "Een bericht is hoogstens {MAX_TEXT_CHARS} tekens lang."
        )));
    }
    let marks = text.chars().filter(|&c| c == TAG_MARK).count();
    if marks != input.tags.len() {
        return Err(invalid(
            "De tags van het bericht kloppen niet met de tekst.",
        ));
    }
    if text.chars().all(|c| c.is_whitespace()) {
        return Err(invalid("Een leeg bericht wordt niet verstuurd."));
    }
    let mut tags = Vec::with_capacity(input.tags.len());
    for tag in &input.tags {
        if !allowed(thread, po, tag.kind) {
            return Err(invalid("Deze tag past niet bij deze berichten."));
        }
        let label = tag.label.trim();
        if tag.id.trim().is_empty()
            || label.is_empty()
            || label.chars().count() > MAX_LABEL_CHARS
            || tag.id.chars().any(char::is_control)
        {
            return Err(invalid("Een tag van het bericht is leeg of te lang."));
        }
        let vraag = tag.kind == TagKind::Vraag;
        tags.push(Tag {
            kind: tag.kind,
            id: tag.id.clone(),
            label: label.to_owned(),
            max_points: if vraag { tag.max_points } else { None },
            rtti: if vraag { tag.rtti.clone() } else { None },
        });
    }
    Ok((text, tags))
}

/// Posts a message; returns it. The first message raises `minAppVersion` (decision 125).
pub fn post_message(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    input: &MessageInput,
    now: SystemTime,
) -> Result<Message> {
    storage.refuse_guest()?;
    let user = session_of(session)?.user_id.clone();
    let Loaded { target, messages } = load(storage, session, thread)?;
    let (text, tags) = checked(input, thread, target.po)?;
    if let Some(q) = &input.quote_of
        && !messages.iter().any(|m| &m.id == q)
    {
        return Err(invalid("Het bericht waarop je reageert bestaat niet meer."));
    }
    crate::rubrics::ensure_min_app_version(storage, super::BERICHTEN_MIN_APP_VERSION)?;
    if let ThreadId::Rubric { .. } = thread {
        crate::rubrics::ensure_min_app_version(storage, super::RUBRIC_BERICHTEN_MIN_APP_VERSION)?;
    }
    let message = Message {
        id: new_message_id(now)?,
        author: user,
        created_at: iso_utc(now),
        text,
        tags,
        quote_of: input.quote_of.clone(),
        edited_at: None,
        deleted: false,
    };
    let rel = thread.message_path(&message.id)?;
    storage.write_json(&rel, &to_json(&message)?, Expect::Missing)?;
    Ok(message)
}

/// Rewrites the author's own message `message_id` with `change`.
fn change_own(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    message_id: &str,
    mut change: impl FnMut(&mut Message, &ThreadTarget) -> Result<()>,
) -> Result<Message> {
    storage.refuse_guest()?;
    let user = session_of(session)?.user_id.clone();
    let Loaded { target, .. } = load(storage, session, thread)?;
    let rel: RelPath = thread.message_path(message_id)?;
    let written = storage.update(
        &rel,
        || Value::Null,
        |_, on_disk| {
            let disk = on_disk.ok_or_else(|| invalid("Dit bericht bestaat niet meer."))?;
            let mut m = from_json(disk.clone())?;
            if m.author != user {
                return Err(forbidden("Alleen de schrijver mag dit bericht wijzigen."));
            }
            if m.deleted {
                return Err(invalid("Dit bericht is verwijderd."));
            }
            change(&mut m, &target)?;
            to_json(&m)
        },
    )?;
    from_json(written)
}

fn to_json(m: &Message) -> Result<Value> {
    serde_json::to_value(m).map_err(|e| invalid(format!("Bericht niet op te slaan: {e}")))
}

fn from_json(v: Value) -> Result<Message> {
    serde_json::from_value(v).map_err(|e| invalid(format!("Bericht niet te lezen: {e}")))
}

/// Bewerken: new text and tags, "(bewerkt <time>)"; no history (decision 101).
pub fn edit_message(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    message_id: &str,
    input: &MessageInput,
    now: SystemTime,
) -> Result<Message> {
    change_own(storage, session, thread, message_id, |m, target| {
        let (text, tags) = checked(input, thread, target.po)?;
        m.text = text;
        m.tags = tags;
        m.edited_at = Some(iso_utc(now));
        Ok(())
    })
}

/// Verwijderen: the message keeps its place, author and time; text and tags go.
pub fn delete_message(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    message_id: &str,
) -> Result<Message> {
    change_own(storage, session, thread, message_id, |m, _| {
        m.text.clear();
        m.tags.clear();
        m.deleted = true;
        Ok(())
    })
}

/// Marks `thread` read for the session's user: the later of `now` and the newest message (a
/// writer's clock ahead of ours must not leave its message unread). A Gast keeps no read state.
/// Returns the stored time.
pub fn mark_read(
    storage: &Storage,
    session: Option<&Session>,
    thread: &ThreadId,
    now: SystemTime,
    seen: &mut Seen,
) -> Result<Option<String>> {
    if storage.is_guest() {
        return Ok(None);
    }
    let user = session_of(session)?.user_id.clone();
    let uid = user.clone();
    let Loaded { messages, .. } = load(storage, session, thread)?;
    let mut at = iso_utc(now);
    if let Some(newest) = messages.iter().map(|m| &m.created_at).max()
        && *newest > at
    {
        at = newest.clone();
    }
    let key = thread.to_string();
    if storage
        .read_json(&crate::auth::user_path(&user)?)?
        .is_none()
    {
        return Err(invalid("Deze gebruiker bestaat niet meer."));
    }
    let rel = super::read_state_path(&user)?;
    storage.update(
        &rel,
        || Value::Object(Map::new()),
        |current, on_disk| {
            let Value::Object(mut obj) = current else {
                return Err(invalid("Het bestand met gelezen berichten is beschadigd."));
            };
            let before = Value::Object(obj.clone());
            let state = obj
                .entry(READ_FIELD)
                .or_insert_with(|| Value::Object(Map::new()));
            if !state.is_object() {
                *state = Value::Object(Map::new());
            }
            let state = state.as_object_mut().expect("just made an object");
            let newer = state
                .get(&key)
                .and_then(Value::as_str)
                .is_none_or(|old| old < at.as_str());
            if !newer {
                return Ok(Value::Object(obj));
            }
            state.insert(key.clone(), Value::from(at.clone()));
            Ok(stamp_meta(obj, on_disk.map(|_| &before), Some(&uid), now))
        },
    )?;
    seen.add(&uid, messages.iter().map(|m| m.id.as_str()), now);
    Ok(Some(at))
}

/// The text of `m` with every tag written out by its trigger; students as "&leerling". A
/// colleague is named by `name` (their current full name, decision 165), else the saved label.
fn preview_of(m: &Message, name: &mut impl FnMut(&str) -> Option<String>) -> String {
    let mut tags = m.tags.iter();
    m.text
        .chars()
        .map(|c| {
            if c != TAG_MARK {
                return c.to_string();
            }
            match tags.next() {
                Some(t) if t.kind == TagKind::Leerling => "&leerling".to_owned(),
                Some(t) if t.kind == TagKind::Collega => {
                    format!("@{}", name(&t.id).unwrap_or_else(|| t.label.clone()))
                }
                Some(t) => format!("#{}", t.label),
                None => String::new(),
            }
        })
        .collect()
}

/// "Jan de Vries" from `gebruikers/<id>.json` (voornaam, tussenvoegsel, achternaam), as the UI's
/// `fullName`; None for an unreadable or nameless file.
fn user_full_name(storage: &Storage, id: &str) -> Option<String> {
    let rel = RelPath::parse(&format!("gebruikers/{id}.json")).ok()?;
    let user = storage.read_json(&rel).ok().flatten()?;
    let name = ["voornaam", "tussenvoegsel", "achternaam"]
        .iter()
        .filter_map(|k| user.get(*k).and_then(Value::as_str))
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    (!name.is_empty()).then_some(name)
}

/// Every thread the session reads that has a message, newest first (the message menu). Threads
/// whose exam or opdracht is gone are left out; their files stay. A Gast gets none.
pub fn list_threads(
    storage: &Storage,
    session: Option<&Session>,
    seen: &Seen,
) -> Result<Vec<ThreadSummary>> {
    let Some(sess) = session else {
        return Ok(vec![]);
    };
    if storage.is_guest() {
        return Ok(vec![]);
    }
    let dir = RelPath::parse(super::DIR)?;
    // Each tagged colleague's name is read once per listing.
    let mut names: std::collections::HashMap<String, Option<String>> = Default::default();
    let mut name_of = |id: &str| {
        names
            .entry(id.to_owned())
            .or_insert_with(|| user_full_name(storage, id))
            .clone()
    };
    let names = storage.list_dir(&dir, true)?;
    let state = read_state(storage, &sess.user_id);
    let mut lookup = Lookup::new(storage);
    let mut out = Vec::new();
    for name in names {
        let Ok(thread) = ThreadId::parse(&name) else {
            continue;
        };
        // An unreadable target (corrupt, changed outside Maatwerk) hides only its own thread
        // (review 48 M2); `read_thread` still reports the error for that one.
        let target = match lookup.target(&thread) {
            Ok(Some(target)) => target,
            Ok(None) => continue,
            Err(e) => {
                tracing::warn!("berichten: target of {thread} unreadable, skipped: {e}");
                continue;
            }
        };
        let messages = read_messages(storage, &thread)?;
        let Some(newest) = messages.last() else {
            continue;
        };
        if !may_read(storage, session, &thread, &target, &messages)? {
            continue;
        }
        let last_read = last_read_of(&state, &thread);
        let unread: Vec<&Message> = messages
            .iter()
            .filter(|m| is_unread(m, &sess.user_id, last_read.as_deref(), seen))
            .collect();
        let shown = messages.iter().rev().find(|m| !m.deleted);
        out.push(ThreadSummary {
            thread: thread.to_string(),
            title: target.title,
            vak: target.vak,
            po: target.po,
            newest_at: newest.created_at.clone(),
            preview_author: shown.map(|m| m.author.clone()),
            preview: shown.map(|m| preview_of(m, &mut name_of)),
            tagged: unread.iter().filter(|m| m.tags_user(&sess.user_id)).count(),
            tagged_ever: messages
                .iter()
                .any(|m| m.author != sess.user_id && m.tags_user(&sess.user_id)),
            unread: unread.len(),
            code: target.badge.as_ref().map(|b| b.code.clone()),
            exam_type: target.badge.as_ref().map(|b| b.exam_type.clone()),
            diagnostic: target.badge.as_ref().is_some_and(|b| b.diagnostic),
        });
    }
    out.sort_by(|a, b| b.newest_at.cmp(&a.newest_at));
    Ok(out)
}
