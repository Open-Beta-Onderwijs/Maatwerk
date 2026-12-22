// SPDX-License-Identifier: AGPL-3.0-or-later

//! JSON and file storage in the shared data folder (reference `main.js` `fs:*` handlers,
//! `sync.js`). Spec: `docs/specs/storage-spec.md` (rows S01-S27, S37, S38).
//!
//! All methods block; callers on an async runtime use `spawn_blocking`.

pub(crate) mod atomic;
mod codec;
mod commit;
mod entity;
mod key_copies;

use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use base64::Engine as _;
use serde_json::Value;
use sha1::{Digest, Sha1};

pub(crate) use codec::encrypts;
pub use codec::{Codec, Entry};
pub(crate) use commit::default_lock_dir;
pub(crate) use entity::{iso_utc, stamp_meta};
pub use key_copies::{KeyCopy, cache_key_file, key_file_copy, restore_key_file};

use crate::error::{Error, Result};
use crate::integrity::{self, StampState};
use crate::jsonfmt::to_js_json;
use crate::paths::{DataDir, RelPath, is_year_name};

/// Photos, the school logo and the watermark (format v3, step 18; `fotos/` in v2).
pub(crate) const IMAGES_DIR: &str = "afbeeldingen";

/// Presence files `<userId>.json`: who is online (format v3; `users/` in v2).
pub(crate) const PRESENCE_DIR: &str = "aanwezigheid";

/// The `schema_version` of a data folder (ADR-0012, layout report Q1): encrypted, since step
/// 41b. Apps before 0.33 refuse it at start ("nieuwere versie").
pub(crate) const ENCRYPTED_VERSION: u64 = 4;

/// The `schema_version` from 1.3 on: vakcodes everywhere (M3 decision 65). A folder with
/// [`ENCRYPTED_VERSION`] opens too, to be migrated (`migrate_13`).
pub(crate) const SCHEMA_VERSION: u64 = 5;

/// Why a folder from before 0.47 does not open (decision 201): no migration code is left
/// (step 54b); Maatwerk 0.47 normalises such a folder.
pub const OLDER_FOLDER: &str = "Deze gegevensmap is van een oudere Maatwerk-versie en wordt niet \
     ondersteund. Open hem eerst met Maatwerk 0.47 om hem bij te werken.";

/// `config.json` field of a folder whose files all have the current shape (step 54, decision
/// 209): set by the 0.47 normalise run, by a new folder and by `maatwerk-cli encrypt`.
pub(crate) const NORMALISED_MARKER: &str = "genormaliseerd";

/// Entries of a folder with data: with one of these (or a year folder) and neither
/// `config.json` nor anything encrypted, the folder is from an older Maatwerk (plain; `fotos`
/// and `users` are v2 names), which is refused.
const DATA_MARKERS: [&str; 8] = [
    "gebruikers.json",
    "gebruikers",
    "school.json",
    "observaties",
    "opdrachten",
    "fotos",
    "users",
    "instellingen.json",
];

/// The largest photo, logo or watermark [`Storage::read_photo_data_url`] reads (review 18 m4;
/// the rapport takes a watermark up to the same 5 MB).
pub(crate) const MAX_PHOTO_BYTES: u64 = 5 * 1024 * 1024;

/// SHA-1 hex of the bytes (`hashContent`, S07). The CAS token; it is never stored.
pub fn hash_hex(bytes: &[u8]) -> String {
    Sha1::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// `opdrachten/<id>/<name>.typ`: the only text files the UI writes (`fs:writeTextFile`; backlog
/// n8; C14 opdracht folders). Keeps text writes away from the JSON files.
pub fn check_opdracht_typ_path(rel: &RelPath) -> Result<()> {
    let ok = rel
        .as_str()
        .strip_prefix("opdrachten/")
        .and_then(|rest| rest.split_once('/'))
        .is_some_and(|(id, name)| {
            crate::opdracht_images::check_opdracht_id(id).is_ok()
                && id != "images" // the v1 image folder
                && !name.contains('/')
                && rel.extension().as_deref() == Some("typ")
        });
    require(ok, rel, "expected opdrachten/<id>/<name>.typ")
}

/// `afbeeldingen/<name>.<image ext>`: where the UI saves photos and logos (`fs:savePhoto`;
/// backlog n8; `fotos/` before format v3).
/// Image types only, so the shared folder never receives a file that runs when opened (review
/// 6a M1).
pub fn check_photo_path(rel: &RelPath) -> Result<()> {
    let image = rel
        .extension()
        .is_some_and(|ext| crate::opdracht_images::IMAGE_EXTS.contains(&ext.as_str()));
    let ok = image
        && rel
            .as_str()
            .strip_prefix(IMAGES_DIR)
            .and_then(|r| r.strip_prefix('/'))
            .is_some_and(|name| !name.contains('/'));
    require(
        ok,
        rel,
        "expected afbeeldingen/<name> with an image extension",
    )
}

fn require(ok: bool, rel: &RelPath, reason: &'static str) -> Result<()> {
    if ok {
        Ok(())
    } else {
        Err(Error::InvalidPath {
            path: rel.to_string(),
            reason,
        })
    }
}

/// What a write expects to find on disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Expect<'a> {
    /// No check: overwrite whatever is there.
    Any,
    /// The file must not exist yet (S12: `cas` with `expectedHash` null).
    Missing,
    /// The file's current content must hash to this (S11).
    Hash(&'a str),
    /// The file must be there and not open: "Herstellen uit snapshot" over a file changed
    /// outside Maatwerk (ADR-0012 item 7). The only write that replaces such a file.
    Unreadable,
}

/// A JSON file read together with the hash of its bytes.
#[derive(Debug, Clone, PartialEq)]
pub struct Versioned {
    pub data: Value,
    pub hash: String,
}

/// Told about every write and delete this process makes, so the watcher does not report them
/// back as external changes (S18). All calls happen under the commit lock: an observer must not
/// call back into the [`Storage`].
pub trait WriteObserver: Send + Sync {
    /// Just before the rename or removal; followed by exactly one of the other three calls.
    fn will_change(&self, _rel: &RelPath) {}
    fn note_write(&self, rel: &RelPath, content: &[u8]);
    fn note_delete(&self, rel: &RelPath);
    /// The announced write or delete failed.
    fn change_failed(&self, _rel: &RelPath) {}
}

/// Handle on one data folder. Cheap to share behind an `Arc`; several handles on the same
/// folder in one process share the commit lock.
pub struct Storage {
    dir: DataDir,
    /// Logical to physical files: encrypted, or a new folder without a key yet.
    codec: Codec,
    commit: commit::CommitLock,
    observer: Option<Arc<dyn WriteObserver>>,
    /// Per-file queues for [`Storage::update`] (S25).
    update_locks: Mutex<HashMap<RelPath, Arc<Mutex<()>>>>,
    /// JSON files read with a missing or wrong `_meta.hash` (C19), until written again.
    stamps: Mutex<BTreeMap<String, StampState>>,
    /// Encrypted files that did not open since start (ADR-0012 item 7), until written again.
    tampered: Mutex<BTreeSet<String>>,
    /// Compared with `minAppVersion` in `school.json` ([`Storage::read_only`]).
    app_version: String,
    /// A gast is logged in (step 36): every write is refused, presence files excepted.
    guest: AtomicBool,
}

thread_local! {
    /// Set on this thread while a gast's "Kopieer naar…" writes as the teacher who gave their PIN
    /// ([`Storage::as_teacher`]).
    static AS_TEACHER: Cell<bool> = const { Cell::new(false) };
}

/// Presence files may be written by a gast ("Gast (<vak>)" for colleagues, step 36).
fn is_presence(rel: &RelPath) -> bool {
    rel.as_str()
        .split_once('/')
        .is_some_and(|(dir, _)| dir.eq_ignore_ascii_case(PRESENCE_DIR))
}

impl Storage {
    /// Opens (and creates) the data folder, with the commit lock in [`default_lock_dir`].
    /// Refuses a folder whose `schema_version` this build does not support (C1).
    pub fn open(data_dir: impl AsRef<Path>) -> Result<Storage> {
        Storage::open_with_lock_dir(data_dir, &default_lock_dir())
    }

    /// Makes the new folder `data_dir` encrypted and normalised ([`init_encrypted`]) and opens
    /// it: for tests and tools that start from nothing. Refuses a folder that has a
    /// `config.json` or key file.
    pub fn create_with_lock_dir(data_dir: impl AsRef<Path>, lock_dir: &Path) -> Result<Storage> {
        init_encrypted(data_dir.as_ref())?;
        Storage::open_with_lock_dir(data_dir, lock_dir)
    }

    pub fn open_with_lock_dir(data_dir: impl AsRef<Path>, lock_dir: &Path) -> Result<Storage> {
        let dir = DataDir::open(data_dir)?;
        let commit = commit::CommitLock::new(dir.root(), lock_dir)?;
        let mut storage = Storage {
            dir,
            codec: Codec::new_folder(),
            commit,
            observer: None,
            update_locks: Mutex::new(HashMap::new()),
            stamps: Mutex::new(BTreeMap::new()),
            tampered: Mutex::new(BTreeSet::new()),
            app_version: crate::app_version::APP_VERSION.to_owned(),
            guest: AtomicBool::new(false),
        };
        // `for_folder` runs `check_folder` first (review 1.0 n5: not twice per open).
        storage.codec = Codec::for_folder(storage.dir.root())?;
        Ok(storage)
    }

    /// How this folder maps logical to physical files (the watcher and direct readers use it).
    pub fn codec(&self) -> &Codec {
        &self.codec
    }

    pub fn set_observer(&mut self, observer: Arc<dyn WriteObserver>) {
        self.observer = Some(observer);
    }

    pub fn data_dir(&self) -> &DataDir {
        &self.dir
    }

    /// The version compared with `minAppVersion` (tests pretend to be an older or newer app).
    #[cfg(test)]
    pub(crate) fn set_app_version(&mut self, version: impl Into<String>) {
        self.app_version = version.into();
    }

    pub fn app_version(&self) -> &str {
        &self.app_version
    }

    /// `Some(minAppVersion)` when `school.json` asks for a newer app than this one (PLAN-2
    /// decision 5): every write is then refused with [`Error::ReadOnly`]. Read on each call, so a
    /// colleague's newer app raising the minimum takes effect without a restart. A missing,
    /// unreadable or corrupt `school.json` sets no limit (it may still be syncing).
    pub fn read_only(&self) -> Option<String> {
        let rel = RelPath::parse("school.json").ok()?;
        let bytes = self.read_bytes(&rel).ok()??;
        let school: Value = serde_json::from_slice(&bytes).ok()?;
        crate::app_version::required_version(&school, &self.app_version)
    }

    /// Step 36: a gast session makes this folder read-only for this app ([`Auth`] sets it at
    /// login and clears it at logout or another login).
    ///
    /// [`Auth`]: crate::auth::Auth
    pub(crate) fn set_guest(&self, guest: bool) {
        self.guest.store(guest, Ordering::SeqCst);
    }

    pub fn is_guest(&self) -> bool {
        self.guest.load(Ordering::SeqCst)
    }

    /// Refuses a write while a gast is logged in ([`Error::GuestReadOnly`]), unless this thread
    /// is inside [`Storage::as_teacher`].
    pub fn refuse_guest(&self) -> Result<()> {
        if self.is_guest() && !AS_TEACHER.with(Cell::get) {
            Err(Error::GuestReadOnly)
        } else {
            Ok(())
        }
    }

    /// Runs `f` with the gast guard lifted on this thread: "Kopieer naar…" writes the copy as the
    /// teacher who confirmed it with their PIN (step 36, decision 82). Nothing else may call it.
    pub(crate) fn as_teacher<T>(&self, f: impl FnOnce() -> Result<T>) -> Result<T> {
        struct Reset(bool);
        impl Drop for Reset {
            fn drop(&mut self) {
                AS_TEACHER.with(|c| c.set(self.0));
            }
        }
        let _reset = Reset(AS_TEACHER.with(|c| c.replace(true)));
        f()
    }

    fn check_writable(&self, rel: &RelPath) -> Result<()> {
        if !is_presence(rel) {
            self.refuse_guest()?;
        }
        match self.read_only() {
            Some(min_version) => Err(Error::ReadOnly {
                min_version,
                app_version: self.app_version.clone(),
            }),
            None => Ok(()),
        }
    }

    #[cfg(test)]
    pub(crate) fn set_lock_timeout(&mut self, timeout: std::time::Duration) {
        self.commit.timeout = timeout;
    }

    /// How the plain log names the logical file `rel` (review 1.0 m7): an encrypted file by its
    /// physical name as on disk, so no student id of a logical name (`scores/<vak>/<id>.json`)
    /// lands in a log; without a key yet, by a short hash of the name. Folder names stay (they
    /// are plain on disk too); a file that stays plain keeps its logical path.
    pub(crate) fn log_path(&self, rel: &str) -> String {
        if !encrypts(rel) {
            return rel.to_owned();
        }
        if let Ok(logical) = RelPath::parse(rel)
            && let Ok(physical) = self.codec.physical(&logical)
        {
            return physical.to_string();
        }
        use sha2::{Digest, Sha256};
        let (parent, name) = rel.rsplit_once('/').unwrap_or(("", rel));
        let short: String = Sha256::digest(name.as_bytes())
            .iter()
            .take(6)
            .map(|b| format!("{b:02x}"))
            .collect();
        if parent.is_empty() {
            format!("#{short}")
        } else {
            format!("{parent}/#{short}")
        }
    }

    /// C19: remembers a JSON file whose stamp is missing or wrong (logged once), forgets it when
    /// the stamp is good.
    fn note_stamp(&self, rel: &str, value: &Value) {
        let state = integrity::check(value);
        let mut stamps = self.stamps.lock().unwrap_or_else(|p| p.into_inner());
        if state == StampState::Ok {
            stamps.remove(rel);
        } else if stamps.insert(rel.to_owned(), state) != Some(state) {
            tracing::warn!(path = %self.log_path(rel), ?state, "changed outside Maatwerk");
        }
    }

    /// JSON files read with a missing or wrong stamp since start (C19), sorted by path.
    #[cfg(test)]
    pub(crate) fn stamp_issues(&self) -> Vec<(String, StampState)> {
        let stamps = self.stamps.lock().unwrap_or_else(|p| p.into_inner());
        stamps.iter().map(|(k, v)| (k.clone(), *v)).collect()
    }

    /// Remembers (logged once) or forgets an encrypted file that does not open.
    fn note_tampered(&self, rel: &str, tampered: bool) {
        let mut set = self.tampered.lock().unwrap_or_else(|p| p.into_inner());
        if !tampered {
            set.remove(rel);
        } else if set.insert(rel.to_owned()) {
            tracing::warn!(
                path = %self.log_path(rel),
                "encrypted file does not open: changed outside Maatwerk"
            );
        }
    }

    /// Encrypted files that did not open since start, sorted by logical path ("Gewijzigd buiten
    /// Maatwerk", ADR-0012 item 7). Listings skip them; writes to them are refused.
    pub fn tampered_files(&self) -> Vec<String> {
        let set = self.tampered.lock().unwrap_or_else(|p| p.into_inner());
        set.iter().cloned().collect()
    }

    /// "Accepteren": re-stamps the file as it is now (C19). A missing file is fine.
    pub fn accept_stamp(&self, rel: &RelPath) -> Result<()> {
        let Some(current) = self.read_json_versioned(rel)? else {
            let mut stamps = self.stamps.lock().unwrap_or_else(|p| p.into_inner());
            stamps.remove(rel.as_str());
            return Ok(());
        };
        self.write_json(rel, &current.data, Expect::Hash(&current.hash))?;
        Ok(())
    }

    // ── Reads ────────────────────────────────────────────────────────────────

    /// Raw bytes, `None` if missing (`readWithHash`, S07). A sharing error is retried (4a m6).
    /// In an encrypted folder: the decrypted content, [`Error::Tampered`] if it does not open.
    pub fn read_bytes(&self, rel: &RelPath) -> Result<Option<Vec<u8>>> {
        let path = self.physical_path(rel)?;
        match atomic::read_retrying(&path) {
            Ok(bytes) => {
                let opened = self.codec.open(rel, bytes);
                self.note_tampered(rel.as_str(), matches!(opened, Err(Error::Tampered { .. })));
                opened.map(Some)
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                self.note_tampered(rel.as_str(), false);
                Ok(None)
            }
            Err(e) => Err(Error::io(rel.as_str(), e)),
        }
    }

    /// The absolute path of the physical file behind the logical `rel`, through the path guard.
    pub(crate) fn physical_path(&self, rel: &RelPath) -> Result<PathBuf> {
        self.dir.resolve(&self.codec.physical(rel)?)
    }

    /// Parsed JSON; `None` if missing, [`Error::CorruptJson`] if it does not parse (S08 with
    /// the C-change: missing and corrupt are distinguished).
    pub fn read_json(&self, rel: &RelPath) -> Result<Option<Value>> {
        Ok(self.read_json_versioned(rel)?.map(|v| v.data))
    }

    /// Parsed JSON and the hash of its bytes (S09).
    pub fn read_json_versioned(&self, rel: &RelPath) -> Result<Option<Versioned>> {
        let Some(bytes) = self.read_bytes(rel)? else {
            return Ok(None);
        };
        let data = parse_json(rel, &bytes)?;
        self.note_stamp(rel.as_str(), &data);
        Ok(Some(Versioned {
            data,
            hash: hash_hex(&bytes),
        }))
    }

    /// UTF-8 text, `None` if missing. Invalid UTF-8 is replaced, as Node's
    /// `'utf8'` decoding does.
    pub fn read_text(&self, rel: &RelPath) -> Result<Option<String>> {
        Ok(self
            .read_bytes(rel)?
            .map(|b| String::from_utf8_lossy(&b).into_owned()))
    }

    /// Every `*.json` directly in `dir` that parses and is not `null`, sorted by file name
    /// (`fs:readAllJson`; NTFS order, the same on every platform: the order feeds float sums).
    /// Unparsable files, folders and links are skipped; a missing folder gives an empty list.
    /// Invalid UTF-8 is decoded with replacement characters, as `read_json` does (review 4a n7;
    /// the reference skipped the file, quirks.md).
    pub fn read_all_json(&self, dir: &RelPath) -> Result<Vec<Value>> {
        Ok(self.json_files(dir)?.into_iter().map(|(_, v)| v).collect())
    }

    /// The files [`Self::read_json`] would give one by one, with their names: one call for a
    /// folder of records (score files, Step 7c). Invalid UTF-8 as in [`Self::read_all_json`].
    pub fn read_all_json_named(&self, dir: &RelPath) -> Result<Vec<(String, Value)>> {
        self.json_files(dir)
    }

    /// [`Self::read_all_json_named`] and how many `*.json` files were skipped because they could
    /// not be read, opened or parsed (a `null` file is not counted): a caller that must fail
    /// closed sees what it missed (review 1.0 m16).
    pub(crate) fn read_all_json_counted(
        &self,
        dir: &RelPath,
    ) -> Result<(Vec<(String, Value)>, usize)> {
        let skipped = std::cell::Cell::new(0);
        let files = self.json_files_counting(dir, &|| skipped.set(skipped.get() + 1))?;
        Ok((files, skipped.get()))
    }

    fn json_files(&self, dir: &RelPath) -> Result<Vec<(String, Value)>> {
        self.json_files_counting(dir, &|| {})
    }

    fn json_files_counting(&self, dir: &RelPath, skip: &dyn Fn()) -> Result<Vec<(String, Value)>> {
        let path = self.dir.resolve(dir)?;
        let entries = match fs::read_dir(&path) {
            Ok(entries) => entries,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
            Err(e) => return Err(Error::io(dir.as_str(), e)),
        };
        let mut out = vec![];
        for entry in entries {
            let entry = entry.map_err(|e| Error::io(dir.as_str(), e))?;
            let physical = entry.file_name();
            let Some(physical) = physical.to_str() else {
                continue;
            };
            // Conflict copies and foreign files are not records (layout report Q6).
            let Entry::File(name) = self.codec.entry(dir.as_str(), physical) else {
                continue;
            };
            if !name.ends_with(".json") {
                continue;
            }
            match entry.file_type() {
                Ok(t) if t.is_file() => {}
                _ => continue,
            }
            let Ok(bytes) = atomic::read_retrying(&entry.path()) else {
                skip();
                continue;
            };
            let Ok(rel) = dir.join(&name) else {
                skip();
                continue;
            };
            // Skipped like an unparsable file, and remembered for the "gewijzigd buiten
            // Maatwerk" notice (ADR-0012 item 7).
            let bytes = match self.codec.open(&rel, bytes) {
                Ok(bytes) => {
                    self.note_tampered(rel.as_str(), false);
                    bytes
                }
                Err(Error::Tampered { .. }) => {
                    self.note_tampered(rel.as_str(), true);
                    skip();
                    continue;
                }
                Err(e) => {
                    skip();
                    // `e` names the logical path: the log gets the physical one (m7).
                    let kind = match e {
                        Error::KeyFile { .. } => "the data folder has no key file yet",
                        _ => "does not open",
                    };
                    tracing::warn!(path = %self.log_path(rel.as_str()), "{kind}");
                    continue;
                }
            };
            let text = String::from_utf8_lossy(&bytes);
            match serde_json::from_str::<Value>(&text) {
                Ok(Value::Null) => {}
                Err(_) => skip(),
                Ok(v) => {
                    self.note_stamp(&format!("{}/{name}", dir.as_str()), &v);
                    out.push((name, v));
                }
            }
        }
        // Not directory order: APFS and ext4 differ from NTFS, and the order feeds float sums
        // (a year average over the exams), so macOS got another last digit (step 38 CI).
        out.sort_by(|a, b| a.0.cmp(&b.0));
        Ok(out)
    }

    /// Names of the entries directly in `dir` that are files (`dirs: false`) or folders
    /// (`dirs: true`), sorted by name (the same on every platform). Links and non-UTF-8 names are
    /// skipped; a missing folder gives an empty list.
    pub(crate) fn list_dir(&self, dir: &RelPath, dirs: bool) -> Result<Vec<String>> {
        let path = self.dir.resolve(dir)?;
        let entries = match fs::read_dir(&path) {
            Ok(entries) => entries,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
            Err(e) => return Err(Error::io(dir.as_str(), e)),
        };
        let mut out = vec![];
        for entry in entries {
            let entry = entry.map_err(|e| Error::io(dir.as_str(), e))?;
            let wanted = entry
                .file_type()
                .is_ok_and(|t| if dirs { t.is_dir() } else { t.is_file() });
            let Some(name) = entry.file_name().into_string().ok().filter(|_| wanted) else {
                continue;
            };
            if dirs {
                out.push(name);
            } else if let Entry::File(name) = self.codec.entry(dir.as_str(), &name) {
                out.push(name);
            }
        }
        out.sort();
        Ok(out)
    }

    /// Year folders (`YYYY-YYYY`), newest first; empty on any error (`fs:listYears`).
    pub fn list_years(&self) -> Vec<String> {
        self.try_list_years().unwrap_or_default()
    }

    /// [`Self::list_years`], but an unreadable data folder is an error: for checks that must
    /// fail closed (the rubric guard, review 21 m2).
    pub(crate) fn try_list_years(&self) -> Result<Vec<String>> {
        let entries =
            fs::read_dir(self.dir.root()).map_err(|e| Error::io("(de gegevensmap)", e))?;
        let mut years: Vec<String> = entries
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| is_year_name(n))
            .collect();
        years.sort_by(|a, b| b.cmp(a));
        Ok(years)
    }

    /// `data:<mime>;base64,...`, `None` if missing or unreadable (`fs:readPhotoAsDataUrl`).
    pub fn read_photo_data_url(&self, rel: &RelPath) -> Result<Option<String>> {
        // Review 18 m4: not read whole when it is over the cap (the watermark loads at start).
        let too_big =
            fs::metadata(self.physical_path(rel)?).is_ok_and(|m| m.len() > MAX_PHOTO_BYTES);
        if too_big {
            let path = self.log_path(rel.as_str());
            tracing::warn!("{path}: larger than {MAX_PHOTO_BYTES} bytes, not shown");
            return Ok(None);
        }
        let Ok(Some(bytes)) = self.read_bytes(rel) else {
            return Ok(None);
        };
        let mime = match rel.extension().as_deref() {
            Some("png") => "image/png",
            Some("svg") => "image/svg+xml",
            Some("gif") => "image/gif",
            Some("webp") => "image/webp",
            _ => "image/jpeg",
        };
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        Ok(Some(format!("data:{mime};base64,{b64}")))
    }

    // ── Writes ───────────────────────────────────────────────────────────────

    /// Writes `JSON.stringify(value, null, 2)` plus a newline (C13) atomically if the file
    /// matches `expect`; returns the hash of what was written (S10-S12). An object gets a fresh
    /// `_meta.hash` (C19). The check and the rename run under the commit lock, so no write from
    /// this PC can land in between (S37).
    ///
    /// A rubric must be valid and may not break its lock; the first rubric or PO observatie
    /// raises `minAppVersion` first (`rubrics::guard_write`, step 21).
    pub fn write_json(&self, rel: &RelPath, value: &Value, expect: Expect<'_>) -> Result<String> {
        crate::rubrics::guard_write(self, rel, value, expect)?;
        let (stamped, text) = integrity::stamped_text(value);
        // The rubric's lock and the edit locks (step 41) are checked under the commit lock
        // (review 21 m3).
        self.commit_bytes_checked(rel, text.as_bytes(), expect, true, || {
            crate::rubrics::guard_under_lock(self, rel, value, expect)?;
            crate::locks::guard_write(self, rel, value)
        })?;
        let value = stamped;
        self.note_stamp(rel.as_str(), &value);
        Ok(hash_hex(text.as_bytes()))
    }

    /// Atomic text write if the file matches `expect` (opdracht `.typ` files; C17 passes the
    /// hash the editor loaded). Returns the hash of what was written.
    pub fn write_text(&self, rel: &RelPath, content: &str, expect: Expect<'_>) -> Result<String> {
        self.commit_bytes(rel, content.as_bytes(), expect, true)?;
        Ok(hash_hex(content.as_bytes()))
    }

    /// Writes bytes atomically if the file matches `expect` (opdracht images, printed PDFs).
    pub(crate) fn write_bytes(
        &self,
        rel: &RelPath,
        bytes: &[u8],
        expect: Expect<'_>,
    ) -> Result<()> {
        self.commit_bytes(rel, bytes, expect, true)
    }

    /// Decodes base64 and writes the bytes (`fs:savePhoto`). Atomic, unlike the reference; not
    /// reported to the watcher (`afbeeldingen/` is not watched).
    pub fn save_photo(&self, rel: &RelPath, base64_data: &str) -> Result<()> {
        let bytes = decode_base64_lenient(base64_data)?;
        self.commit_bytes(rel, &bytes, Expect::Any, false)
    }

    /// Whether the file matches `expect` now (the commit checks it again under the lock).
    pub(crate) fn expect_holds(&self, rel: &RelPath, expect: Expect<'_>) -> Result<bool> {
        if expect == Expect::Any {
            return Ok(true);
        }
        Ok(expect_holds_on(&self.current(rel)?, expect))
    }

    /// The file's plain content now; a tampered file is [`Current::Unreadable`].
    fn current(&self, rel: &RelPath) -> Result<Current> {
        match self.read_bytes(rel) {
            Ok(Some(bytes)) => Ok(Current::Plain(bytes)),
            Ok(None) => Ok(Current::Missing),
            Err(Error::Tampered { .. }) => Ok(Current::Unreadable),
            Err(e) => Err(e),
        }
    }

    fn commit_bytes(
        &self,
        rel: &RelPath,
        bytes: &[u8],
        expect: Expect<'_>,
        note: bool,
    ) -> Result<()> {
        self.commit_bytes_checked(rel, bytes, expect, note, || Ok(()))
    }

    /// [`Self::commit_bytes`] with `check` run under the commit lock, after the CAS check and
    /// before the rename. `check` may only read (a write would wait for the lock it holds).
    fn commit_bytes_checked(
        &self,
        rel: &RelPath,
        bytes: &[u8],
        expect: Expect<'_>,
        note: bool,
        check: impl FnOnce() -> Result<()>,
    ) -> Result<()> {
        let path = self.physical_path(rel)?;
        self.check_writable(rel)?;
        let sealed = self.codec.seal(rel, bytes)?;
        // The temp file is written before the commit lock, so the lock covers only the check
        // and the rename (plus its retries and fallback, which are part of the rename).
        let tmp =
            atomic::TempFile::write(&path, &sealed).map_err(|e| Error::io(rel.as_str(), e))?;
        let _guard = self.commit.acquire(rel.as_str())?;
        // Encrypted: the current content is read for every write, to skip an unchanged one (a
        // fresh nonce would change every byte and wake every PC's watcher and OneDrive).
        let encrypted = self.codec.is_encrypted() && encrypts(rel.as_str());
        let current = if encrypted || expect != Expect::Any {
            self.current(rel)?
        } else {
            Current::Missing
        };
        // A file that does not open stays read-only until it is restored (ADR-0012 item 7). A
        // photo may be replaced by a new upload (photos are not in the snapshots' restore).
        if matches!(current, Current::Unreadable) && expect != Expect::Unreadable && !is_photo(rel)
        {
            return Err(Error::Tampered {
                path: rel.to_string(),
                reason: "read-only until restored from a snapshot".into(),
            });
        }
        if !expect_holds_on(&current, expect) {
            return Err(Error::Conflict {
                path: rel.to_string(),
                updated_by: None,
            });
        }
        check()?;
        if encrypted && matches!(&current, Current::Plain(old) if old.as_slice() == bytes) {
            return Ok(());
        }
        let observer = self.observer.as_ref().filter(|_| note);
        if let Some(observer) = observer {
            observer.will_change(rel);
        }
        // An encrypted file is never written in place (review 1.0 m3): torn, it would read as
        // tampered on every PC.
        let result = tmp.commit(&path, (!encrypted).then_some(sealed.as_slice()));
        if let Some(observer) = observer {
            match &result {
                Ok(()) => observer.note_write(rel, bytes),
                Err(_) => observer.change_failed(rel),
            }
        }
        if result.is_ok() {
            self.note_tampered(rel.as_str(), false);
        }
        result.map_err(|e| Error::io(rel.as_str(), e))
    }

    /// Removes the file; a missing file is fine (S19). Reported to the watcher (S18). A rubric in
    /// use is refused (`rubrics::guard_delete`).
    pub fn delete(&self, rel: &RelPath) -> Result<()> {
        let path = self.physical_path(rel)?;
        self.check_writable(rel)?;
        let _guard = self.commit.acquire(rel.as_str())?;
        // Under the lock: no PO from this PC can start using the rubric meanwhile (21 m3), and
        // nothing can start depending on what goes (edit locks, step 41).
        crate::rubrics::guard_delete(self, rel)?;
        crate::locks::guard_delete(self, rel)?;
        if let Some(observer) = &self.observer {
            observer.will_change(rel);
        }
        let result = match atomic::remove_retrying(&path) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        };
        if let Some(observer) = &self.observer {
            match &result {
                Ok(()) => observer.note_delete(rel),
                Err(_) => observer.change_failed(rel),
            }
        }
        result.map_err(|e| Error::io(rel.as_str(), e))
    }

    /// Removes the folder if it is empty. `Ok(false)` if it is missing; an error if it is not
    /// empty or locked.
    pub(crate) fn remove_empty_dir(&self, rel: &RelPath) -> Result<bool> {
        let path = self.dir.resolve(rel)?;
        self.check_writable(rel)?;
        match fs::remove_dir(&path) {
            Ok(()) => Ok(true),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(Error::io(rel.as_str(), e)),
        }
    }

    /// `mkdir -p` (`fs:ensureDir`).
    pub(crate) fn ensure_dir(&self, rel: &RelPath) -> Result<PathBuf> {
        let path = self.dir.resolve(rel)?;
        // A gast creates nothing (step 36, review m1), nor does an app that must be read-only
        // (`minAppVersion`, review 1.0 n8); a missing folder reads as empty anyway.
        if self.refuse_guest().is_err() || self.read_only().is_some() {
            return Ok(path);
        }
        fs::create_dir_all(&path).map_err(|e| Error::io(rel.as_str(), e))?;
        Ok(path)
    }

    /// The keys of the school's secties (`vakken::model::sectie_keys`). A `school.json` that
    /// cannot be read (still syncing) gives the default ones.
    pub(crate) fn sectie_keys(&self) -> Result<Vec<String>> {
        let school = self
            .read_json(&RelPath::parse("school.json")?)
            .unwrap_or_else(|e| {
                tracing::warn!("school.json unreadable, the default secties used: {e}");
                None
            });
        Ok(crate::vakken::model::sectie_keys(school.as_ref()))
    }

    /// Creates `<year>/exams`, `<year>/groups`, `<year>/scores/<sectie>` (`fs:ensureYear`).
    /// Unlike the reference, `year` must look like `2025-2026`.
    pub fn ensure_year(&self, year: &str) -> Result<PathBuf> {
        if !is_year_name(year) {
            return Err(Error::InvalidArgument {
                message: format!("not a school year: {year:?}"),
            });
        }
        let year_rel = RelPath::parse(year)?;
        self.ensure_dir(&year_rel.join("exams")?)?;
        self.ensure_dir(&year_rel.join("groups")?)?;
        for sectie in self.sectie_keys()? {
            self.ensure_dir(&year_rel.join(&format!("scores/{sectie}"))?)?;
        }
        self.dir.resolve(&year_rel)
    }

    /// First-run setup (`seedInitialData`, `main.js:965-1003`) in the current format, for a new
    /// folder only: the key file and `config.json` ([`init_encrypted`], step 41b), then the admin
    /// account through the encrypted codec. Every open also makes the `afbeeldingen/` and
    /// `opdrachten/` folders. `lib.typ` lives in each opdracht folder (C14).
    ///
    /// New means nothing of a school is there: no `config.json`, no key file or its copy, no
    /// encrypted names, no users and no years. A folder with any of these is one that is still
    /// syncing (OneDrive downloads in no fixed order), so nothing is written into it: a local
    /// `config.json` or admin would meet the real one as a conflict pair, and a seeded admin
    /// has no PIN (review 1.0 M2). The shell calls this only for a folder the teacher confirmed
    /// as new (review 1.0 M1, [`crate::data_location::may_seed`]).
    pub fn seed_initial_data(&mut self) -> Result<()> {
        if self.is_new_folder()? && !self.codec.is_encrypted() && self.refuse_guest().is_ok() {
            let root = self.dir.root();
            init_encrypted(root)?;
            self.codec = Codec::for_folder(root)?;
            self.seed_school()?;
            self.seed_admin()?;
        }
        self.ensure_folders()
    }

    /// The `afbeeldingen/` and `opdrachten/` folders, made on every open of a school's folder.
    pub fn ensure_folders(&self) -> Result<()> {
        self.ensure_dir(&RelPath::parse(IMAGES_DIR)?)?;
        self.ensure_dir(&RelPath::parse("opdrachten")?)?;
        Ok(())
    }

    /// Whether the folder holds nothing of a school yet ([`Self::seed_initial_data`]).
    fn is_new_folder(&self) -> Result<bool> {
        let root = self.dir.root();
        let has_users = self
            .list_dir(&RelPath::parse("gebruikers")?, false)?
            .iter()
            .any(|f| f.ends_with(".json"));
        Ok(!has_users
            && self.list_years().is_empty()
            && !root.join("config.json").exists()
            && !root.join(crate::vault::KEY_FILE).exists()
            && !root.join("snapshots").join(crate::vault::KEY_FILE).exists()
            && !key_copies::has_vault_names(root))
    }

    /// `school.json` with the folder floor `minAppVersion` (decision 228, review 1.0 m31): an
    /// app older than 0.47 may not write the pre-0.47 shapes into a new folder. First, so no
    /// older app writes before the floor is there.
    fn seed_school(&self) -> Result<()> {
        let rel = RelPath::parse("school.json")?;
        let mut school = serde_json::Map::new();
        school.insert(
            crate::app_version::MIN_APP_VERSION_FIELD.into(),
            crate::app_version::FOLDER_MIN_APP_VERSION.into(),
        );
        let school = stamp_meta(school, None, None, std::time::SystemTime::now());
        match self.write_json(&rel, &school, Expect::Missing) {
            Ok(_) | Err(Error::Conflict { .. }) => Ok(()), // already there (maybe another PC)
            Err(e) => Err(e),
        }
    }

    fn seed_admin(&self) -> Result<()> {
        let users = RelPath::parse("gebruikers/admin.json")?;
        let admin = serde_json::json!({
            "id": "admin",
            "voornaam": "Administrator",
            "tussenvoegsel": "",
            "achternaam": "",
            "afkorting": "ADM",
            "vakken": self.sectie_keys()?,
            "kleur": "#c0392b",
            "foto": null,
            "isAdmin": true,
            "actief": true
        });
        let Value::Object(admin) = admin else {
            unreachable!()
        };
        let admin = stamp_meta(admin, None, None, std::time::SystemTime::now());
        match self.write_json(&users, &admin, Expect::Missing) {
            Ok(_) | Err(Error::Conflict { .. }) => Ok(()), // already there (maybe another PC)
            Err(e) => Err(e),
        }
    }
}

/// Every file below `root` as a sorted posix relative path; links are not followed. A file or
/// folder whose name is not valid Unicode is skipped ([`walk_all_with_skipped`] names them).
pub(crate) fn walk_all(root: &Path) -> io::Result<Vec<String>> {
    Ok(walk_all_with_skipped(root)?.0)
}

/// [`walk_all`], and the entries it skipped because their name is not valid Unicode (with
/// replacement characters, sorted): validate lists them (review 1.0 n26).
pub(crate) fn walk_all_with_skipped(root: &Path) -> io::Result<(Vec<String>, Vec<String>)> {
    fn rec(
        dir: &Path,
        prefix: &str,
        out: &mut Vec<String>,
        skipped: &mut Vec<String>,
    ) -> io::Result<()> {
        let entries = match fs::read_dir(dir) {
            Ok(e) => e,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(e),
        };
        let join = |name: &str| {
            if prefix.is_empty() {
                name.to_owned()
            } else {
                format!("{prefix}/{name}")
            }
        };
        for entry in entries {
            let entry = entry?;
            let name = match entry.file_name().into_string() {
                Ok(name) => name,
                Err(raw) => {
                    skipped.push(join(&raw.to_string_lossy()));
                    continue;
                }
            };
            let rel = join(&name);
            let t = entry.file_type()?;
            if t.is_dir() {
                rec(&entry.path(), &rel, out, skipped)?;
            } else if t.is_file() {
                out.push(rel);
            }
        }
        Ok(())
    }
    let (mut out, mut skipped) = (Vec::new(), Vec::new());
    rec(root, "", &mut out, &mut skipped)?;
    out.sort();
    skipped.sort();
    Ok((out, skipped))
}

/// Makes the new folder `root` encrypted: the key file ([`create_key_file`]), then `config.json`
/// with [`ENCRYPTED_VERSION`] and [`NORMALISED_MARKER`] (a new folder has nothing older in it;
/// the marker last). Refuses a folder that already has either file.
pub fn init_encrypted(root: &Path) -> Result<()> {
    let dir = DataDir::open(root)?;
    if dir.resolve(&RelPath::parse("config.json")?)?.exists() {
        return Err(Error::InvalidArgument {
            message: "config.json already exists".into(),
        });
    }
    create_key_file(root)?;
    let config = RelPath::parse("config.json")?;
    let (_, text) = integrity::stamped_text(&serde_json::json!({
        "schema_version": ENCRYPTED_VERSION,
        NORMALISED_MARKER: true,
    }));
    atomic::write_atomic(&dir.resolve(&config)?, text.as_bytes())
        .map_err(|e| Error::io("config.json", e))
}

/// Writes `sleutels.json` with a fresh school key under this build's KEK, and its second copy
/// `snapshots/sleutels.json` (same bytes, layout report section 5); returns the codec. Refuses
/// when `sleutels.json` exists: a new key would orphan every file under the old one.
pub(crate) fn create_key_file(root: &Path) -> Result<Codec> {
    create_key_file_with(root, &crate::vault::Kek::builtin())
}

/// [`create_key_file`] under another KEK (the developer tools, key from `.env`).
pub(crate) fn create_key_file_with(root: &Path, kek: &crate::vault::Kek) -> Result<Codec> {
    use crate::vault::{KEY_FILE, KeyFile};
    let dir = DataDir::open(root)?;
    let main = dir.resolve(&RelPath::parse(KEY_FILE)?)?;
    let copy = dir.resolve(&RelPath::parse(&format!("snapshots/{KEY_FILE}"))?)?;
    // A copy without the main file is a lost key, to be restored, never replaced (review 41b
    // M1: a new key here would overwrite the last copy of the real one).
    if main.exists() || copy.exists() {
        return Err(Error::KeyFile {
            message: format!("{KEY_FILE} or its copy in snapshots already exists"),
        });
    }
    let school_id = uuid::Uuid::new_v4().to_string();
    let key_error = |e: &dyn std::fmt::Display| Error::KeyFile {
        message: e.to_string(),
    };
    let (file, _) = KeyFile::create(kek, &school_id).map_err(|e| key_error(&e))?;
    let json = serde_json::to_value(&file).map_err(|e| key_error(&e))?;
    let bytes = to_js_json(&json);
    // The main file first: a crash before the copy leaves a usable key (the copy is checked
    // above).
    atomic::write_atomic(&main, bytes.as_bytes()).map_err(|e| Error::io(KEY_FILE, e))?;
    atomic::write_atomic(&copy, bytes.as_bytes()).map_err(|e| Error::io("snapshots", e))?;
    Codec::from_key_file_with(root, kek)
}

/// A file's content as a write finds it under the commit lock.
enum Current {
    Missing,
    Plain(Vec<u8>),
    /// Encrypted and does not open: matches no hash; only `Expect::Unreadable` (a restore) and a
    /// photo upload replace it.
    Unreadable,
}

fn expect_holds_on(current: &Current, expect: Expect<'_>) -> bool {
    match (expect, current) {
        (Expect::Any, _) => true,
        (Expect::Missing, Current::Missing) => true,
        (Expect::Hash(h), Current::Plain(bytes)) => hash_hex(bytes) == h,
        (Expect::Unreadable, Current::Unreadable) => true,
        _ => false,
    }
}

/// A gebruiker photo in `afbeeldingen/` (the folder's other files stay plain and never fail).
fn is_photo(rel: &RelPath) -> bool {
    rel.as_str()
        .split_once('/')
        .is_some_and(|(dir, _)| dir.eq_ignore_ascii_case(IMAGES_DIR))
}

/// C1 (step 54b): whether this build opens the data folder `root`, from what is on disk.
///
/// - `config.json` with [`ENCRYPTED_VERSION`] or [`SCHEMA_VERSION`] and [`NORMALISED_MARKER`]: yes.
/// - An older version, none, or one of these without the marker: [`Error::UnsupportedFolder`]
///   ([`OLDER_FOLDER`]); a newer or odd one: [`Error::UnsupportedSchema`].
/// - No readable `config.json`: an encrypted folder that has not synced it yet (a key file, its
///   copy or encrypted names) opens, so does a new, empty folder; a folder with data and nothing
///   encrypted is an older, plain one.
pub(crate) fn check_folder(root: &Path) -> Result<()> {
    // Through the capped reader, with the sharing retry (review 1.0 M13, 02 m2): OneDrive may be
    // replacing it at this moment.
    let config = match atomic::read_retrying(&root.join("config.json")) {
        Ok(bytes) => serde_json::from_slice::<Value>(&bytes).ok(),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(Error::io("config.json", e)),
    };
    let Some(config) = config else {
        let encrypted = root.join(crate::vault::KEY_FILE).is_file()
            || root
                .join("snapshots")
                .join(crate::vault::KEY_FILE)
                .is_file()
            || key_copies::has_vault_names(root);
        let has_data = DATA_MARKERS.iter().any(|m| root.join(m).exists())
            || fs::read_dir(root).is_ok_and(|entries| {
                entries.flatten().any(|e| {
                    e.file_type().is_ok_and(|t| t.is_dir())
                        && is_year_name(&e.file_name().to_string_lossy())
                })
            });
        return if !encrypted && has_data {
            Err(Error::UnsupportedFolder)
        } else {
            Ok(())
        };
    };
    match config.get("schema_version") {
        None | Some(Value::Null) => Err(Error::UnsupportedFolder),
        Some(Value::Number(n)) => match n.as_u64() {
            Some(ENCRYPTED_VERSION | SCHEMA_VERSION)
                if config.get(NORMALISED_MARKER) == Some(&Value::Bool(true)) =>
            {
                Ok(())
            }
            Some(v) if v <= SCHEMA_VERSION => Err(Error::UnsupportedFolder),
            _ => Err(Error::UnsupportedSchema {
                found: n.to_string(),
            }),
        },
        Some(other) => Err(Error::UnsupportedSchema {
            found: other.to_string(),
        }),
    }
}

fn parse_json(rel: &RelPath, bytes: &[u8]) -> Result<Value> {
    // Node decodes with replacement characters, then JSON.parse; a BOM is a parse error there
    // as it is here.
    let text = String::from_utf8_lossy(bytes);
    serde_json::from_str(&text).map_err(|e| Error::CorruptJson {
        path: rel.to_string(),
        message: e.to_string(),
        hash: hash_hex(bytes),
    })
}

/// Standard base64 with padding.
pub fn encode_base64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// Node's `Buffer.from(s, 'base64')` is lenient: whitespace and missing padding are fine, and
/// the URL-safe alphabet is accepted.
pub fn decode_base64_lenient(s: &str) -> Result<Vec<u8>> {
    use base64::engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig};
    let cleaned: String = s
        .chars()
        .filter(|c| !c.is_whitespace())
        .map(|c| match c {
            '-' => '+',
            '_' => '/',
            c => c,
        })
        .collect();
    let cleaned = cleaned.trim_end_matches('=');
    let engine = GeneralPurpose::new(
        &base64::alphabet::STANDARD,
        GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::RequireNone),
    );
    engine.decode(cleaned).map_err(|e| Error::InvalidArgument {
        message: format!("invalid base64: {e}"),
    })
}

/// The local session file (`<app config dir>/session.json`, `fs:readLocalSession` /
/// `fs:writeLocalSession`): per PC and teacher, outside the shared folder.
pub struct LocalSession {
    path: PathBuf,
}

impl LocalSession {
    pub fn new(path: impl Into<PathBuf>) -> LocalSession {
        LocalSession { path: path.into() }
    }

    /// `None` if missing or unparsable, as the reference.
    pub fn read(&self) -> Option<Value> {
        #[allow(
            clippy::disallowed_methods,
            reason = "local: this PC's session file, outside the shared folder"
        )]
        let bytes = fs::read(&self.path).ok()?;
        serde_json::from_slice(&bytes).ok()
    }

    /// Atomic (the reference wrote in place). Errors name only the file: the full path holds
    /// the Windows user name and travels to the UI.
    pub fn write(&self, value: &Value) -> Result<()> {
        atomic::write_atomic(&self.path, to_js_json(value).as_bytes())
            .map_err(|e| Error::io("session.json", e))
    }
}

#[cfg(test)]
mod encrypted_tests;
#[cfg(test)]
mod tests;
