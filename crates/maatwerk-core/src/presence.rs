// SPDX-License-Identifier: AGPL-3.0-or-later

//! Presence files `aanwezigheid/<userId>.json` (`users/` before format v3): who is online and
//! where (reference `main.js:398-436`, `presence:update`). Only this app writes the logged-in
//! teacher's file; on logout, a user switch or quit it is marked offline so colleagues see them
//! leave at once. Files of teachers who have not been seen for 30 days are removed at start (D20:
//! the reference never deleted one).
//!
//! The file is the teacher's own heartbeat, written every 15 s by the UI, so it is written
//! without CAS (no one else writes it). Write errors are logged, not returned, as in the
//! reference: a missed heartbeat must not disturb the teacher.

use std::sync::{Mutex, PoisonError};
use std::time::SystemTime;

use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::rights::{Role, Session};
use crate::storage::{Entry, Expect, PRESENCE_DIR, Storage, iso_utc};

/// What this app last wrote: the user and their state (`None` if the UI sent none).
#[derive(Default)]
pub struct Presence {
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    last: Option<(String, Option<Value>)>,
    /// Set on quit: a heartbeat still in flight must not mark the teacher online again (Tauri
    /// runs commands concurrently, review 4b m3).
    closed: bool,
}

impl Presence {
    pub fn new() -> Presence {
        Presence::default()
    }

    /// [`Presence::update`] for the logged-in `session`: a gast may write presence only (the
    /// storage exemption), and only its own file (review 35-36 n2; in core since review 53 m5).
    pub fn update_as(
        &self,
        storage: &Storage,
        session: Option<&Session>,
        user_id: Option<&str>,
        state: Option<Value>,
    ) -> Result<()> {
        // Step 55a.3: only the own presence, and only logged in (before, only a gast was kept to
        // its own file). `None` (logged out) marks the last user offline.
        if let Some(uid) = user_id.filter(|id| !id.is_empty()) {
            match session {
                Some(session) if session.user_id == uid => {}
                Some(session) if matches!(session.role, Role::Gast(_)) => {
                    return Err(Error::GuestReadOnly);
                }
                _ => {
                    return Err(Error::Forbidden {
                        message: "Je werkt alleen je eigen aanwezigheid bij.".into(),
                    });
                }
            }
        }
        self.update(storage, user_id, state)
    }

    /// `presence:update`: a different user than last time is first marked offline; `None` or
    /// an empty id means logged out. Fails only for a user id that is not a plain file name.
    pub fn update(
        &self,
        storage: &Storage,
        user_id: Option<&str>,
        state: Option<Value>,
    ) -> Result<()> {
        let user_id = user_id.filter(|id| !id.is_empty());
        let mut guard = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        if guard.closed {
            return Ok(());
        }
        let last = &mut guard.last;
        // The previous user goes offline first, as in the reference, even if the new id is bad.
        if last
            .as_ref()
            .is_some_and(|(id, _)| Some(id.as_str()) != user_id)
        {
            mark_offline(storage, last, SystemTime::now());
        }
        let Some(user_id) = user_id else {
            return Ok(());
        };
        let rel = presence_path(user_id)?;
        if let Some(state) = &state {
            write(storage, &rel, state);
        }
        *last = Some((user_id.to_owned(), state));
        Ok(())
    }

    /// On quit: marks the last user offline (`before-quit`, `window-all-closed`) and ignores
    /// any later update.
    pub fn close(&self, storage: &Storage) {
        let mut guard = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        guard.closed = true;
        mark_offline(storage, &mut guard.last, SystemTime::now());
    }
}

/// `{ ...state, online: false, scoreModal: null, heartbeatAt: now }`.
fn mark_offline(storage: &Storage, last: &mut Option<(String, Option<Value>)>, now: SystemTime) {
    let Some((user_id, state)) = last.take() else {
        return;
    };
    let mut map = match state {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    };
    map.insert("online".into(), Value::Bool(false));
    map.insert("scoreModal".into(), Value::Null);
    map.insert("heartbeatAt".into(), Value::String(iso_utc(now)));
    if let Ok(rel) = presence_path(&user_id) {
        write(storage, &rel, &Value::Object(map));
    }
}

fn write(storage: &Storage, rel: &RelPath, state: &Value) {
    match storage.write_json(rel, state, Expect::Any) {
        // A read-only app (newer `minAppVersion`) shows no presence instead of a warning per
        // beat. The write's own guard reads `school.json` once (backlog 15 n6: it was twice).
        Ok(_) | Err(Error::ReadOnly { .. }) => {}
        Err(e) => tracing::warn!("presence write failed: {e}"),
    }
}

/// `aanwezigheid/<userId>.json`; the id must be one file name (the reference did not check it).
fn presence_path(user_id: &str) -> Result<RelPath> {
    if user_id.contains(['/', '\\']) || user_id == "." || user_id == ".." {
        return Err(Error::InvalidArgument {
            message: format!("not a user id: {user_id:?}"),
        });
    }
    RelPath::parse(&format!("{PRESENCE_DIR}/{user_id}.json"))
}

/// A presence file older than this is a teacher who left (or an account that is gone).
const STALE_AFTER: std::time::Duration = std::time::Duration::from_secs(30 * 24 * 3600);

/// D20: removes the presence files whose `heartbeatAt` is more than 30 days before `now`, or that
/// have none. Only files not changed in those 30 days are read (review 18 n5). Every app does
/// this at start; a file another app removed first is fine. Returns how many it removed.
pub fn prune_stale(storage: &Storage, now: SystemTime) -> usize {
    if storage.read_only().is_some() {
        return 0;
    }
    let Ok(dir) = RelPath::parse(PRESENCE_DIR) else {
        return 0;
    };
    let cutoff = iso_utc(now - STALE_AFTER);
    let mut removed = 0;
    for name in storage.list_dir(&dir, false).unwrap_or_default() {
        let Some(rel) = name
            .strip_suffix(".json")
            .and_then(|id| presence_path(id).ok())
        else {
            continue;
        };
        // Review 18 n5: every heartbeat writes the file, so one changed after the cutoff is
        // not stale; only older files are read.
        let recent = storage
            .physical_path(&rel)
            .ok()
            .and_then(|path| std::fs::metadata(path).ok())
            .and_then(|m| m.modified().ok())
            .is_some_and(|mtime| mtime > now - STALE_AFTER);
        if recent {
            continue;
        }
        // `iso_utc` strings of the same shape compare like the times they stand for.
        let stale = match storage.read_json(&rel) {
            Ok(Some(v)) => v
                .get("heartbeatAt")
                .and_then(Value::as_str)
                .is_none_or(|at| at < cutoff.as_str()),
            Ok(None) => false,
            Err(_) => false, // half synced: leave it
        };
        if stale {
            match storage.delete(&rel) {
                Ok(()) => removed += 1,
                Err(e) => tracing::warn!("removing stale presence {rel} failed: {e}"),
            }
        }
    }
    removed
}

/// Decision 180 (step 53b): every file in `aanwezigheid/` that is not a readable
/// `<userId>.json` naming that user (OneDrive copies such as `jan (2).json` or `jan-PC.json`,
/// broken or unknown files) is removed at start, besides [`prune_stale`]. The files are
/// short-lived and rewritten by every heartbeat, so a colleague's half-synced file that goes is
/// back within a minute. A read-only folder is left alone. Returns how many it removed.
pub fn tidy(storage: &Storage) -> usize {
    if storage.read_only().is_some() {
        return 0;
    }
    let Ok(dir) = RelPath::parse(PRESENCE_DIR) else {
        return 0;
    };
    // Folder names are not encrypted (as `Storage::list_dir`).
    let Ok(physical_dir) = storage.data_dir().resolve(&dir) else {
        return 0;
    };
    // By physical name: in an encrypted folder a listing skips OneDrive's copies and foreign
    // files, exactly the ones this is for (review 53b M2).
    let Ok(entries) = std::fs::read_dir(&physical_dir) else {
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        if !entry.file_type().is_ok_and(|t| t.is_file()) {
            continue;
        }
        let Ok(physical) = entry.file_name().into_string() else {
            continue;
        };
        let own = match storage.codec().entry(dir.as_str(), &physical) {
            Entry::File(name) => is_own_presence(storage, &name),
            Entry::Conflict { .. } | Entry::Foreign => false,
        };
        if own {
            continue;
        }
        match std::fs::remove_file(entry.path()) {
            Ok(()) => removed += 1,
            Err(e) => tracing::warn!("removing presence file {physical} failed: {e}"),
        }
    }
    removed
}

/// `<id>.json` that reads and names user `id`.
fn is_own_presence(storage: &Storage, name: &str) -> bool {
    let Some(id) = name
        .strip_suffix(".json")
        .filter(|id| !id.is_empty() && presence_path(id).is_ok())
    else {
        return false;
    };
    let Ok(rel) = RelPath::parse(&format!("{PRESENCE_DIR}/{name}")) else {
        return false;
    };
    matches!(storage.read_json(&rel), Ok(Some(v))
        if v.get("userId").and_then(Value::as_str) == Some(id))
}

/// Decision 180: Gegevenscontrole deletes any problem file it finds in `aanwezigheid/` and
/// leaves it out of the report; in a read-only folder it only leaves it out. A file that could
/// not be removed stays in the report. An issue names a logical path, or (a copy or foreign file
/// of an encrypted folder) the physical one.
pub fn tidy_report(
    storage: &Storage,
    mut report: crate::validate::ValidationReport,
) -> crate::validate::ValidationReport {
    let prefix = format!("{PRESENCE_DIR}/");
    let writable = storage.read_only().is_none();
    report.issues.retain(|issue| {
        let Some(name) = issue.path.strip_prefix(&prefix) else {
            return true;
        };
        // Nested items are not presence files: reported as they are (as the mock).
        if name.contains('/') {
            return true;
        }
        if !writable {
            return false;
        }
        let Ok(rel) = RelPath::parse(&issue.path) else {
            return true;
        };
        // The path as it is on disk (a physical name), else the logical file.
        if let Ok(path) = storage.data_dir().resolve(&rel)
            && path.is_file()
        {
            return match std::fs::remove_file(&path) {
                Ok(()) => false,
                Err(e) => {
                    tracing::warn!("removing presence file {rel} failed: {e}");
                    true
                }
            };
        }
        let exists = storage.physical_path(&rel).is_ok_and(|p| p.is_file());
        if !exists {
            return false; // gone already (another app, or the check is older than the disk)
        }
        match storage.delete(&rel) {
            Ok(()) => false,
            Err(e) => {
                tracing::warn!("removing presence file {rel} failed: {e}");
                true
            }
        }
    });
    report
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn storage() -> (tempfile::TempDir, tempfile::TempDir, Storage) {
        let data = tempfile::tempdir().unwrap();
        let locks = tempfile::tempdir().unwrap();
        let storage = Storage::create_with_lock_dir(data.path(), locks.path()).unwrap();
        (data, locks, storage)
    }

    /// The file without its integrity stamp (C19).
    fn read(storage: &Storage, user: &str) -> Option<Value> {
        let mut v = storage
            .read_json(&RelPath::parse(&format!("aanwezigheid/{user}.json")).unwrap())
            .unwrap()?;
        v.as_object_mut()?.shift_remove("_meta");
        Some(v)
    }

    fn state(user: &str) -> Value {
        json!({"userId": user, "online": true, "heartbeatAt": "2026-10-27T08:00:00.000Z",
               "scoreModal": {"examId": "t1"}})
    }

    #[test]
    fn everyone_writes_only_their_own_presence_file() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        let gast = Session {
            user_id: "gast-nat".into(),
            role: Role::Gast("nat".into()),
        };
        let docent = Session {
            user_id: "t1".into(),
            role: Role::Docent(None),
        };
        let r = p.update_as(&s, Some(&gast), Some("t1"), Some(state("t1")));
        assert!(matches!(r, Err(Error::GuestReadOnly)));
        assert!(read(&s, "t1").is_none());
        p.update_as(&s, Some(&gast), Some("gast-nat"), Some(state("gast-nat")))
            .unwrap();
        assert!(read(&s, "gast-nat").is_some());
        // Step 55a.3: everyone only their own file, and nobody before a login.
        p.update_as(&s, Some(&docent), Some("t1"), Some(state("t1")))
            .unwrap();
        let r = p.update_as(&s, Some(&docent), Some("t2"), Some(state("t2")));
        assert!(matches!(r, Err(Error::Forbidden { .. })), "{r:?}");
        let r = p.update_as(&s, None, Some("t2"), Some(state("t2")));
        assert!(matches!(r, Err(Error::Forbidden { .. })), "{r:?}");
        assert!(read(&s, "t2").is_none());
        // Logged out: the last user goes offline.
        p.update_as(&s, None, None, None).unwrap();
    }

    #[test]
    fn writes_the_state_as_is() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        assert_eq!(read(&s, "jan"), Some(state("jan")));
        let text = s
            .read_text(&RelPath::parse("aanwezigheid/jan.json").unwrap())
            .unwrap()
            .unwrap();
        assert!(
            text.starts_with("{\n  \"userId\": \"jan\""),
            "JSON.stringify layout"
        );
    }

    #[test]
    fn logout_marks_the_user_offline_keeping_other_fields() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        p.update(&s, None, None).unwrap();
        let file = read(&s, "jan").unwrap();
        assert_eq!(file["userId"], "jan");
        assert_eq!(file["online"], false);
        assert_eq!(file["scoreModal"], Value::Null);
        assert_ne!(file["heartbeatAt"], "2026-10-27T08:00:00.000Z");
        // Key order: the state's keys keep their place.
        let keys: Vec<&String> = file.as_object().unwrap().keys().collect();
        assert_eq!(keys, ["userId", "online", "heartbeatAt", "scoreModal"]);
    }

    #[test]
    fn a_user_switch_marks_the_previous_user_offline() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        p.update(&s, Some("piet"), Some(state("piet"))).unwrap();
        assert_eq!(read(&s, "jan").unwrap()["online"], false);
        assert_eq!(read(&s, "piet").unwrap()["online"], true);
    }

    #[test]
    fn the_same_user_again_is_not_marked_offline_in_between() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        assert_eq!(read(&s, "jan").unwrap()["online"], true);
    }

    #[test]
    fn after_quit_a_late_heartbeat_is_ignored() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        p.close(&s);
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        assert_eq!(read(&s, "jan").unwrap()["online"], false);
    }

    #[test]
    fn an_invalid_new_id_still_marks_the_previous_user_offline() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        assert!(p.update(&s, Some("a/b"), Some(json!({}))).is_err());
        assert_eq!(read(&s, "jan").unwrap()["online"], false);
    }

    #[test]
    fn quit_without_a_user_writes_nothing() {
        let (_d, _l, s) = storage();
        Presence::new().close(&s);
        assert!(
            s.read_all_json(&RelPath::parse("aanwezigheid").unwrap())
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn mark_offline_on_quit_runs_once() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        p.close(&s);
        assert_eq!(read(&s, "jan").unwrap()["online"], false);
        s.write_json(
            &RelPath::parse("aanwezigheid/jan.json").unwrap(),
            &json!({"online": true}),
            Expect::Any,
        )
        .unwrap();
        p.close(&s);
        assert_eq!(read(&s, "jan").unwrap()["online"], true, "already marked");
    }

    #[test]
    fn without_state_nothing_is_written_but_logout_still_marks_offline() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), None).unwrap();
        assert_eq!(read(&s, "jan"), None);
        p.update(&s, Some(""), None).unwrap();
        let file = read(&s, "jan").unwrap();
        assert_eq!(file["online"], false);
    }

    #[test]
    fn d20_stale_presence_files_are_removed_at_start() {
        let (_d, _l, s) = storage();
        let now = SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_793_369_100);
        let day = std::time::Duration::from_secs(24 * 3600);
        // Written at `at`, as a heartbeat writes it (the mtime matters: review 18 n5).
        let put = |user: &str, v: Value, at: SystemTime| {
            let rel = presence_path(user).unwrap();
            s.write_json(&rel, &v, Expect::Any).unwrap();
            let path = s.physical_path(&rel).unwrap();
            std::fs::File::options()
                .write(true)
                .open(path)
                .unwrap()
                .set_modified(at)
                .unwrap();
        };
        put(
            "vers",
            json!({ "heartbeatAt": iso_utc(now - day) }),
            now - day,
        );
        put(
            "grens",
            json!({ "heartbeatAt": iso_utc(now - 29 * day) }),
            now - 29 * day,
        );
        put(
            "oud",
            json!({ "heartbeatAt": iso_utc(now - 31 * day) }),
            now - 31 * day,
        );
        put("leeg", json!({ "userId": "leeg" }), now - 40 * day);
        // Review 18 n5: a file changed within the 30 days is not read at all (every heartbeat
        // writes it), even with an old `heartbeatAt` inside.
        put(
            "recent",
            json!({ "heartbeatAt": iso_utc(now - 31 * day) }),
            now - day,
        );
        assert_eq!(prune_stale(&s, now), 2);
        assert!(read(&s, "recent").is_some());
        assert!(read(&s, "vers").is_some());
        assert!(read(&s, "grens").is_some());
        assert_eq!(read(&s, "oud"), None);
        assert_eq!(read(&s, "leeg"), None);
        assert_eq!(prune_stale(&s, now), 0, "a second app finds nothing left");
    }

    /// Decision 180: everything in `aanwezigheid/` but a readable `<userId>.json` of that user.
    #[test]
    fn tidy_removes_conflict_copies_broken_and_unknown_files() {
        let (d, _l, s) = storage();
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        p.update(&s, Some("gast-nat"), Some(state("gast-nat")))
            .unwrap();
        let dir = d.path().join("aanwezigheid");
        let jan = presence_path("jan").unwrap();
        let own = s.physical_path(&jan).unwrap();
        let plain = s.read_bytes(&jan).unwrap().unwrap();
        // Sealed as Maatwerk would, under the logical name `name`.
        let sealed = |name: &str, bytes: &[u8]| {
            let rel = RelPath::parse(&format!("aanwezigheid/{name}")).unwrap();
            let path = s.physical_path(&rel).unwrap();
            std::fs::write(path, s.codec().seal(&rel, bytes).unwrap()).unwrap();
        };
        // OneDrive's copy carries the original's content under the name with its suffix.
        let stem = own.file_stem().unwrap().to_str().unwrap().to_owned();
        std::fs::copy(&own, own.with_file_name(format!("{stem}-PC.mwk"))).unwrap();
        sealed("piet.json", &plain); // names another user
        sealed("kapot.json", b"{ \"userId\": ");
        sealed("notities.txt", b"hallo");
        std::fs::write(dir.join("jan (2).json"), &plain).unwrap(); // a plain leftover
        std::fs::write(dir.join(".json"), b"{}").unwrap();
        assert_eq!(tidy(&s), 6);
        let mut left: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .map(|e| {
                let name = e.unwrap().file_name().into_string().unwrap();
                s.codec()
                    .logical_of(&format!("aanwezigheid/{name}"))
                    .unwrap_or(name)
            })
            .collect();
        left.sort();
        assert_eq!(
            left,
            ["aanwezigheid/gast-nat.json", "aanwezigheid/jan.json"]
        );
        assert_eq!(tidy(&s), 0, "a second app finds nothing left");
    }

    #[test]
    fn tidy_leaves_a_read_only_folder_alone() {
        let (d, _l, s) = storage();
        std::fs::create_dir_all(d.path().join("aanwezigheid")).unwrap();
        std::fs::write(d.path().join("aanwezigheid/jan (2).json"), b"{}").unwrap();
        s.write_json(
            &RelPath::parse("school.json").unwrap(),
            &json!({ "minAppVersion": "999.0.0" }),
            Expect::Any,
        )
        .unwrap();
        assert!(s.read_only().is_some());
        assert_eq!(tidy(&s), 0);
        assert!(d.path().join("aanwezigheid/jan (2).json").exists());
    }

    /// Decision 180: Gegevenscontrole deletes problem files in `aanwezigheid/` silently and
    /// leaves them out; a read-only folder only leaves them out.
    #[test]
    fn checked_report_drops_and_deletes_presence_issues() {
        use crate::validate::{Issue, IssueKind, Severity, ValidationReport};
        let (d, _l, s) = storage();
        std::fs::create_dir_all(d.path().join("aanwezigheid")).unwrap();
        std::fs::write(d.path().join("aanwezigheid/jan (2).json"), b"{}").unwrap();
        let issue = |path: &str| Issue {
            severity: Severity::Warning,
            kind: IssueKind::Stray,
            path: path.into(),
            message: "x".into(),
        };
        let report = ValidationReport {
            schema_version: 3,
            files_checked: 9,
            issues: vec![
                issue("aanwezigheid/jan (2).json"),
                issue("rubrics/x (2).json"),
            ],
        };
        let out = tidy_report(&s, report.clone());
        assert_eq!(out.issues, vec![issue("rubrics/x (2).json")]);
        assert!(!d.path().join("aanwezigheid/jan (2).json").exists());

        std::fs::write(d.path().join("aanwezigheid/jan (2).json"), b"{}").unwrap();
        s.write_json(
            &RelPath::parse("school.json").unwrap(),
            &json!({ "minAppVersion": "999.0.0" }),
            Expect::Any,
        )
        .unwrap();
        let out = tidy_report(&s, report);
        assert_eq!(out.issues.len(), 1);
        assert!(d.path().join("aanwezigheid/jan (2).json").exists());
    }

    /// Review 53b M2: in an encrypted folder (the default) OneDrive's copies and foreign files
    /// have physical names the listings skip.
    #[test]
    fn tidy_and_tidy_report_in_an_encrypted_folder() {
        use crate::validate::{Issue, IssueKind, Severity, ValidationReport};
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join("data");
        std::fs::create_dir_all(&data).unwrap();
        crate::storage::init_encrypted(&data).unwrap();
        let s = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
        assert!(s.codec().is_encrypted());
        let p = Presence::new();
        p.update(&s, Some("jan"), Some(state("jan"))).unwrap();
        let own = s.physical_path(&presence_path("jan").unwrap()).unwrap();
        let stem = own.file_stem().unwrap().to_str().unwrap().to_owned();
        let copy = own.with_file_name(format!("{stem}-LAPTOP.mwk"));
        let foreign = own.with_file_name("piet.json");
        std::fs::copy(&own, &copy).unwrap();
        std::fs::write(&foreign, b"{}").unwrap();
        assert_eq!(tidy(&s), 2);
        assert!(own.exists() && !copy.exists() && !foreign.exists());
        assert!(read(&s, "jan").is_some());

        // Gegevenscontrole reports a copy by its physical path.
        std::fs::copy(&own, &copy).unwrap();
        let physical = format!(
            "aanwezigheid/{}",
            copy.file_name().unwrap().to_str().unwrap()
        );
        let issue = Issue {
            severity: Severity::Warning,
            kind: IssueKind::Stray,
            path: physical,
            message: "x".into(),
        };
        let report = ValidationReport {
            schema_version: 3,
            files_checked: 2,
            issues: vec![issue],
        };
        assert!(tidy_report(&s, report).issues.is_empty());
        assert!(!copy.exists(), "really removed, not only hidden");
        assert!(own.exists());
    }

    #[test]
    fn rejects_user_ids_that_are_not_a_file_name() {
        let (_d, _l, s) = storage();
        let p = Presence::new();
        for id in ["../x", "a/b", "a\\b", "..", "con"] {
            let err = p.update(&s, Some(id), Some(json!({}))).unwrap_err();
            assert!(
                matches!(
                    err,
                    Error::InvalidArgument { .. } | Error::InvalidPath { .. }
                ),
                "{id}: {err}"
            );
        }
    }
}
