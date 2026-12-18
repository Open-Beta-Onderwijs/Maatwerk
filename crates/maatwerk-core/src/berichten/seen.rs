// SPDX-License-Identifier: AGPL-3.0-or-later

//! The messages this PC has shown each user (review 48 m3, user 2026-12-08: grace window).
//!
//! Unread is `createdAt > lastRead`, two times from different PCs' clocks. A writer whose clock
//! runs slow stamps a message before a reader's `lastRead` although it arrives later: it would
//! never be unread. So a message by someone else up to [`GRACE`] before `lastRead` still counts
//! as unread until this PC has shown it to the user. The set lives on this PC only (app data,
//! never the shared folder) and holds message ids, no text; ids older than [`KEEP`] are dropped.
//! Larger clock differences remain a limit (`docs/archive/phase-2/reference/quirks.md`).

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// How far before `lastRead` an unseen message still counts as unread.
pub(super) const GRACE: Duration = Duration::from_secs(10 * 60);

/// Ids whose time stamp is older than this are forgotten when the set is saved.
const KEEP: Duration = Duration::from_secs(30 * 24 * 3600);

/// Per user, the message ids shown on this PC.
#[derive(Debug, Default, Clone)]
pub struct Seen {
    path: Option<PathBuf>,
    by_user: BTreeMap<String, BTreeSet<String>>,
}

impl Seen {
    /// The set kept in `path` (a JSON file in the app's local data); empty when it is missing or
    /// unreadable.
    pub fn load(path: PathBuf) -> Seen {
        #[allow(
            clippy::disallowed_methods,
            reason = "local: the seen set in the app's local data"
        )]
        let by_user = std::fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        Seen {
            path: Some(path),
            by_user,
        }
    }

    /// An empty set kept in memory only (tests, the CLI).
    pub fn in_memory() -> Seen {
        Seen::default()
    }

    pub fn contains(&self, user: &str, id: &str) -> bool {
        self.by_user.get(user).is_some_and(|ids| ids.contains(id))
    }

    /// Records `ids` as shown to `user` and saves the set (old ids dropped). A failed save is
    /// logged: the worst case is a message shown as unread once more.
    pub fn add<'a>(&mut self, user: &str, ids: impl IntoIterator<Item = &'a str>, now: SystemTime) {
        let set = self.by_user.entry(user.to_owned()).or_default();
        let before = set.len();
        set.extend(ids.into_iter().map(str::to_owned));
        if set.len() == before {
            return;
        }
        let oldest = iso_ms(&crate::storage::iso_utc(
            now.checked_sub(KEEP).unwrap_or(UNIX_EPOCH),
        ));
        for ids in self.by_user.values_mut() {
            ids.retain(|id| id_ms(id).is_none_or(|ms| Some(ms) >= oldest));
        }
        self.by_user.retain(|_, ids| !ids.is_empty());
        let Some(path) = &self.path else {
            return;
        };
        let saved = serde_json::to_vec(&self.by_user)
            .map_err(std::io::Error::other)
            .and_then(|bytes| {
                if let Some(dir) = path.parent() {
                    std::fs::create_dir_all(dir)?;
                }
                let tmp = path.with_extension("json.tmp");
                std::fs::write(&tmp, bytes)?;
                std::fs::rename(&tmp, path)
            });
        if let Err(e) = saved {
            tracing::warn!("berichten: seen messages not saved: {e}");
        }
    }
}

/// Milliseconds since the epoch of `2026-12-05T10:42:00.123Z` (the form `iso_utc` writes).
pub(crate) fn iso_ms(iso: &str) -> Option<i64> {
    let b = iso.as_bytes();
    if b.len() < 19 || b[4] != b'-' || b[7] != b'-' || b[10] != b'T' {
        return None;
    }
    let num = |r: std::ops::Range<usize>| iso.get(r)?.parse::<i64>().ok();
    let (y, m, d) = (num(0..4)?, num(5..7)?, num(8..10)?);
    let (h, mi, s) = (num(11..13)?, num(14..16)?, num(17..19)?);
    let ms = if b.get(19) == Some(&b'.') {
        num(20..23).unwrap_or(0)
    } else {
        0
    };
    Some((days_from_civil(y, m, d) * 86_400 + h * 3600 + mi * 60 + s) * 1000 + ms)
}

/// The time in a message id (`20261205T104200123Z-ab12cd34`).
fn id_ms(id: &str) -> Option<i64> {
    let stamp = id.split('-').next()?;
    let b = stamp.as_bytes();
    if b.len() < 15 || b[8] != b'T' {
        return None;
    }
    let iso = format!(
        "{}-{}-{}T{}:{}:{}.{}Z",
        stamp.get(0..4)?,
        stamp.get(4..6)?,
        stamp.get(6..8)?,
        stamp.get(9..11)?,
        stamp.get(11..13)?,
        stamp.get(13..15)?,
        stamp.get(15..18).unwrap_or("000"),
    );
    iso_ms(&iso)
}

/// Days since 1970-01-01 of a civil date (Howard Hinnant's algorithm).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_and_id_times_parse() {
        let t = UNIX_EPOCH + Duration::from_millis(1_796_467_320_123);
        let iso = crate::storage::iso_utc(t);
        assert_eq!(iso_ms(&iso), Some(1_796_467_320_123));
        let id = crate::berichten::new_message_id(t).unwrap();
        assert_eq!(id_ms(&id), Some(1_796_467_320_123));
        assert_eq!(iso_ms("gisteren"), None);
    }

    #[test]
    fn the_set_is_kept_per_user_saved_and_pruned() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("seen.json");
        let now = UNIX_EPOCH + Duration::from_millis(1_796_467_320_123);
        let fresh = crate::berichten::new_message_id(now).unwrap();
        let old = crate::berichten::new_message_id(now - KEEP - KEEP).unwrap();
        let mut seen = Seen::load(path.clone());
        seen.add("a", [old.as_str()], now);
        seen.add("a", [fresh.as_str()], now);
        assert!(seen.contains("a", &fresh) && !seen.contains("b", &fresh));
        let again = Seen::load(path);
        assert!(again.contains("a", &fresh));
        assert!(!again.contains("a", &old), "older than 30 days is dropped");
    }
}
