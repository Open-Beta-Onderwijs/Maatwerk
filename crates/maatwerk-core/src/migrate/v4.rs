// SPDX-License-Identifier: AGPL-3.0-or-later

//! Data format v3 -> v4: encrypted storage (ADR-0012 item 6, layout report, step 41b
//! sub-task 5). Runs on a v3 folder, in this order, and every step is safe to run again:
//!
//! 1. **Claim** `migratie.json` (plain): another PC that is migrating the same folder (a fresh
//!    claim under another name) blocks it; a stale claim or this PC's own is taken over.
//! 2. **`minAppVersion`** in the plain `school.json` is raised to this app's version, so an older
//!    app that still has the folder open goes read-only before anything else changes.
//! 3. **Key file**: an existing `sleutels.json` is reused (it may hold the key of files already
//!    converted); only a folder without one gets a new key (and its copy in `snapshots/`).
//! 4. **Convert** every file [`encrypts`] names that is still plain: seal, write under the
//!    encrypted name, read back and decrypt, then remove the plain file. `school.json` goes
//!    last, so the old apps stay read-only as long as possible.
//! 5. **Verify**: no plain file left that should be encrypted, and every encrypted file opens.
//! 6. **Snapshots**: the first encrypted snapshot is written, then the plain ones are removed
//!    (layout report Q7).
//! 7. **Marker**: `config.json` gets `schema_version` 4, the claim is removed.
//!
//! Until the marker is written the folder is v3 to every app, so a crash anywhere before it only
//! means the next start continues.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::{Map, Value, json};
use time::OffsetDateTime;

use crate::app_version;
use crate::error::{Error, Result};
use crate::integrity;
use crate::paths::RelPath;
use crate::storage::atomic::write_atomic;
use crate::storage::{Codec, encrypts};

/// The migration's claim file in the data root (plain, removed at the end).
pub const CLAIM_FILE: &str = "migratie.json";

/// A claim older than this is left over from a crash and is taken over.
const CLAIM_STALE: Duration = Duration::from_secs(60 * 60);

/// What the migration found or did.
#[derive(Debug, Default)]
pub(crate) struct Survey {
    /// Logical (= current plain) paths to encrypt, `school.json` last.
    pub encrypt: Vec<String>,
    /// Snapshot zips that hold plain files.
    pub plain_snapshots: Vec<String>,
    pub warnings: Vec<String>,
    /// Reasons the migration must not start (Dutch, for the admin).
    pub blocked: Vec<String>,
}

/// What is still to do in the folder `root`, without changing anything.
pub(crate) fn survey(root: &Path) -> Result<Survey> {
    let mut s = Survey::default();
    let files = super::walk_all(root).map_err(|e| Error::io(".", e))?;
    for rel in files {
        let name = rel.rsplit('/').next().unwrap_or(&rel);
        if name.ends_with(".tmp") || name.ends_with(".partial") || rel == CLAIM_FILE {
            continue;
        }
        if rel.starts_with("snapshots/") && name.ends_with(".zip") {
            if zip_holds_plain_files(&root.join(&rel)) {
                s.plain_snapshots.push(rel);
            }
            continue;
        }
        if !encrypts(&rel) || crate::storage::is_vault_name(name) {
            continue;
        }
        if name.len() > crate::vault::MAX_NAME_BYTES {
            s.blocked.push(format!(
                "{rel}: de bestandsnaam is langer dan {} tekens; geef het een kortere naam",
                crate::vault::MAX_NAME_BYTES
            ));
            continue;
        }
        s.encrypt.push(rel);
    }
    // `school.json` last (its `minAppVersion` keeps old apps read-only meanwhile).
    s.encrypt.sort_by_key(|rel| rel == "school.json");
    if !root.join("school.json").is_file() && s.encrypt.iter().all(|r| r != "school.json") {
        s.warnings.push(
            "school.json ontbreekt (nog niet gesynchroniseerd?): minAppVersion is niet gezet"
                .into(),
        );
    }
    if let Some(school) = read_json(&root.join("school.json"))
        && let Some(min) = app_version::required_version(&school, app_version::APP_VERSION)
    {
        s.blocked.push(format!(
            "school.json: deze gegevens vragen Maatwerk {min} of nieuwer; dit is {}",
            app_version::APP_VERSION
        ));
    }
    Ok(s)
}

/// Runs the migration (steps 1-7 above) on the v3 folder `root`. `who` names this PC in the
/// claim, `now` stamps the claim and names the first encrypted snapshot.
pub(crate) fn run(root: &Path, who: &str, now: OffsetDateTime) -> Result<Survey> {
    run_with(root, who, now, &crate::vault::Kek::builtin())
}

/// [`run`] under another KEK (`maatwerk-cli encrypt`, key from `.env`).
pub(crate) fn run_with(
    root: &Path,
    who: &str,
    now: OffsetDateTime,
    kek: &crate::vault::Kek,
) -> Result<Survey> {
    let survey = survey(root)?;
    if !survey.blocked.is_empty() {
        return Err(Error::MigrationBlocked {
            message: survey.blocked.join("\n"),
        });
    }
    claim(root, who, now)?;
    let mut warnings = survey.warnings;
    prepare_school(root, &mut warnings)?;
    // Again: the logo or watermark may have got its fixed (plain) name.
    let survey = Survey {
        warnings,
        ..self::survey(root)?
    };
    let codec = if root.join(crate::vault::KEY_FILE).is_file() {
        Codec::from_key_file_with(root, kek)?
    } else {
        crate::storage::create_key_file_with(root, kek)?
    };
    for rel in &survey.encrypt {
        convert(root, &codec, rel)?;
    }
    verify(root, &codec)?;
    let at = time::PrimitiveDateTime::new(now.date(), now.time());
    crate::snapshots::write_zip_of(root, &codec, at)?;
    for rel in &survey.plain_snapshots {
        remove(&root.join(rel)).map_err(|e| Error::io(rel.as_str(), e))?;
    }
    write_marker(root)?;
    remove(&root.join(CLAIM_FILE)).map_err(|e| Error::io(CLAIM_FILE, e))?;
    Ok(survey)
}

/// Step 1. Refuses while another PC's fresh claim is there. Also the stamklas fix's claim.
pub(super) fn claim(root: &Path, who: &str, now: OffsetDateTime) -> Result<()> {
    let path = root.join(CLAIM_FILE);
    if let Some(claim) = read_json(&path) {
        let by = claim.get("by").and_then(Value::as_str).unwrap_or("");
        let at = claim.get("at").and_then(Value::as_i64).and_then(|ms| {
            OffsetDateTime::from_unix_timestamp_nanos(i128::from(ms) * 1_000_000).ok()
        });
        let fresh = at.is_some_and(|at| now - at < CLAIM_STALE && at - now < CLAIM_STALE);
        if by != who && fresh {
            return Err(Error::MigrationBlocked {
                message: format!(
                    "{by} zet deze gegevensmap op dit moment om. Wacht tot dat klaar is en start \
                     Maatwerk daarna opnieuw."
                ),
            });
        }
    }
    let ms = now.unix_timestamp_nanos() / 1_000_000;
    let claim = json!({ "by": who, "at": ms as i64, "to": super::CURRENT_VERSION });
    write_atomic(&path, crate::jsonfmt::to_js_json(&claim).as_bytes())
        .map_err(|e| Error::io(CLAIM_FILE, e))
}

/// The fixed names the logo and watermark stay plain under (`school.json` key, file stem).
const SCHOOL_IMAGES: [(&str, &str); 2] =
    [("logo", "school-logo"), ("watermerk", "school-watermerk")];

/// Step 2 on the plain `school.json`: `minAppVersion` raised to this app's version (never
/// lowered), and a logo or watermark under another name in `afbeeldingen/` (older data) copied
/// to its fixed name, which stays plain (layout report section 10); the old file is then a
/// photo-like leftover and is removed. Nothing to do once `school.json` is encrypted.
fn prepare_school(root: &Path, warnings: &mut Vec<String>) -> Result<()> {
    let path = root.join("school.json");
    let Some(Value::Object(mut school)) = read_json(&path) else {
        return Ok(());
    };
    let mut changed = false;
    let mut leftovers = vec![];
    for (key, stem) in SCHOOL_IMAGES {
        let Some(Value::String(current)) = school.get(key) else {
            continue;
        };
        let Some((dir, name)) = current.split_once('/') else {
            continue;
        };
        let (old_stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
        if !dir.eq_ignore_ascii_case(crate::storage::IMAGES_DIR)
            || name.contains('/')
            || old_stem.eq_ignore_ascii_case(stem)
            || ext.is_empty()
        {
            continue;
        }
        let new = format!(
            "{}/{stem}.{}",
            crate::storage::IMAGES_DIR,
            ext.to_ascii_lowercase()
        );
        let (from, to) = (path_of(root, current), path_of(root, &new));
        if !from.is_file() {
            continue;
        }
        if to.exists() {
            warnings.push(format!(
                "school.json {key}: {current} niet hernoemd, {new} bestaat al; kies het {key} \
                 opnieuw bij Schoolinstellingen"
            ));
            continue;
        }
        let bytes = fs::read(&from).map_err(|e| Error::io(current.as_str(), e))?;
        write_atomic(&to, &bytes).map_err(|e| Error::io(new.as_str(), e))?;
        warnings.push(format!("school.json {key}: {current} heet nu {new}"));
        leftovers.push(from);
        school.insert(key.into(), Value::String(new));
        changed = true;
    }
    let lower = match school.get("minAppVersion") {
        Some(Value::String(v)) if !v.trim().is_empty() => {
            app_version::compare(v.trim(), app_version::APP_VERSION)
                == Some(std::cmp::Ordering::Less)
        }
        _ => true,
    };
    if lower {
        school.insert("minAppVersion".into(), app_version::APP_VERSION.into());
        changed = true;
    }
    if changed {
        write_stamped(&path, school)?;
    }
    // Only after `school.json` points at the new names.
    for from in leftovers {
        remove(&from).map_err(|e| Error::io("afbeeldingen", e))?;
    }
    Ok(())
}

/// Step 4 for one file: encrypted copy written and checked before the plain one goes.
fn convert(root: &Path, codec: &Codec, rel: &str) -> Result<()> {
    let logical = RelPath::parse(rel)?;
    let plain_path = path_of(root, rel);
    let plain = match fs::read(&plain_path) {
        Ok(bytes) => bytes,
        // Gone meanwhile (a colleague's delete synced): nothing to convert.
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(Error::io(rel, e)),
    };
    let physical = codec.physical(&logical)?;
    let target = path_of(root, physical.as_str());
    let sealed = codec.seal(&logical, &plain)?;
    write_atomic(&target, &sealed).map_err(|e| Error::io(rel, e))?;
    let back = fs::read(&target).map_err(|e| Error::io(rel, e))?;
    if codec.open(&logical, back)? != plain {
        return Err(Error::MigrationBlocked {
            message: format!("{rel}: de afgeschermde kopie klopt niet; er is niets verwijderd"),
        });
    }
    remove(&plain_path).map_err(|e| Error::io(rel, e))
}

/// Step 5: no file left plain that should be encrypted; every encrypted file opens.
fn verify(root: &Path, codec: &Codec) -> Result<()> {
    let left = survey(root)?.encrypt;
    let mut problems: Vec<String> = left
        .iter()
        .map(|rel| format!("{rel}: nog niet afgeschermd"))
        .collect();
    for physical in super::walk_all(root).map_err(|e| Error::io(".", e))? {
        let Some(rel) = codec.logical_of(&physical).filter(|r| encrypts(r)) else {
            continue;
        };
        let logical = RelPath::parse(&rel)?;
        let opens = fs::read(path_of(root, &physical))
            .ok()
            .is_some_and(|bytes| codec.open(&logical, bytes).is_ok());
        if !opens {
            problems.push(format!("{rel}: het afgeschermde bestand opent niet"));
        }
    }
    if problems.is_empty() {
        Ok(())
    } else {
        Err(Error::MigrationBlocked {
            message: format!(
                "De controle na het omzetten vond fouten; de map is nog niet omgezet:\n{}",
                problems.join("\n")
            ),
        })
    }
}

/// Step 7: `schema_version` 4 in the plain `config.json`, its other fields kept.
fn write_marker(root: &Path) -> Result<()> {
    let path = root.join("config.json");
    let mut config = match read_json(&path) {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    };
    config.insert("schema_version".into(), super::CURRENT_VERSION.into());
    write_stamped(&path, config)
}

/// Whether a snapshot zip holds a file under a plain name that is now encrypted.
fn zip_holds_plain_files(path: &Path) -> bool {
    let Ok(file) = fs::File::open(path) else {
        return false;
    };
    let Ok(zip) = zip::ZipArchive::new(file) else {
        // Unreadable (still syncing): kept; retention removes it in time.
        return false;
    };
    zip.file_names().flatten().any(|name| {
        let base = name.rsplit('/').next().unwrap_or(&name);
        encrypts(&name) && !crate::storage::is_vault_name(base)
    })
}

fn write_stamped(path: &Path, value: Map<String, Value>) -> Result<()> {
    let (_, text) = integrity::stamped_text(&Value::Object(value));
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    write_atomic(path, text.as_bytes()).map_err(|e| Error::io(name, e))
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn path_of(root: &Path, rel: &str) -> PathBuf {
    let mut p = root.to_path_buf();
    p.extend(rel.split('/'));
    p
}

fn remove(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        other => other,
    }
}
