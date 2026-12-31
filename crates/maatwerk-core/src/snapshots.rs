// SPDX-License-Identifier: AGPL-3.0-or-later

//! Snapshots (Step 7b): at start, when the newest snapshot is older than the interval set in
//! `instellingen.json`, one app zips the data folder's JSON, `.typ` files and opdracht images to
//! `snapshots/<YYYY-MM-DD HHmm>.zip` and thins out old ones (newest per day, week and month).
//! A claim in `snapshots/state.json`, written with compare-and-swap, stops two colleagues who
//! start together from both zipping. Restoring the whole folder is a manual step
//! (`docs/admin-procedures.md` section 4); one JSON file can be restored from the newest snapshot that
//! holds an intact copy ("Herstellen uit snapshot", C19).

use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;
use std::time::{Duration, SystemTime};

use serde::Serialize;
use serde_json::{Value, json};
use time::{Date, OffsetDateTime, PrimitiveDateTime, Time};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::app_version;
use crate::error::{Error, Result};
use crate::integrity::{self, StampState};
use crate::paths::{RelPath, display_path};
use crate::storage::atomic::{MAX_READ_BYTES, is_too_large, read_all_capped, read_retrying};
use crate::storage::{Codec, Expect, SCHEMA_VERSION, Storage, stamp_meta};

pub(crate) const DIR: &str = "snapshots";
pub(crate) const STATE_FILE: &str = "snapshots/state.json";
pub(crate) const SETTINGS_FILE: &str = "instellingen.json";
/// A claim older than this is from an app that stopped while zipping.
const CLAIM_STALE: Duration = Duration::from_secs(30 * 60);
/// How long a claim waits for OneDrive to bring in a competing one (review 7b m1).
const CLAIM_SETTLE: Duration = Duration::from_secs(45);
/// Top-level folders never zipped: the snapshots themselves, photos (size: measure a real copy
/// first, PLAN Step 7b), and leftovers the app does not use.
const SKIPPED_DIRS: [&str; 5] = [DIR, "afbeeldingen", "rapporten", "bak", "temp"];

/// The snapshot part of `instellingen.json` (`snapshots: { intervalHours, daily, weekly,
/// monthly }`). Missing or unusable values fall back to the defaults.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Settings {
    pub interval_hours: u32,
    /// Snapshots kept: the newest of this many days, ISO weeks and months.
    pub daily: u32,
    pub weekly: u32,
    pub monthly: u32,
}

impl Default for Settings {
    fn default() -> Settings {
        Settings {
            interval_hours: 24,
            daily: 7,
            weekly: 4,
            monthly: 12,
        }
    }
}

/// The fields of `snapshots` in `instellingen.json` and their ranges.
const SETTING_RANGES: [(&str, u32, u32); 4] = [
    ("intervalHours", 1, 24 * 31),
    ("daily", 0, 366),
    ("weekly", 0, 520),
    ("monthly", 0, 1200),
];

/// `value` as a whole number within `min..=max`.
fn setting_in(value: &Value, min: u32, max: u32) -> Option<u32> {
    value
        .as_f64()
        .filter(|n| n.fract() == 0.0 && *n >= f64::from(min) && *n <= f64::from(max))
        .map(|n| n as u32)
}

impl Settings {
    pub(crate) fn from_json(instellingen: Option<&Value>) -> Settings {
        let s = instellingen.and_then(|v| v.get("snapshots"));
        let mut out = Settings::default();
        for (key, min, max) in SETTING_RANGES {
            if let Some(n) = s
                .and_then(|s| s.get(key))
                .and_then(|v| setting_in(v, min, max))
            {
                *out.field_mut(key) = n;
            }
        }
        out
    }

    fn field_mut(&mut self, key: &str) -> &mut u32 {
        match key {
            "intervalHours" => &mut self.interval_hours,
            "daily" => &mut self.daily,
            "weekly" => &mut self.weekly,
            _ => &mut self.monthly,
        }
    }

    /// What in `instellingen` (its parsed JSON) is unusable and silently counts as the default
    /// (review 1.0 n26, for Gegevenscontrole): Dutch messages, empty when all is well.
    pub fn problems(instellingen: &Value) -> Vec<String> {
        let s = match instellingen.get("snapshots") {
            None | Some(Value::Null) => return vec![],
            Some(Value::Object(s)) => s,
            Some(_) => {
                return vec!["snapshots is geen object: de standaardinstellingen gelden".into()];
            }
        };
        let mut defaults = Settings::default();
        SETTING_RANGES
            .into_iter()
            .filter_map(|(key, min, max)| {
                let value = s.get(key).filter(|v| !v.is_null())?;
                setting_in(value, min, max).is_none().then(|| {
                    format!(
                        "snapshots.{key} is geen geheel getal van {min} tot {max}: telt als {}",
                        *defaults.field_mut(key)
                    )
                })
            })
            .collect()
    }

    pub fn read(storage: &Storage) -> Settings {
        let value = RelPath::parse(SETTINGS_FILE)
            .ok()
            .and_then(|rel| storage.read_json(&rel).ok().flatten());
        Settings::from_json(value.as_ref())
    }
}

/// What the name of the backup before the migration to 1.3 starts with (M3 decision 67). It is
/// restorable as any snapshot, but outside the retention: never removed, and no snapshot of its
/// day, week or month.
const BACKUP_PREFIX: &str = "voor-1.3 ";

/// A snapshot zip in `snapshots/`, with the local time from its name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    pub name: String,
    pub time: PrimitiveDateTime,
}

/// `2026-10-31 0815.zip`, `2026-10-31 0815 (2).zip` and OneDrive's conflict copy
/// `2026-10-31 0815-PCNAAM.zip` (so retention removes it); anything else is not a snapshot.
/// Only ASCII letters, digits, `-`, `_`, spaces and the brackets of ` (n)`: a name that passes
/// is a plain file name (review 7b M1).
fn parse_name(name: &str) -> Option<PrimitiveDateTime> {
    let stem = name.strip_suffix(".zip")?;
    let stem = stem.strip_prefix(BACKUP_PREFIX).unwrap_or(stem);
    let b = stem.as_bytes();
    if !stem.is_ascii() || b.len() < 15 || b[4] != b'-' || b[7] != b'-' || b[10] != b' ' {
        return None;
    }
    let rest = &stem[15..];
    let clash = rest
        .strip_prefix(" (")
        .and_then(|r| r.strip_suffix(')'))
        .is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()));
    let conflict = rest.strip_prefix('-').is_some_and(|r| {
        !r.is_empty()
            && r.bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    });
    if !(rest.is_empty() || clash || conflict) {
        return None;
    }
    let n = |r: std::ops::Range<usize>| stem.get(r)?.parse::<u16>().ok();
    let date = Date::from_calendar_date(
        i32::from(n(0..4)?),
        time::Month::try_from(n(5..7)? as u8).ok()?,
        n(8..10)? as u8,
    )
    .ok()?;
    let time = Time::from_hms(n(11..13)? as u8, n(13..15)? as u8, 0).ok()?;
    Some(PrimitiveDateTime::new(date, time))
}

fn base_name(t: PrimitiveDateTime) -> String {
    format!(
        "{:04}-{:02}-{:02} {:02}{:02}",
        t.year(),
        u8::from(t.month()),
        t.day(),
        t.hour(),
        t.minute()
    )
}

fn local(t: OffsetDateTime) -> PrimitiveDateTime {
    PrimitiveDateTime::new(t.date(), t.time())
}

fn io_err(p: &Path, e: io::Error) -> Error {
    Error::io(display_path(p), e)
}

/// All snapshots, newest first.
pub fn list(storage: &Storage) -> Result<Vec<Snapshot>> {
    let dir = storage.data_dir().root().join(DIR);
    let entries = match fs::read_dir(&dir) {
        Ok(e) => e,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(io_err(&dir, e)),
    };
    let mut out: Vec<Snapshot> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            Some(Snapshot {
                time: parse_name(&name)?,
                name,
            })
        })
        .collect();
    out.sort_by(|a, b| b.time.cmp(&a.time).then(b.name.cmp(&a.name)));
    Ok(out)
}

/// The data-relative **physical** files a snapshot holds, chosen by their logical name: JSON
/// and `.typ` files and opdracht images (in an encrypted folder also `sleutels.json`), not the
/// skipped folders, temp files, conflict copies or foreign files. Sorted.
pub fn contents(root: &Path, codec: &Codec) -> Result<Vec<String>> {
    let all = crate::storage::walk_all(root).map_err(|e| io_err(root, e))?;
    Ok(all
        .into_iter()
        .filter(|physical| {
            let Some(rel) = codec.logical_of(physical) else {
                return false;
            };
            let parts: Vec<&str> = rel.split('/').collect();
            if SKIPPED_DIRS.contains(&parts[0]) {
                return false;
            }
            let base = parts[parts.len() - 1];
            if base.ends_with(".tmp") || base.ends_with(".partial") {
                return false;
            }
            let opdracht_image =
                parts.len() == 4 && parts[0] == "opdrachten" && parts[2] == "images";
            opdracht_image || base.ends_with(".json") || base.ends_with(".typ")
        })
        .collect())
}

/// Why a snapshot is kept (spec 4.9): the first rule that keeps it, in this order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Dagelijks,
    Wekelijks,
    Maandelijks,
}

/// Per snapshot name (`list` order, newest first): dagelijks, wekelijks or maandelijks, the
/// first rule that keeps it (the newest of each of the last `daily` days, `weekly` ISO weeks
/// and `monthly` months that have one). A snapshot kept only as the newest has no kind. The
/// Instellingen screen shows these (review 26-28 m6: the UI no longer repeats the rule).
pub fn kinds(snapshots: &[Snapshot], settings: Settings) -> BTreeMap<String, Kind> {
    fn newest_per<K: Ord>(
        snapshots: &[Snapshot],
        count: u32,
        key: impl Fn(&PrimitiveDateTime) -> K,
        kind: Kind,
        out: &mut BTreeMap<String, Kind>,
    ) {
        let mut seen = BTreeSet::new();
        for s in snapshots.iter().filter(|s| !is_backup(&s.name)) {
            if seen.len() >= count as usize {
                break;
            }
            if seen.insert(key(&s.time)) {
                out.entry(s.name.clone()).or_insert(kind);
            }
        }
    }
    let mut out = BTreeMap::new();
    newest_per(
        snapshots,
        settings.daily,
        |t| t.date(),
        Kind::Dagelijks,
        &mut out,
    );
    newest_per(
        snapshots,
        settings.weekly,
        |t| {
            let (y, w, _) = t.date().to_iso_week_date();
            (y, w)
        },
        Kind::Wekelijks,
        &mut out,
    );
    newest_per(
        snapshots,
        settings.monthly,
        |t| (t.year(), u8::from(t.month())),
        Kind::Maandelijks,
        &mut out,
    );
    out
}

fn is_backup(name: &str) -> bool {
    name.starts_with(BACKUP_PREFIX)
}

/// Which snapshots to keep (`list` order, newest first): the newest one, every one with a
/// [`kinds`] entry and the backups from before a migration.
pub(crate) fn keep(snapshots: &[Snapshot], settings: Settings) -> BTreeSet<String> {
    let mut out: BTreeSet<String> = kinds(snapshots, settings).into_keys().collect();
    out.extend(snapshots.first().map(|s| s.name.clone()));
    let backups = snapshots.iter().filter(|s| is_backup(&s.name));
    out.extend(backups.map(|s| s.name.clone()));
    out
}

/// What [`run_if_due`] did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outcome {
    /// The newest snapshot is recent enough.
    NotDue,
    /// Another app is writing one now.
    Busy,
    /// The app quit during the settle wait: the claim is released, no zip written (10 m3).
    Stopped,
    Written {
        name: String,
        files: usize,
        bytes: u64,
        removed: Vec<String>,
    },
}

fn ms(t: OffsetDateTime) -> i64 {
    (t.unix_timestamp_nanos() / 1_000_000) as i64
}

/// Writes a snapshot when the newest is older than the interval (or there is none), claiming
/// the job first; then removes the snapshots [`keep`] does not keep. `who` names this machine
/// in the claim. Blocking: run it on a background thread.
///
/// The claim in `state.json` lives in each PC's own OneDrive replica, so two PCs that start in
/// the same minute could both claim (review 7b m1). After claiming, this waits [`CLAIM_SETTLE`]
/// for OneDrive to sync and re-reads the state: if another PC's claim or a fresh snapshot came
/// in meanwhile, it gives up. When OneDrive is slower than that, both PCs still write one; that
/// only costs space (a same-name copy becomes an OneDrive conflict copy, which [`prune`]
/// removes).
///
/// `wait(d)` waits up to `d` and returns `false` when the app is quitting: during the settle
/// wait that releases the claim and gives [`Outcome::Stopped`] (review 10 m3). Once the zip has
/// started, quitting leaves the claim, which then goes stale after [`CLAIM_STALE`].
pub fn run_if_due(
    storage: &Storage,
    now: OffsetDateTime,
    who: &str,
    wait: &dyn Fn(Duration) -> bool,
) -> Result<Outcome> {
    run_if_due_with(storage, now, who, &|| wait(CLAIM_SETTLE))
}

/// [`run_if_due`] with the settle wait passed in (tests run it at once, or let another "PC"
/// write meanwhile); it returns `false` to stop.
pub(crate) fn run_if_due_with(
    storage: &Storage,
    now: OffsetDateTime,
    who: &str,
    settle: &dyn Fn() -> bool,
) -> Result<Outcome> {
    let settings = Settings::read(storage);
    let interval = time::Duration::hours(i64::from(settings.interval_hours));
    // A snapshot dated more than a day ahead (a PC with a wrong clock) does not count, or it
    // would block snapshots everywhere until then (review 7b m5).
    let ahead = time::Duration::days(1);
    let newest = list(storage)?
        .into_iter()
        .map(|s| s.time)
        .find(|t| *t - local(now) < ahead);
    if newest.is_some_and(|t| local(now) - t < interval) {
        return Ok(Outcome::NotDue);
    }

    // Claim, unless someone holds a fresh claim or wrote one since the listing (it may not
    // have synced as a zip yet, but state.json is small).
    let state_rel = RelPath::parse(STATE_FILE)?;
    let read = storage.read_json_versioned(&state_rel)?;
    let state = read.as_ref().map_or(json!({}), |r| r.data.clone());
    let now_ms = ms(now);
    let field = |k: &str| state.get(k).and_then(Value::as_i64);
    let ahead_ms = ahead.whole_milliseconds() as i64;
    if field("lastAtMs")
        .is_some_and(|t| now_ms - t < interval.whole_milliseconds() as i64 && t - now_ms < ahead_ms)
    {
        return Ok(Outcome::NotDue);
    }
    let claimed = state
        .get("claim")
        .and_then(|c| c.get("atMs"))
        .and_then(Value::as_i64);
    // A claim more than a day ahead (a PC with a wrong clock) does not count either, or it
    // would block every other PC until that time (review 1.0 n23).
    if claimed.is_some_and(|t| now_ms - t < CLAIM_STALE.as_millis() as i64 && t - now_ms < ahead_ms)
    {
        return Ok(Outcome::Busy);
    }
    let mut next = match state {
        Value::Object(m) => m,
        _ => Default::default(),
    };
    next.insert("claim".into(), json!({ "by": who, "atMs": now_ms }));
    let expect = match &read {
        Some(r) => Expect::Hash(&r.hash),
        None => Expect::Missing,
    };
    match storage.write_json(&state_rel, &Value::Object(next), expect) {
        Ok(_) => {}
        Err(Error::Conflict { .. }) => return Ok(Outcome::Busy),
        Err(e) => return Err(e),
    }

    if !settle() {
        release_claim(storage, &state_rel, who, now_ms, None)?;
        return Ok(Outcome::Stopped);
    }
    let state = storage.read_json(&state_rel)?.unwrap_or(json!({}));
    let ours = state.get("claim").is_some_and(|c| {
        c.get("by").and_then(Value::as_str) == Some(who)
            && c.get("atMs").and_then(Value::as_i64) == Some(now_ms)
    });
    if !ours {
        let fresh = state
            .get("lastAtMs")
            .and_then(Value::as_i64)
            .is_some_and(|t| {
                now_ms - t < interval.whole_milliseconds() as i64 && t - now_ms < ahead_ms
            });
        tracing::info!("snapshot claim lost to another PC while settling");
        return Ok(if fresh {
            Outcome::NotDue
        } else {
            Outcome::Busy
        });
    }

    let written = write_zip(storage, local(now));
    // Release the claim and, if it worked, note the snapshot.
    let name = written.as_ref().ok().map(|(name, _, _)| name.as_str());
    release_claim(storage, &state_rel, who, now_ms, name)?;
    let (name, files, bytes) = written?;
    let removed = prune(storage, settings)?;
    Ok(Outcome::Written {
        name,
        files,
        bytes,
        removed,
    })
}

/// Removes this app's claim (`who` at `now_ms`) from `state.json`; another PC's later claim
/// stays (review 10 m3). With `written`, notes that snapshot as the last one.
fn release_claim(
    storage: &Storage,
    state_rel: &RelPath,
    who: &str,
    now_ms: i64,
    written: Option<&str>,
) -> Result<()> {
    storage.update(
        state_rel,
        || json!({}),
        |current, _| {
            let mut s = match current {
                Value::Object(m) => m,
                _ => Default::default(),
            };
            let ours = s.get("claim").is_some_and(|c| {
                c.get("by").and_then(Value::as_str) == Some(who)
                    && c.get("atMs").and_then(Value::as_i64) == Some(now_ms)
            });
            if ours {
                s.remove("claim");
            }
            if let Some(name) = written {
                s.insert("last".into(), Value::String(name.to_owned()));
                s.insert("lastAtMs".into(), Value::from(now_ms));
                s.insert("lastBy".into(), Value::String(who.to_owned()));
            }
            Ok(Value::Object(s))
        },
    )?;
    Ok(())
}

/// Zips [`contents`] to `snapshots/<time>.zip` (via `.zip.partial`, read back before the
/// rename). Returns the name, the number of files and the zip's size.
fn write_zip(storage: &Storage, at: PrimitiveDateTime) -> Result<(String, usize, u64)> {
    write_zip_of(storage.data_dir().root(), storage.codec(), &base_name(at))
}

/// The backup before the migration to 1.3: `voor-1.3 <time>.zip`; returns its name.
pub(crate) fn write_backup(storage: &Storage, now: OffsetDateTime) -> Result<String> {
    let base = format!("{BACKUP_PREFIX}{}", base_name(local(now)));
    let (name, _, _) = write_zip_of(storage.data_dir().root(), storage.codec(), &base)?;
    Ok(name)
}

/// [`write_zip`] for the folder `root` read through `codec`, without a `Storage`.
pub(crate) fn write_zip_of(root: &Path, codec: &Codec, base: &str) -> Result<(String, usize, u64)> {
    let dir = root.join(DIR);
    fs::create_dir_all(&dir).map_err(|e| io_err(&dir, e))?;
    let name = (1..)
        .map(|n| match n {
            1 => format!("{base}.zip"),
            n => format!("{base} ({n}).zip"),
        })
        .find(|n| !dir.join(n).exists())
        .expect("some free name");
    let target = dir.join(&name);
    let partial = dir.join(format!("{name}.partial"));
    let files = contents(root, codec)?;
    // The files go in as they are on disk; ciphertext does not compress (layout report 6).
    let method = CompressionMethod::Stored;
    let result = (|| {
        let file = File::create(&partial).map_err(|e| io_err(&partial, e))?;
        let mut zip = ZipWriter::new(file);
        let options = SimpleFileOptions::default()
            .compression_method(method)
            .large_file(true);
        let mut stored = 0;
        for rel in &files {
            // A file deleted since the listing (a colleague's change) is skipped.
            let bytes = match read_retrying(&root.join(rel)) {
                Ok(b) => b,
                Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
                // Nothing Maatwerk writes is this big: a planted file stays out of the snapshot
                // (review 1.0 M13, 05 m2). `rel` is the physical name, as on disk.
                Err(e) if is_too_large(&e) => {
                    tracing::warn!("{rel} left out of the snapshot: {e}");
                    continue;
                }
                Err(e) => return Err(io_err(&root.join(rel), e)),
            };
            zip.start_file(rel.as_str(), options)
                .map_err(|e| io_err(&partial, io::Error::other(e)))?;
            zip.write_all(&bytes).map_err(|e| io_err(&partial, e))?;
            stored += 1;
        }
        let file = zip
            .finish()
            .map_err(|e| io_err(&partial, io::Error::other(e)))?;
        file.sync_all().map_err(|e| io_err(&partial, e))?;
        drop(file);
        check_zip(&partial, stored).map_err(|e| io_err(&partial, e))?;
        fs::rename(&partial, &target).map_err(|e| io_err(&target, e))?;
        let bytes = fs::metadata(&target).map_err(|e| io_err(&target, e))?.len();
        Ok((name.clone(), stored, bytes))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&partial);
    }
    result
}

/// Every entry decompresses with a good CRC.
fn check_zip(path: &Path, entries: usize) -> io::Result<()> {
    let mut zip = ZipArchive::new(File::open(path)?).map_err(io::Error::other)?;
    if zip.len() != entries {
        return Err(io::Error::other("snapshot is incomplete"));
    }
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(io::Error::other)?;
        io::copy(&mut entry, &mut io::sink())?;
    }
    Ok(())
}

/// Removes the snapshots [`keep`] does not keep; returns their names.
pub fn prune(storage: &Storage, settings: Settings) -> Result<Vec<String>> {
    let all = list(storage)?;
    let kept = keep(&all, settings);
    let dir = storage.data_dir().root().join(DIR);
    let mut removed = Vec::new();
    for s in all.into_iter().filter(|s| !kept.contains(&s.name)) {
        match fs::remove_file(dir.join(&s.name)) {
            Ok(()) => removed.push(s.name),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => tracing::warn!("removing snapshot {} failed: {e}", s.name),
        }
    }
    Ok(removed)
}

/// The JSON value of the logical file `rel` in one snapshot; `None` when it does not hold the
/// file, its copy does not decrypt, or the snapshot is from before the 0.47 normalise run (its
/// `config.json` lacks the marker: a restore must not bring back an older shape, review 54b m1).
fn read_entry(storage: &Storage, snapshot: &str, rel: &RelPath) -> Result<Option<Value>> {
    if parse_name(snapshot).is_none() {
        return Err(Error::InvalidArgument {
            message: format!("Geen snapshot: {snapshot}"),
        });
    }
    let path = storage.data_dir().root().join(DIR).join(snapshot);
    let file = match File::open(&path) {
        Ok(f) => f,
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            return Err(Error::NotFound {
                path: format!("{DIR}/{snapshot}"),
            });
        }
        Err(e) => return Err(io_err(&path, e)),
    };
    let mut zip = ZipArchive::new(file).map_err(|e| io_err(&path, io::Error::other(e)))?;
    let Some(version) = normalised_version(&mut zip) else {
        return Ok(None);
    };
    let physical = storage.codec().physical(rel)?;
    let entry = match zip.by_name(physical.as_str()) {
        Ok(e) => e,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(e) => return Err(io_err(&path, io::Error::other(e))),
    };
    let buf = read_all_capped(entry, MAX_READ_BYTES, 0).map_err(|e| io_err(&path, e))?;
    let Ok(plain) = storage.codec().open(rel, buf) else {
        return Ok(None);
    };
    let value: Option<Value> = serde_json::from_slice(&plain).ok();
    // From before the migration to 1.3, in a folder after it: the file gets its 1.3 shape.
    match value {
        Some(value) if version < SCHEMA_VERSION && !crate::migrate_13::needed(storage)? => {
            // A damaged copy stays one: the new shape gets a new stamp.
            if integrity::check(&value) == StampState::Mismatch {
                return Ok(None);
            }
            let new = crate::migrate_13::convert(storage, rel, value)?;
            Ok(new.map(|v| integrity::stamped_text(&v).0))
        }
        value => Ok(value),
    }
}

/// The `schema_version` in the snapshot's `config.json` (stored plain); `None` without the 0.47
/// normalise marker.
fn normalised_version(zip: &mut ZipArchive<File>) -> Option<u64> {
    let entry = zip.by_name("config.json").ok()?;
    // Its declared size may lie: a crafted entry inflates at most the cap (05 m2).
    let buf = read_all_capped(entry, MAX_READ_BYTES, 0).ok()?;
    let config: Value = serde_json::from_slice(&buf).ok()?;
    if config.get(crate::storage::NORMALISED_MARKER) != Some(&Value::Bool(true)) {
        return None;
    }
    config.get("schema_version")?.as_u64()
}

/// The newest snapshot holding an intact copy of the JSON file `rel`: a good stamp, or a copy
/// that opened without a stamp (the encryption authenticates it; a wrong stamp is never intact).
pub fn find_intact_copy(storage: &Storage, rel: &RelPath) -> Result<Option<Snapshot>> {
    for s in list(storage)? {
        // An unreadable zip (still syncing) is skipped.
        if let Ok(Some(v)) = read_entry(storage, &s.name, rel)
            && match integrity::check(&v) {
                StampState::Ok | StampState::Missing => true,
                StampState::Mismatch => false,
            }
        {
            return Ok(Some(s));
        }
    }
    Ok(None)
}

/// Fields of a user file that are never taken from a snapshot: a restore must not bring back
/// used recovery codes or an old PIN (review 7b M2).
const KEPT_USER_FIELDS: [&str; 2] = [crate::auth::PIN_FIELD, crate::auth::RECOVERY_FIELD];

/// A `school.json` to restore, with the highest `minAppVersion` that is known (M5 decision 114):
/// that of the file it replaces, of any snapshot, or what the data asks for. An older one would
/// let an older app write over data it does not know.
fn with_highest_min_version(storage: &Storage, mut value: Value) -> Result<Value> {
    let rel = RelPath::parse("school.json")?;
    let mut known: Vec<Value> = storage.read_json(&rel).ok().flatten().into_iter().collect();
    // Without a version on disk, a file that does not open may be what raised it.
    let lost = !(known.iter()).any(|v| v.get(app_version::MIN_APP_VERSION_FIELD).is_some());
    for s in list(storage)? {
        known.extend(read_entry(storage, &s.name, &rel).ok().flatten());
    }
    let mut versions: Vec<String> = known
        .iter()
        .filter_map(|v| v.get(app_version::MIN_APP_VERSION_FIELD)?.as_str())
        .map(|v| v.trim().to_owned())
        .collect();
    if crate::eindtermen::gebruik::needs_1_5(storage, lost)? {
        versions.push(crate::eindtermen::bestand::MIN_APP_VERSION.into());
    }
    if crate::beoordeling::folder_needs_1_6(storage, lost)? {
        versions.push(crate::beoordeling::MIN_APP_VERSION.into());
    }
    let highest = (versions.into_iter())
        .filter_map(|v| Some((app_version::parse(&v)?, v)))
        .max();
    if let (Some(school), Some((_, min))) = (value.as_object_mut(), highest)
        && app_version::below(school, &min)
    {
        school.insert(app_version::MIN_APP_VERSION_FIELD.into(), min.into());
    }
    Ok(value)
}

/// "Herstellen uit snapshot": writes the snapshot's copy of the JSON file `rel` back, as a
/// compare-and-swap update that only goes ahead while the file on disk still has a missing or
/// wrong stamp (a save through Maatwerk since the check is kept: error `conflict`; a file
/// deleted since is not recreated: error `not_found`). An entity
/// file gets a fresh `_meta` (rev = disk + 1, `updatedBy` = `user_id`), so edits started from
/// the old version are conflicts; user files keep their PIN fields from disk.
///
/// An encrypted file that does not open (ADR-0012 item 7) is replaced only while it still does
/// not open ([`Expect::Unreadable`]). Its `_meta.rev` follows the snapshot's. A user file keeps
/// the snapshot's PIN and recovery codes (none can be read from disk): removing them would let
/// anyone at the login screen claim the account (review 41b m1); the teacher can change the PIN.
pub fn restore_file(
    storage: &Storage,
    snapshot: &str,
    rel: &RelPath,
    user_id: Option<&str>,
    at: SystemTime,
) -> Result<()> {
    if rel.extension().as_deref() != Some("json") || rel.as_str().starts_with("snapshots/") {
        return Err(Error::InvalidPath {
            path: rel.to_string(),
            reason: "only data JSON files are restored",
        });
    }
    // A deleted message must stay deleted (user 2026-12-08, review 48 m5): messages are never
    // restored, and only the berichten commands write them.
    if crate::berichten::is_berichten_path(rel) {
        return Err(Error::InvalidArgument {
            message: concat!(
                "Berichten worden niet uit een snapshot teruggezet: een verwijderd bericht zou ",
                "dan terugkomen."
            )
            .into(),
        });
    }
    let value = read_entry(storage, snapshot, rel)?.ok_or_else(|| Error::NotFound {
        path: rel.to_string(),
    })?;
    let value = if rel.as_str() == "school.json" {
        with_highest_min_version(storage, value)?
    } else {
        value
    };
    let is_user = rel.as_str().starts_with("gebruikers/");
    if matches!(storage.read_bytes(rel), Err(Error::Tampered { .. })) {
        let Value::Object(obj) = value.clone() else {
            return crate::locks::unlocked(|| {
                storage
                    .write_json(rel, &value, Expect::Unreadable)
                    .map(drop)
            });
        };
        let entity = obj.get("_meta").and_then(|m| m.get("rev")).is_some();
        let next = if entity {
            stamp_meta(obj, Some(&value), user_id, at)
        } else {
            Value::Object(obj)
        };
        return crate::locks::unlocked(|| storage.write_json(rel, &next, Expect::Unreadable))
            .map(drop);
    }
    // A repair, not an edit: the edit locks do not apply (step 41). The rubric lock still does.
    crate::locks::unlocked(|| {
        storage.update(
            rel,
            || Value::Null,
            |_current, on_disk| {
                // Deleted since the check: not recreated (for a user, an account without a
                // PIN; review 1.0 m1).
                let Some(disk) = on_disk else {
                    return Err(Error::NotFound {
                        path: rel.to_string(),
                    });
                };
                if integrity::check(disk) == StampState::Ok {
                    return Err(Error::Conflict {
                        path: rel.to_string(),
                        updated_by: disk
                            .get("_meta")
                            .and_then(|m| m.get("updatedBy"))
                            .and_then(Value::as_str)
                            .map(str::to_owned),
                    });
                }
                let Value::Object(mut obj) = value.clone() else {
                    return Ok(value.clone());
                };
                if is_user {
                    for key in KEPT_USER_FIELDS {
                        match disk.get(key) {
                            Some(v) => obj.insert(key.into(), v.clone()),
                            None => obj.remove(key),
                        };
                    }
                }
                let entity = obj.get("_meta").and_then(|m| m.get("rev")).is_some();
                Ok(if entity {
                    stamp_meta(obj, Some(disk), user_id, at)
                } else {
                    Value::Object(obj)
                })
            },
        )
    })?;
    Ok(())
}

#[cfg(test)]
mod tests;
