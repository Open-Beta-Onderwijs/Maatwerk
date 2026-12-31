// SPDX-License-Identifier: AGPL-3.0-or-later

//! Developer tools for encrypted folders (ADR-0012 item 8): `maatwerk-cli decrypt` and
//! `encrypt`, with the KEK the developer passes (from `.env`), never the app's. Both write a new
//! folder and never change the source. Nothing in the app calls them, only the CLI; the plain
//! format lives on only here (step 54b, decision 196).
//!
//! - [`decrypt_folder`]: an encrypted folder to a plain folder (`schema_version` 3), every file
//!   under its logical name. `sleutels.json`, a leftover claim file and `snapshots/` are left out
//!   (the snapshots hold encrypted files). A file that does not open is reported and left out; a
//!   conflict copy gets its OneDrive suffix back before the extension; a foreign file is copied
//!   as it is and reported.
//! - [`seal_folder`]: a plain folder of the current shape copied (without `snapshots/`) and
//!   sealed under the given KEK: a new key file, every file [`encrypts`] names sealed under its
//!   encrypted name, `config.json` last with `schema_version` 4 (5 when `school.json` has the
//!   vakken of 1.3) and [`NORMALISED_MARKER`]. No
//!   shape is changed: the source must already have the current shape, so its `config.json`
//!   must carry the marker (a decrypted folder keeps it; review 54b m4). An older folder is
//!   refused like the app refuses it.
//! - [`seal_in_place`]: the same on a plain folder itself (the test folders, built plain).

#![allow(
    clippy::disallowed_methods,
    reason = "developer tools, not called by the app: run by the developer on a test folder"
)]

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::integrity;
use crate::paths::RelPath;
use crate::storage::atomic::write_atomic;
use crate::storage::{
    Codec, ENCRYPTED_VERSION, Entry, NORMALISED_MARKER, SCHEMA_VERSION, create_key_file_with,
    encrypts, walk_all,
};
use crate::vault::{KEY_FILE, Kek};

/// The claim file of the old migrations (`migratie.json`); a leftover is not copied.
const CLAIM_FILE: &str = "migratie.json";

/// What a tool did.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct ToolReport {
    /// Files written to the output folder.
    pub files: usize,
    /// Things to look at (English, for the developer): files left out or copied as they are.
    pub notes: Vec<String>,
}

/// Writes the plain copy of the encrypted folder `src` to `out` (missing or empty).
pub fn decrypt_folder(src: &Path, out: &Path, kek: &Kek) -> Result<ToolReport> {
    let version = config_version(src)?;
    if !matches!(version, Some(ENCRYPTED_VERSION | SCHEMA_VERSION)) {
        let found = version.map_or_else(|| "none".to_owned(), |v| v.to_string());
        return Err(invalid(format!(
            "{} is not an encrypted folder (schema_version {found}, not {ENCRYPTED_VERSION} or \
             {SCHEMA_VERSION})",
            src.display()
        )));
    }
    check_out(out)?;
    let codec = Codec::from_key_file_with(src, kek)?;
    let mut report = ToolReport::default();
    for physical in walk_all(src).map_err(|e| Error::io(".", e))? {
        if physical == KEY_FILE
            || physical == CLAIM_FILE
            || physical.starts_with("snapshots/")
            || physical.ends_with(".tmp")
        {
            continue;
        }
        let (parent, name) = physical.rsplit_once('/').unwrap_or(("", &physical));
        let join = |n: &str| {
            if parent.is_empty() {
                n.to_owned()
            } else {
                format!("{parent}/{n}")
            }
        };
        let (logical, written_as) = match codec.entry(parent, name) {
            Entry::File(n) => (join(&n), join(&n)),
            Entry::Conflict { name: n, suffix } => {
                let copy = match n.rsplit_once('.') {
                    Some((stem, ext)) => format!("{stem}{suffix}.{ext}"),
                    None => format!("{n}{suffix}"),
                };
                (join(&n), join(&copy))
            }
            Entry::Foreign => {
                report.notes.push(format!(
                    "{physical}: not a Maatwerk file here, copied as it is"
                ));
                (physical.clone(), physical.clone())
            }
        };
        let bytes = fs::read(path_of(src, &physical)).map_err(|e| Error::io(&physical, e))?;
        // A decoded name (file or conflict copy) is sealed; a plain name is copied as it is.
        let plain = if logical != physical {
            match codec.open(&RelPath::parse(&logical)?, bytes) {
                Ok(plain) => plain,
                Err(Error::Tampered { reason, .. }) => {
                    report.notes.push(format!(
                        "{logical} ({physical}): does not open ({reason}), left out"
                    ));
                    continue;
                }
                Err(e) => return Err(e),
            }
        } else {
            bytes
        };
        let plain = if written_as == "config.json" {
            plain_config(&plain)
        } else {
            plain
        };
        write(out, &written_as, &plain)?;
        report.files += 1;
    }
    Ok(report)
}

/// Writes the sealed copy of the plain folder `src` to `out` (missing or empty), under `kek`.
/// `snapshots/`, a leftover claim file and temp files are not copied.
pub fn seal_folder(src: &Path, out: &Path, kek: &Kek) -> Result<ToolReport> {
    check_plain(src)?;
    check_marked(src)?;
    check_out(out)?;
    for rel in walk_all(src).map_err(|e| Error::io(".", e))? {
        if rel.starts_with("snapshots/") || rel == CLAIM_FILE || rel.ends_with(".tmp") {
            continue;
        }
        let bytes = fs::read(path_of(src, &rel)).map_err(|e| Error::io(&rel, e))?;
        write(out, &rel, &bytes)?;
    }
    raise_to_floor(out)?;
    seal_in_place(out, kek)
}

/// `school.json` of the plain folder `root` with `minAppVersion` at least the folder floor
/// (decision 228, review 1.0 m31); made if missing. A file that is not a JSON object is left
/// as it is (validate reports it).
fn raise_to_floor(root: &Path) -> Result<()> {
    use crate::app_version::{FOLDER_MIN_APP_VERSION, MIN_APP_VERSION_FIELD, below};
    let old: Option<Value> = match fs::read(root.join("school.json")) {
        Ok(bytes) => match serde_json::from_slice(&bytes) {
            Ok(v @ Value::Object(_)) => Some(v),
            _ => return Ok(()),
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(Error::io("school.json", e)),
    };
    let mut school = match &old {
        Some(Value::Object(map)) => map.clone(),
        _ => Map::new(),
    };
    if !below(&school, FOLDER_MIN_APP_VERSION) {
        return Ok(());
    }
    school.insert(MIN_APP_VERSION_FIELD.into(), FOLDER_MIN_APP_VERSION.into());
    // `updatedBy` null: the tool did this, not a teacher.
    let school =
        crate::storage::stamp_meta(school, old.as_ref(), None, std::time::SystemTime::now());
    write(
        root,
        "school.json",
        integrity::stamped_text(&school).1.as_bytes(),
    )
}

/// Seals the plain folder `root` itself under `kek`: the key file (and its copy in
/// `snapshots/`) first, then every file [`encrypts`] names (sealed, checked, written under its
/// encrypted name, the plain file removed), `config.json` last. Files that stay plain (the
/// opdracht sources, the school logo and watermark) are left as they are; so is `snapshots/`.
pub fn seal_in_place(root: &Path, kek: &Kek) -> Result<ToolReport> {
    check_plain(root)?;
    // Before the loop: it seals `school.json`.
    let version = sealed_version(root)?;
    let files = walk_all(root).map_err(|e| Error::io(".", e))?;
    let codec = create_key_file_with(root, kek)?;
    let mut report = ToolReport::default();
    for rel in files {
        if rel == "config.json" || rel.starts_with("snapshots/") || rel.ends_with(".tmp") {
            continue;
        }
        report.files += 1;
        if !encrypts(&rel) {
            continue;
        }
        let logical = RelPath::parse(&rel)?;
        let source = path_of(root, &rel);
        let plain = fs::read(&source).map_err(|e| Error::io(&rel, e))?;
        let sealed = codec.seal(&logical, &plain)?;
        if codec.open(&logical, sealed.clone())? != plain {
            return Err(invalid(format!("{rel}: the sealed file does not open")));
        }
        write(root, codec.physical(&logical)?.as_str(), &sealed)?;
        fs::remove_file(&source).map_err(|e| Error::io(&rel, e))?;
    }
    write(root, "config.json", &sealed_config(root, version)?)?;
    report.files += 1;
    Ok(report)
}

/// A plain folder: no key file, and `config.json` (if any) without the encrypted version.
fn check_plain(root: &Path) -> Result<()> {
    let sealed = config_version(root)?.is_some_and(|v| v >= ENCRYPTED_VERSION);
    if root.join(KEY_FILE).exists() || sealed {
        return Err(invalid(format!(
            "{} is not a plain folder (it has {KEY_FILE} or schema_version {ENCRYPTED_VERSION} \
             or newer)",
            root.display()
        )));
    }
    Ok(())
}

/// Review 54b m4: only a folder the 0.47 normalise run (or a decrypt of a 1.0 folder) marked
/// is sealed; marking an older one would let 1.0 open it (decision 201).
fn check_marked(root: &Path) -> Result<()> {
    let config: Option<Value> = match fs::read(root.join("config.json")) {
        Ok(bytes) => serde_json::from_slice(&bytes).ok(),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(Error::io("config.json", e)),
    };
    match config.and_then(|c| c.get(NORMALISED_MARKER).cloned()) {
        Some(Value::Bool(true)) => Ok(()),
        _ => Err(Error::UnsupportedFolder),
    }
}

/// `schema_version` of `root/config.json`; `None` without the file or the field.
fn config_version(root: &Path) -> Result<Option<u64>> {
    match fs::read(root.join("config.json")) {
        Ok(bytes) => Ok(serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|c| c.get("schema_version")?.as_u64())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(Error::io("config.json", e)),
    }
}

/// 5 for a folder of 1.3 (`school.json` has its vakken), else 4: the app then migrates it.
fn sealed_version(root: &Path) -> Result<u64> {
    let school: Option<Value> = match fs::read(root.join("school.json")) {
        Ok(bytes) => serde_json::from_slice(&bytes).ok(),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(e) => return Err(Error::io("school.json", e)),
    };
    let migrated = school.is_some_and(|s| s.get("vakken").is_some_and(Value::is_object));
    Ok(if migrated {
        SCHEMA_VERSION
    } else {
        ENCRYPTED_VERSION
    })
}

/// `config.json` of the sealed folder: the plain one's fields, `version` and the
/// normalised marker, stamped as the app writes it.
fn sealed_config(root: &Path, version: u64) -> Result<Vec<u8>> {
    let mut config = match fs::read(root.join("config.json")) {
        Ok(bytes) => match serde_json::from_slice(&bytes) {
            Ok(Value::Object(map)) => map,
            _ => Map::new(),
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => Map::new(),
        Err(e) => return Err(Error::io("config.json", e)),
    };
    config.remove("_meta");
    config.insert("schema_version".into(), version.into());
    config.insert(NORMALISED_MARKER.into(), Value::Bool(true));
    Ok(integrity::stamped_text(&Value::Object(config))
        .1
        .into_bytes())
}

/// `config.json` with `schema_version` 3 (other fields kept), stamped as the app writes it.
fn plain_config(bytes: &[u8]) -> Vec<u8> {
    let mut config = match serde_json::from_slice(bytes) {
        Ok(Value::Object(map)) => map,
        _ => Map::new(),
    };
    config.remove("_meta");
    config.insert("schema_version".into(), 3.into());
    integrity::stamped_text(&Value::Object(config))
        .1
        .into_bytes()
}

pub(crate) fn check_out(out: &Path) -> Result<()> {
    match fs::read_dir(out) {
        Ok(mut entries) => match entries.next() {
            Some(_) => Err(invalid(format!(
                "{} is not empty; give a new or empty folder",
                out.display()
            ))),
            None => Ok(()),
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            fs::create_dir_all(out).map_err(|e| Error::io(out.display().to_string(), e))
        }
        Err(e) => Err(Error::io(out.display().to_string(), e)),
    }
}

fn write(root: &Path, rel: &str, bytes: &[u8]) -> Result<()> {
    write_atomic(&path_of(root, rel), bytes).map_err(|e| Error::io(rel, e))
}

fn path_of(root: &Path, rel: &str) -> PathBuf {
    let mut p = root.to_path_buf();
    p.extend(rel.split('/'));
    p
}

fn invalid(message: String) -> Error {
    Error::InvalidArgument { message }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::storage::Storage;

    /// A small plain folder of the current shape: data files, an opdracht with its source, the
    /// school logo.
    fn plain_folder(root: &Path) {
        let files: [(&str, &str); 7] = [
            (
                "config.json",
                r#"{"schema_version":3,"activeYear":"2025-2026","genormaliseerd":true}"#,
            ),
            (
                "school.json",
                r#"{"naam":"Testschool","minAppVersion":"0.47.0"}"#,
            ),
            (
                "gebruikers/gebr-1.json",
                r#"{"id":"gebr-1","afkorting":"AAA"}"#,
            ),
            (
                "gebruikers/gebr-2.json",
                r#"{"id":"gebr-2","afkorting":"BBB"}"#,
            ),
            ("2025-2026/groepen/g1.json", r#"{"id":"g1","naam":"3a"}"#),
            ("opdrachten/o1/opdracht.json", r#"{"id":"o1"}"#),
            ("opdrachten/o1/opdracht.typ", "= Opdracht\n"),
        ];
        for (rel, text) in files {
            write(root, rel, text.as_bytes()).unwrap();
        }
        write(root, "afbeeldingen/school-logo.svg", b"<svg/>").unwrap();
    }

    fn tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
        walk_all(root)
            .unwrap()
            .into_iter()
            .map(|rel| {
                let bytes = fs::read(path_of(root, &rel)).unwrap();
                (rel, bytes)
            })
            .collect()
    }

    fn without_config(mut t: BTreeMap<String, Vec<u8>>) -> BTreeMap<String, Vec<u8>> {
        t.remove("config.json");
        t
    }

    fn config(root: &Path) -> Value {
        serde_json::from_slice(&fs::read(root.join("config.json")).unwrap()).unwrap()
    }

    /// Review 54b m4: an older folder (no 0.47 marker) is not sealed, so it is never marked.
    #[test]
    fn a_folder_without_the_047_marker_is_not_sealed() {
        let tmp = tempfile::tempdir().unwrap();
        let src = tmp.path().join("src");
        plain_folder(&src);
        fs::write(
            src.join("config.json"),
            r#"{"schema_version":3,"activeYear":"2025-2026"}"#,
        )
        .unwrap();
        let out = tmp.path().join("enc");
        let err = seal_folder(&src, &out, &Kek::from_bytes([7; 32])).unwrap_err();
        assert!(matches!(err, Error::UnsupportedFolder), "{err}");
        assert!(!out.exists(), "nothing written");
    }

    #[test]
    fn seal_then_decrypt_gives_the_plain_folder_back() {
        let tmp = tempfile::tempdir().unwrap();
        let kek = Kek::from_bytes([7; 32]);
        let (src, enc, dec) = (
            tmp.path().join("src"),
            tmp.path().join("enc"),
            tmp.path().join("dec"),
        );
        plain_folder(&src);
        fs::create_dir_all(src.join("snapshots")).unwrap();
        fs::write(src.join("snapshots/oud.zip"), b"zip").unwrap();
        let r = seal_folder(&src, &enc, &kek).unwrap();
        assert_eq!(r.files, 8, "{r:?}");
        let c = config(&enc);
        assert_eq!(c["schema_version"], ENCRYPTED_VERSION);
        assert_eq!(c[NORMALISED_MARKER], true);
        assert_eq!(c["activeYear"], "2025-2026");
        assert!(!enc.join("school.json").exists(), "school.json is sealed");
        assert!(!enc.join("snapshots/oud.zip").exists());
        assert!(enc.join(KEY_FILE).is_file() && enc.join("snapshots").join(KEY_FILE).is_file());
        assert!(
            enc.join("opdrachten/o1/opdracht.typ").is_file(),
            "sources stay plain"
        );
        assert!(!enc.join("opdrachten/o1/opdracht.json").exists());
        assert!(enc.join("afbeeldingen/school-logo.svg").is_file());
        // Under another KEK than this build's: the app's codec cannot open it.
        assert!(matches!(
            Codec::for_folder(&enc),
            Err(Error::KeyFile { .. })
        ));

        let r = decrypt_folder(&enc, &dec, &kek).unwrap();
        assert!(r.notes.is_empty(), "{r:?}");
        let mut expected = without_config(tree(&src));
        expected.remove("snapshots/oud.zip");
        assert_eq!(without_config(tree(&dec)), expected);
        assert_eq!(config(&dec)["schema_version"], 3);
        assert!(!dec.join(KEY_FILE).exists() && !dec.join("snapshots").exists());
        // The plain copy seals again.
        seal_folder(&dec, &tmp.path().join("again"), &kek).unwrap();
    }

    /// M6.1 i: the version is that of the folder. `school.json` is sealed and gone before
    /// `config.json` is written, which made it 4 for every folder.
    #[test]
    fn encrypt_writes_the_version_of_the_folder_into_config_json() {
        let tmp = tempfile::tempdir().unwrap();
        let kek = Kek::from_bytes([7; 32]);
        let version = |school: &str, name: &str| {
            let src = tmp.path().join(format!("{name}-src"));
            plain_folder(&src);
            fs::write(src.join("school.json"), school).unwrap();
            let enc = tmp.path().join(format!("{name}-enc"));
            seal_folder(&src, &enc, &kek).unwrap();
            config(&enc)["schema_version"].as_u64().unwrap()
        };
        let with = r#"{"naam":"S","minAppVersion":"1.3.0","vakken":{"1023":{"naam":"N"}}}"#;
        assert_eq!(version(with, "1.3"), SCHEMA_VERSION);
        let without = r#"{"naam":"S","minAppVersion":"0.47.0"}"#;
        assert_eq!(version(without, "1.2"), ENCRYPTED_VERSION);
    }

    /// Decision 228 (review 1.0 m31): `encrypt` writes the folder floor into `school.json`, also
    /// when it is lower or missing; a higher one is kept.
    #[test]
    fn encrypt_writes_the_folder_floor_into_school_json() {
        let tmp = tempfile::tempdir().unwrap();
        let kek = Kek::from_bytes([7; 32]);
        let floor = |school: Option<&str>, name: &str| {
            let src = tmp.path().join(format!("{name}-src"));
            plain_folder(&src);
            match school {
                Some(text) => fs::write(src.join("school.json"), text).unwrap(),
                None => fs::remove_file(src.join("school.json")).unwrap(),
            }
            let (enc, dec) = (
                tmp.path().join(format!("{name}-enc")),
                tmp.path().join(format!("{name}-dec")),
            );
            seal_folder(&src, &enc, &kek).unwrap();
            decrypt_folder(&enc, &dec, &kek).unwrap();
            serde_json::from_slice::<Value>(&fs::read(dec.join("school.json")).unwrap()).unwrap()
        };
        let stamped = |v: &Value| integrity::check(v) == integrity::StampState::Ok;
        let low = floor(Some(r#"{"naam":"S","minAppVersion":"0.9.0"}"#), "low");
        assert_eq!(low["minAppVersion"], "0.47.0");
        assert_eq!(low["naam"], "S");
        assert_eq!(low["_meta"]["updatedBy"], Value::Null);
        assert!(stamped(&low));
        let none = floor(None, "none");
        assert_eq!(none["minAppVersion"], "0.47.0");
        assert!(stamped(&none));
        let high = floor(Some(r#"{"naam":"S","minAppVersion":"1.2.0"}"#), "high");
        assert_eq!(high["minAppVersion"], "1.2.0");
    }

    #[test]
    fn a_folder_sealed_in_place_with_this_builds_key_opens_in_storage() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("data");
        plain_folder(&root);
        seal_in_place(&root, &Kek::builtin()).unwrap();
        assert!(!root.join("gebruikers/gebr-1.json").exists());
        let s = Storage::open_with_lock_dir(&root, &tmp.path().join("locks")).unwrap();
        assert!(s.codec().is_encrypted());
        let school = s
            .read_json(&RelPath::parse("school.json").unwrap())
            .unwrap()
            .unwrap();
        assert_eq!(school["naam"], "Testschool");
        let users = s
            .read_all_json(&RelPath::parse("gebruikers").unwrap())
            .unwrap();
        assert_eq!(users.len(), 2);
    }

    #[test]
    fn decrypt_reports_what_does_not_open_and_keeps_conflict_copies() {
        let tmp = tempfile::tempdir().unwrap();
        let kek = Kek::from_bytes([7; 32]);
        let src = tmp.path().join("src");
        let enc = tmp.path().join("enc");
        plain_folder(&src);
        seal_folder(&src, &enc, &kek).unwrap();
        let codec = Codec::from_key_file_with(&enc, &kek).unwrap();
        let school = codec
            .physical(&RelPath::parse("school.json").unwrap())
            .unwrap();
        let stem = school.as_str().strip_suffix(".mwk").unwrap();
        // An OneDrive conflict copy (same bytes, AD of the original) and a changed file.
        fs::copy(
            enc.join(school.as_str()),
            enc.join(format!("{stem}-PC-2.mwk")),
        )
        .unwrap();
        let users = walk_all(&enc.join("gebruikers")).unwrap();
        let victim = enc.join("gebruikers").join(&users[0]);
        let mut bytes = fs::read(&victim).unwrap();
        bytes[30] ^= 1;
        fs::write(&victim, bytes).unwrap();
        fs::write(enc.join("gebruikers/los.json"), b"{}").unwrap();

        let dec = tmp.path().join("dec");
        let r = decrypt_folder(&enc, &dec, &kek).unwrap();
        assert_eq!(r.notes.len(), 2, "{r:?}");
        assert!(r.notes.iter().any(|n| n.contains("does not open")), "{r:?}");
        assert!(
            r.notes.iter().any(|n| n.starts_with("gebruikers/los.json")),
            "{r:?}"
        );
        assert_eq!(
            fs::read(dec.join("school-PC-2.json")).unwrap(),
            fs::read(dec.join("school.json")).unwrap()
        );

        // Refusals: a non-empty output, a plain source, the wrong key, sealing a sealed folder.
        let err = decrypt_folder(&enc, &dec, &kek).unwrap_err().to_string();
        assert!(err.contains("is not empty"), "{err}");
        let err = decrypt_folder(&src, &tmp.path().join("x"), &kek)
            .unwrap_err()
            .to_string();
        assert!(err.contains("is not an encrypted folder"), "{err}");
        assert!(matches!(
            decrypt_folder(&enc, &tmp.path().join("y"), &Kek::from_bytes([8; 32])),
            Err(Error::KeyFile { .. })
        ));
        let err = seal_folder(&enc, &tmp.path().join("z"), &kek)
            .unwrap_err()
            .to_string();
        assert!(err.contains("is not a plain folder"), "{err}");
        let err = seal_in_place(&enc, &kek).unwrap_err().to_string();
        assert!(err.contains("is not a plain folder"), "{err}");
    }
}
